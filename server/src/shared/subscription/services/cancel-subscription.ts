import { BillingProvider, SubscriptionStatus } from '@server/generated/prisma/client.js';

import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type CancelSubscriptionInput = {
  organizationId: string;
  userId: string;
};

const CANCELLABLE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.TRIALING,
  SubscriptionStatus.PAST_DUE,
  SubscriptionStatus.UNPAID,
  SubscriptionStatus.PAUSED,
  SubscriptionStatus.INCOMPLETE,
];

export async function cancelSubscription({ organizationId, userId }: CancelSubscriptionInput) {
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
          cancelAtPeriodEnd: true,
          cancelAt: true,
        },
      },
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can cancel the subscription', 403);
  }

  const subscription = organization.currentBillingSubscription;

  if (!subscription) {
    throw new AppError('NOT_FOUND', 'No current subscription found', 404);
  }

  if (subscription.provider !== BillingProvider.STRIPE) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Unsupported billing provider', 400);
  }

  if (subscription.status === SubscriptionStatus.CANCELED) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Subscription is already canceled', 400);
  }

  if (subscription.status === SubscriptionStatus.INCOMPLETE_EXPIRED) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Expired incomplete subscriptions cannot be canceled', 400);
  }

  if (!CANCELLABLE_SUBSCRIPTION_STATUSES.includes(subscription.status)) {
    throw new AppError('BUSINESS_RULE_VIOLATION', 'Subscription cannot be canceled in its current status', 400);
  }

  if (subscription.cancelAtPeriodEnd) {
    return {
      subscriptionId: subscription.id,
      cancelAtPeriodEnd: true,
      cancelAt: subscription.cancelAt,
    };
  }

  const stripe = getStripeClient();

  const stripeSubscription = await stripe.subscriptions.update(subscription.providerSubscriptionId, {
    cancel_at_period_end: true,
  });

  return {
    subscriptionId: subscription.id,
    cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
    cancelAt: stripeSubscription.cancel_at ? new Date(stripeSubscription.cancel_at * 1000) : null,
  };
}
