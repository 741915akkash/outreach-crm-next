import { BillingProvider, CheckoutAttemptStatus, Prisma } from '@server/generated/prisma/client.js';

import { createBillingCustomer } from '@server/shared/billing/services/create-billing-customer.js';
import { getBillingCustomer } from '@server/shared/billing/services/get-billing-customer.js';
import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type CreateCheckoutSessionInput = {
  organizationId: string;
  userId: string;
  subscriptionPlanPriceId: string;
  requestId: string;
};

const ACTIVE_ATTEMPT_STATUSES = [CheckoutAttemptStatus.CREATING, CheckoutAttemptStatus.OPEN];

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function checkoutConflict(message: string): AppError {
  return new AppError('BUSINESS_RULE_VIOLATION', message, 409);
}

function getAppUrls(): { successUrl: string; cancelUrl: string } {
  const appUrl = process.env.APP_URL;

  if (!appUrl) {
    throw new AppError('INTERNAL_ERROR', 'APP_URL environment variable is required', 500);
  }

  let baseUrl: URL;

  try {
    baseUrl = new URL(appUrl);
  } catch {
    throw new AppError('INTERNAL_ERROR', 'APP_URL must be a valid URL', 500);
  }

  if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost') {
    throw new AppError('INTERNAL_ERROR', 'APP_URL must use HTTPS outside localhost', 500);
  }

  return {
    successUrl: new URL('/workspaces/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}', baseUrl).toString(),

    cancelUrl: new URL('/workspaces/billing?checkout=cancelled', baseUrl).toString(),
  };
}

export async function createCheckoutSession({
  organizationId,
  userId,
  subscriptionPlanPriceId,
  requestId,
}: CreateCheckoutSessionInput) {
  if (!requestId.trim()) {
    throw new AppError('VALIDATION_ERROR', 'A valid request ID is required', 400);
  }

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      ownerUserId: true,
      currentBillingSubscriptionId: true,
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can manage billing', 403);
  }

  if (organization.currentBillingSubscriptionId) {
    throw checkoutConflict('Organization already has a current subscription');
  }

  const targetPrice = await prisma.subscriptionPlanPrice.findFirst({
    where: {
      id: subscriptionPlanPriceId,
      provider: BillingProvider.STRIPE,
      isActive: true,
      subscriptionPlan: {
        is: {
          isActive: true,
        },
      },
    },
    select: {
      id: true,
      providerPriceId: true,
    },
  });

  if (!targetPrice) {
    throw new AppError('NOT_FOUND', 'Active subscription plan price not found', 404);
  }

  // Validate configuration before creating or retrieving external billing resources.
  const { successUrl, cancelUrl } = getAppUrls();

  const idempotencyKey = `checkout-session:${organization.id}:${requestId}`;

  let attempt = await prisma.checkoutAttempt.findUnique({
    where: { idempotencyKey },
  });

  if (attempt && attempt.organizationId !== organization.id) {
    throw checkoutConflict('Request ID is already associated with another organization');
  }

  if (attempt && attempt.subscriptionPlanPriceId !== targetPrice.id) {
    throw checkoutConflict('Request ID has already been used for a different subscription plan price');
  }

  if (!attempt) {
    try {
      attempt = await prisma.checkoutAttempt.create({
        data: {
          organizationId: organization.id,
          subscriptionPlanPriceId: targetPrice.id,
          provider: BillingProvider.STRIPE,
          status: CheckoutAttemptStatus.CREATING,
          idempotencyKey,
        },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      // First check whether this exact request already created the attempt.
      attempt = await prisma.checkoutAttempt.findUnique({
        where: { idempotencyKey },
      });

      if (attempt) {
        if (attempt.organizationId !== organization.id) {
          throw checkoutConflict('Request ID is already associated with another organization');
        }

        if (attempt.subscriptionPlanPriceId !== targetPrice.id) {
          throw checkoutConflict('Request ID has already been used for a different subscription plan price');
        }
      } else {
        // The partial unique index allows only one active attempt per organization.
        // Reuse that attempt when it is for the same plan.
        const activeAttempt = await prisma.checkoutAttempt.findFirst({
          where: {
            organizationId: organization.id,
            status: {
              in: ACTIVE_ATTEMPT_STATUSES,
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        });

        if (!activeAttempt) {
          throw error;
        }

        if (activeAttempt.subscriptionPlanPriceId !== targetPrice.id) {
          throw checkoutConflict('Another checkout attempt is already active for this organization');
        }

        // Resume the existing persisted attempt.
        // Its original idempotency key is used with Stripe below.
        attempt = activeAttempt;
      }
    }
  }

  if (!attempt) {
    throw new AppError('INTERNAL_ERROR', 'Unable to initialize checkout attempt', 500);
  }

  let billingCustomer = await getBillingCustomer({
    organizationId,
    userId,
  });

  if (!billingCustomer) {
    billingCustomer = await createBillingCustomer({
      organizationId,
      userId,
    });
  }

  const stripe = getStripeClient();

  // Existing OPEN attempt: return its current session or reconcile its state.
  if (attempt.status === CheckoutAttemptStatus.OPEN) {
    if (!attempt.providerCheckoutSessionId) {
      throw new AppError('INTERNAL_ERROR', 'OPEN checkout attempt is missing its Stripe Checkout Session ID', 500);
    }

    const existingSession = await stripe.checkout.sessions.retrieve(attempt.providerCheckoutSessionId);

    if (existingSession.status === 'open' && existingSession.url) {
      return {
        checkoutSessionId: existingSession.id,
        checkoutUrl: existingSession.url,
      };
    }

    if (existingSession.status === 'expired') {
      await prisma.checkoutAttempt.updateMany({
        where: {
          id: attempt.id,
          status: CheckoutAttemptStatus.OPEN,
        },
        data: {
          status: CheckoutAttemptStatus.EXPIRED,
        },
      });

      throw checkoutConflict('The previous checkout session has expired. Start a new checkout.');
    }

    throw checkoutConflict('Checkout has already completed or is being finalized');
  }

  if (attempt.status !== CheckoutAttemptStatus.CREATING) {
    throw checkoutConflict(`Checkout attempt cannot be resumed from status ${attempt.status}`);
  }

  // Resume or create the Stripe Checkout Session using the attempt's
  // stable idempotency key. Concurrent retries converge on the same session.
  const checkoutSession = await stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer: billingCustomer.providerCustomerId,
      line_items: [
        {
          price: targetPrice.providerPriceId,
          quantity: 1,
        },
      ],
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        organizationId: organization.id,
        subscriptionPlanPriceId: targetPrice.id,
        checkoutAttemptId: attempt.id,
      },
      subscription_data: {
        metadata: {
          organizationId: organization.id,
          subscriptionPlanPriceId: targetPrice.id,
          checkoutAttemptId: attempt.id,
        },
      },
    },
    {
      idempotencyKey: attempt.idempotencyKey,
    },
  );

  // Conditional update prevents overwriting a concurrent webhook transition.
  const attemptUpdate = await prisma.checkoutAttempt.updateMany({
    where: {
      id: attempt.id,
      status: CheckoutAttemptStatus.CREATING,
    },
    data: {
      status: CheckoutAttemptStatus.OPEN,
      providerCheckoutSessionId: checkoutSession.id,
      expiresAt: checkoutSession.expires_at ? new Date(checkoutSession.expires_at * 1000) : null,
    },
  });

  if (attemptUpdate.count !== 1) {
    const currentAttempt = await prisma.checkoutAttempt.findUnique({
      where: {
        id: attempt.id,
      },
    });

    if (
      currentAttempt &&
      currentAttempt?.providerCheckoutSessionId === checkoutSession.id &&
      currentAttempt.status === CheckoutAttemptStatus.OPEN
    ) {
      if (checkoutSession.url) {
        return {
          checkoutSessionId: checkoutSession.id,
          checkoutUrl: checkoutSession.url,
        };
      }
    }

    if (
      currentAttempt &&
      currentAttempt?.status === CheckoutAttemptStatus.COMPLETED &&
      currentAttempt.providerCheckoutSessionId === checkoutSession.id
    ) {
      throw checkoutConflict('Checkout has already completed');
    }

    throw checkoutConflict('Checkout attempt state changed while creating the session');
  }

  if (!checkoutSession.url) {
    throw new AppError('INTERNAL_ERROR', 'Stripe did not return a checkout URL', 500);
  }

  return {
    checkoutSessionId: checkoutSession.id,
    checkoutUrl: checkoutSession.url,
  };
}
