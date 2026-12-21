import type Stripe from 'stripe';

import { prisma } from '@server/shared/db/client.js';
import { getStripeClient } from '../../stripe-client.js';

function getStripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

function toDate(timestamp: number | null | undefined): Date | null {
  return timestamp == null ? null : new Date(timestamp * 1000);
}

function getSubscriptionPeriod(subscription: Stripe.Subscription): {
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
} {
  const firstItem = subscription.items.data[0];

  if (!firstItem) {
    throw new Error(`Stripe subscription ${subscription.id} has no subscription items`);
  }

  return {
    currentPeriodStart: new Date(firstItem.current_period_start * 1000),
    currentPeriodEnd: new Date(firstItem.current_period_end * 1000),
  };
}

export async function syncStripeSubscription(
  stripeSubscriptionId: string,
  stripeSubscriptionCreatedAt: bigint,
): Promise<void> {
  const stripe = getStripeClient();

  // Retrieve the current subscription state from Stripe.
  const stripeSubscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);

  const stripeCustomerId = getStripeId(stripeSubscription.customer);

  if (!stripeCustomerId) {
    throw new Error(`Stripe subscription ${stripeSubscription.id} has no customer`);
  }

  const subscriptionItem = stripeSubscription.items.data[0];

  if (!subscriptionItem) {
    throw new Error(`Stripe subscription ${stripeSubscription.id} has no items`);
  }

  const stripePriceId = getStripeId(subscriptionItem.price);

  if (!stripePriceId) {
    throw new Error(`Stripe subscription ${stripeSubscription.id} has no price`);
  }

  const billingCustomer = await prisma.billingCustomer.findFirst({
    where: {
      provider: 'STRIPE',
      providerCustomerId: stripeCustomerId,
    },
  });

  if (!billingCustomer) {
    throw new Error(`Billing customer not found for Stripe customer ${stripeCustomerId}`);
  }

  const subscriptionPlanPrice = await prisma.subscriptionPlanPrice.findFirst({
    where: {
      provider: 'STRIPE',
      providerPriceId: stripePriceId,
    },
    include: {
      subscriptionPlan: true,
    },
  });

  if (!subscriptionPlanPrice) {
    throw new Error(`Subscription plan price not found for Stripe price ${stripePriceId}`);
  }

  const period = getSubscriptionPeriod(stripeSubscription);

  const unitAmount = subscriptionItem.price.unit_amount;

  if (unitAmount == null) {
    throw new Error(`Stripe price ${stripePriceId} has no unit amount`);
  }

  const interval = subscriptionItem.price.recurring?.interval;

  if (interval !== 'month' && interval !== 'year') {
    throw new Error(`Unsupported Stripe billing interval: ${interval}`);
  }

  const subscriptionData = {
    organizationId: billingCustomer.organizationId,
    billingCustomerId: billingCustomer.id,
    subscriptionPlanId: subscriptionPlanPrice.subscriptionPlanId,
    subscriptionPlanPriceId: subscriptionPlanPrice.id,

    provider: 'STRIPE' as const,
    providerSubscriptionId: stripeSubscription.id,
    lastStripeEventCreatedAt: stripeSubscriptionCreatedAt,

    status: stripeSubscription.status.toUpperCase() as
      'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE' | 'INCOMPLETE_EXPIRED' | 'UNPAID' | 'PAUSED',

    currentPeriodStart: period.currentPeriodStart,
    currentPeriodEnd: period.currentPeriodEnd,

    trialStart: toDate(stripeSubscription.trial_start),
    trialEnd: toDate(stripeSubscription.trial_end),

    cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
    cancelAt: toDate(stripeSubscription.cancel_at),
    canceledAt: toDate(stripeSubscription.canceled_at),

    unitAmount,
    currency: subscriptionItem.price.currency.toUpperCase(),
    interval: interval.toUpperCase() as 'MONTH' | 'YEAR',

    startedAt: new Date(stripeSubscription.created * 1000),
  };

  await prisma.$transaction(async (tx) => {
    // Serialize synchronization for this Stripe subscription.
    await tx.$queryRaw`
      SELECT 1::int
      FROM (
        SELECT pg_advisory_xact_lock(
          hashtextextended(${stripeSubscription.id}, 0)
        )
      ) AS lock_result
    `;

    const existingSubscription = await tx.billingSubscription.findUnique({
      where: {
        provider_providerSubscriptionId: {
          provider: 'STRIPE',
          providerSubscriptionId: stripeSubscription.id,
        },
      },
    });

    // Ignore an older Stripe event.
    if (
      existingSubscription?.lastStripeEventCreatedAt != null &&
      existingSubscription.lastStripeEventCreatedAt > stripeSubscriptionCreatedAt
    ) {
      return;
    }

    const localSubscription = await tx.billingSubscription.upsert({
      where: {
        provider_providerSubscriptionId: {
          provider: 'STRIPE',
          providerSubscriptionId: stripeSubscription.id,
        },
      },
      create: subscriptionData,
      update: subscriptionData,
    });

    // Set the current subscription pointer only if it is unset
    // or already points to this subscription.
    if (stripeSubscription.status === 'canceled') {
      await tx.organization.updateMany({
        where: {
          id: billingCustomer.organizationId,
          currentBillingSubscriptionId: localSubscription.id,
        },
        data: {
          currentBillingSubscriptionId: null,
        },
      });
    } else {
      const pointerUpdate = await tx.organization.updateMany({
        where: {
          id: billingCustomer.organizationId,
          OR: [
            {
              currentBillingSubscriptionId: null,
            },
            {
              currentBillingSubscriptionId: localSubscription.id,
            },
          ],
        },
        data: {
          currentBillingSubscriptionId: localSubscription.id,
        },
      });

      if (pointerUpdate.count !== 1) {
        console.error('Could not update organization current subscription pointer', {
          organizationId: billingCustomer.organizationId,
          subscriptionId: localSubscription.id,
        });
      }
    }
  });
}
