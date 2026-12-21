import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  billingCustomerFindFirst: vi.fn(),
  subscriptionPlanPriceFindFirst: vi.fn(),
  billingSubscriptionFindUnique: vi.fn(),
  billingSubscriptionUpsert: vi.fn(),
  organizationUpdateMany: vi.fn(),
  queryRaw: vi.fn(),
  transaction: vi.fn(),
  stripeSubscriptionRetrieve: vi.fn(),
  getStripeClient: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    billingCustomer: {
      findFirst: mocks.billingCustomerFindFirst,
    },
    subscriptionPlanPrice: {
      findFirst: mocks.subscriptionPlanPriceFindFirst,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: mocks.getStripeClient,
}));

import { syncStripeSubscription } from '@server/shared/billing/services/webhooks/sync-stripe-subscription.js';

describe('syncStripeSubscription', () => {
  const stripeSubscriptionId = 'sub_test_123';
  const eventCreatedAt = BigInt(1_700_000_000);

  const billingCustomer = {
    id: 'billing_customer_123',
    organizationId: 'org_123',
  };

  const subscriptionPlanPrice = {
    id: 'plan_price_123',
    subscriptionPlanId: 'plan_123',
    subscriptionPlan: {
      id: 'plan_123',
    },
  };

  const localSubscription = {
    id: 'local_subscription_123',
  };

  const stripeSubscription = {
    id: stripeSubscriptionId,
    customer: 'cus_test_123',
    status: 'active',
    created: 1_700_000_000,
    trial_start: null,
    trial_end: null,
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    items: {
      data: [
        {
          current_period_start: 1_700_000_000,
          current_period_end: 1_702_592_000,
          price: {
            id: 'price_test_123',
            unit_amount: 700,
            currency: 'usd',
            recurring: {
              interval: 'month',
            },
          },
        },
      ],
    },
  };

  const tx = {
    $queryRaw: mocks.queryRaw,
    billingSubscription: {
      findUnique: mocks.billingSubscriptionFindUnique,
      upsert: mocks.billingSubscriptionUpsert,
    },
    organization: {
      updateMany: mocks.organizationUpdateMany,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.getStripeClient.mockReturnValue({
      subscriptions: {
        retrieve: mocks.stripeSubscriptionRetrieve,
      },
    });

    mocks.stripeSubscriptionRetrieve.mockResolvedValue(stripeSubscription);

    mocks.billingCustomerFindFirst.mockResolvedValue(billingCustomer);

    mocks.subscriptionPlanPriceFindFirst.mockResolvedValue(subscriptionPlanPrice);

    mocks.billingSubscriptionFindUnique.mockResolvedValue(null);

    mocks.billingSubscriptionUpsert.mockResolvedValue(localSubscription);

    mocks.organizationUpdateMany.mockResolvedValue({
      count: 1,
    });

    mocks.queryRaw.mockResolvedValue([]);

    mocks.transaction.mockImplementation(async (callback: (transaction: typeof tx) => Promise<void>) => callback(tx));
  });

  it('retrieves Stripe subscription and synchronizes local subscription', async () => {
    await syncStripeSubscription(stripeSubscriptionId, eventCreatedAt);

    expect(mocks.stripeSubscriptionRetrieve).toHaveBeenCalledWith(stripeSubscriptionId);

    expect(mocks.billingCustomerFindFirst).toHaveBeenCalledWith({
      where: {
        provider: 'STRIPE',
        providerCustomerId: 'cus_test_123',
      },
    });

    expect(mocks.subscriptionPlanPriceFindFirst).toHaveBeenCalledWith({
      where: {
        provider: 'STRIPE',
        providerPriceId: 'price_test_123',
      },
      include: {
        subscriptionPlan: true,
      },
    });

    expect(mocks.billingSubscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          provider_providerSubscriptionId: {
            provider: 'STRIPE',
            providerSubscriptionId: stripeSubscriptionId,
          },
        },
        create: expect.objectContaining({
          organizationId: billingCustomer.organizationId,
          billingCustomerId: billingCustomer.id,
          subscriptionPlanId: subscriptionPlanPrice.subscriptionPlanId,
          subscriptionPlanPriceId: subscriptionPlanPrice.id,
          provider: 'STRIPE',
          providerSubscriptionId: stripeSubscriptionId,
          lastStripeEventCreatedAt: eventCreatedAt,
          status: 'ACTIVE',
          unitAmount: 700,
          currency: 'USD',
          interval: 'MONTH',
        }),
        update: expect.objectContaining({
          lastStripeEventCreatedAt: eventCreatedAt,
          status: 'ACTIVE',
        }),
      }),
    );

    expect(mocks.organizationUpdateMany).toHaveBeenCalledWith({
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
  });

  it('skips synchronization when the incoming event is stale', async () => {
    mocks.billingSubscriptionFindUnique.mockResolvedValue({
      id: localSubscription.id,
      lastStripeEventCreatedAt: eventCreatedAt + BigInt(10),
    });

    await syncStripeSubscription(stripeSubscriptionId, eventCreatedAt);

    expect(mocks.billingSubscriptionUpsert).not.toHaveBeenCalled();
    expect(mocks.organizationUpdateMany).not.toHaveBeenCalled();
  });

  it('synchronizes when the previous event timestamp is null', async () => {
    mocks.billingSubscriptionFindUnique.mockResolvedValue({
      id: localSubscription.id,
      lastStripeEventCreatedAt: null,
    });

    await syncStripeSubscription(stripeSubscriptionId, eventCreatedAt);

    expect(mocks.billingSubscriptionUpsert).toHaveBeenCalled();
    expect(mocks.organizationUpdateMany).toHaveBeenCalled();
  });

  it('clears the organization current subscription pointer for a canceled subscription', async () => {
    mocks.stripeSubscriptionRetrieve.mockResolvedValue({
      ...stripeSubscription,
      status: 'canceled',
    });

    await syncStripeSubscription(stripeSubscriptionId, eventCreatedAt);

    expect(mocks.organizationUpdateMany).toHaveBeenCalledWith({
      where: {
        id: billingCustomer.organizationId,
        currentBillingSubscriptionId: localSubscription.id,
      },
      data: {
        currentBillingSubscriptionId: null,
      },
    });
  });

  it('throws when the billing customer is not found', async () => {
    mocks.billingCustomerFindFirst.mockResolvedValue(null);

    await expect(syncStripeSubscription(stripeSubscriptionId, eventCreatedAt)).rejects.toThrow(
      'Billing customer not found for Stripe customer cus_test_123',
    );

    expect(mocks.billingSubscriptionUpsert).not.toHaveBeenCalled();
  });

  it('throws when the subscription plan price is not found', async () => {
    mocks.subscriptionPlanPriceFindFirst.mockResolvedValue(null);

    await expect(syncStripeSubscription(stripeSubscriptionId, eventCreatedAt)).rejects.toThrow(
      'Subscription plan price not found for Stripe price price_test_123',
    );

    expect(mocks.billingSubscriptionUpsert).not.toHaveBeenCalled();
  });

  it('propagates Stripe retrieval failures', async () => {
    const stripeError = new Error('Stripe API unavailable');

    mocks.stripeSubscriptionRetrieve.mockRejectedValue(stripeError);

    await expect(syncStripeSubscription(stripeSubscriptionId, eventCreatedAt)).rejects.toBe(stripeError);
  });
});
