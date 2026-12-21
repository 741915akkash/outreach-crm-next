import type Stripe from 'stripe';

import { prisma } from '@server/shared/db/client.js';

interface HandleStripeEventDependencies {
  syncStripeSubscription: (stripeSubscriptionId: string, stripeEventCreatedAt: bigint) => Promise<void>;
}

function getStripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;

  return typeof value === 'string' ? value : value.id;
}

async function updateCheckoutAttemptFromSession(
  session: Stripe.Checkout.Session,
  status: 'COMPLETED' | 'EXPIRED',
): Promise<void> {
  const checkoutAttemptId = session.metadata?.checkoutAttemptId;

  const attemptWhere = checkoutAttemptId
    ? {
        id: checkoutAttemptId,
        OR: [{ providerCheckoutSessionId: null }, { providerCheckoutSessionId: session.id }],
      }
    : {
        providerCheckoutSessionId: session.id,
      };

  const result = await prisma.checkoutAttempt.updateMany({
    where: {
      AND: [
        {
          status: {
            in: ['CREATING', 'OPEN'],
          },
        },
        attemptWhere,
      ],
    },
    data: {
      status,
      providerCheckoutSessionId: session.id,
      ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
    },
  });

  if (result.count === 1) {
    return;
  }

  const existingAttempt = checkoutAttemptId
    ? await prisma.checkoutAttempt.findUnique({
        where: {
          id: checkoutAttemptId,
        },
        select: {
          status: true,
          providerCheckoutSessionId: true,
        },
      })
    : await prisma.checkoutAttempt.findUnique({
        where: {
          providerCheckoutSessionId: session.id,
        },
        select: {
          status: true,
          providerCheckoutSessionId: true,
        },
      });

  if (existingAttempt?.status === status && existingAttempt.providerCheckoutSessionId === session.id) {
    return;
  }

  if (status === 'COMPLETED') {
    throw new Error(`Unable to complete checkout attempt for Stripe session ${session.id}.`);
  }
}

export async function handleStripeEvent(
  event: Stripe.Event,
  dependencies: HandleStripeEventDependencies,
): Promise<void> {
  const { syncStripeSubscription } = dependencies;

  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;

      await syncStripeSubscription(subscription.id, BigInt(event.created));

      return;
    }

    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;

      const stripeSubscriptionId = getStripeId(session.subscription);

      if (!stripeSubscriptionId) {
        throw new Error(`Checkout session ${session.id} completed without a subscription ID.`);
      }

      await syncStripeSubscription(stripeSubscriptionId, BigInt(event.created));

      await updateCheckoutAttemptFromSession(session, 'COMPLETED');

      return;
    }

    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session;

      await updateCheckoutAttemptFromSession(session, 'EXPIRED');

      return;
    }

    default:
      // Unhandled event types are intentionally acknowledged.
      return;
  }
}
