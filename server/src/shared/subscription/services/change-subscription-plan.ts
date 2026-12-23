import { BillingProvider, SubscriptionStatus } from '@server/generated/prisma/client.js';

import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type ChangeSubscriptionPlanInput = {
  organizationId: string;
  userId: string;
  subscriptionPlanPriceId: string;
};

const ALLOWED_PLAN_CHANGE_STATUSES: SubscriptionStatus[] = [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING];

export async function changeSubscriptionPlan({
  organizationId,
  userId,
  subscriptionPlanPriceId,
}: ChangeSubscriptionPlanInput): Promise<{
  subscriptionId: string;
  stripeSubscriptionId: string;
  status: string;
  subscriptionPlanPriceId: string;
}> {
  const organization = await prisma.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      ownerUserId: true,
      currentBillingSubscription: {
        select: {
          id: true,
          provider: true,
          providerSubscriptionId: true,
          status: true,
          subscriptionPlanPriceId: true,
        },
      },
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can change the subscription plan', 403);
  }

  const subscription = organization.currentBillingSubscription;

  if (!subscription) {
    throw new AppError('NOT_FOUND', 'No current subscription found', 404);
  }

  if (subscription.provider !== BillingProvider.STRIPE) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Unsupported billing provider', 400);
  }

  if (!ALLOWED_PLAN_CHANGE_STATUSES.includes(subscription.status)) {
    throw new AppError(
      'BUSINESS_RULE_VIOLATION',
      'Plan changes are only allowed for active or trialing subscriptions. Purchase or recover a subscription first.',
      400,
    );
  }

  if (subscription.subscriptionPlanPriceId === subscriptionPlanPriceId) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Organization is already subscribed to this plan', 400);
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

  const stripe = getStripeClient();

  const stripeSubscription = await stripe.subscriptions.retrieve(subscription.providerSubscriptionId);

  if (stripeSubscription.items.data.length !== 1) {
    throw new AppError(
      'BUSINESS_RULE_VIOLATION',
      'Subscription plan changes require exactly one Stripe subscription item',
      400,
    );
  }

  const subscriptionItem = stripeSubscription.items.data[0];

  if (!subscriptionItem) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Stripe subscription has no subscription items', 400);
  }

  const updatedStripeSubscription = await stripe.subscriptions.update(
    subscription.providerSubscriptionId,
    {
      items: [
        {
          id: subscriptionItem.id,
          price: targetPrice.providerPriceId,
        },
      ],
      proration_behavior: 'create_prorations',
    },
    {
      idempotencyKey: [
        'change-subscription-plan',
        subscription.id,
        subscription.subscriptionPlanPriceId,
        targetPrice.id,
      ].join(':'),
    },
  );

  return {
    subscriptionId: subscription.id,
    stripeSubscriptionId: updatedStripeSubscription.id,
    status: updatedStripeSubscription.status,
    subscriptionPlanPriceId: targetPrice.id,
  };
}
