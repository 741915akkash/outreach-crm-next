import { BillingProvider, SubscriptionStatus } from '@server/generated/prisma/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  organizationFindUnique: vi.fn(),
  subscriptionPlanPriceFindFirst: vi.fn(),
  stripeSubscriptionsRetrieve: vi.fn(),
  stripeSubscriptionsUpdate: vi.fn(),
  getStripeClient: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: mocks.organizationFindUnique,
    },
    subscriptionPlanPrice: {
      findFirst: mocks.subscriptionPlanPriceFindFirst,
    },
  },
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: mocks.getStripeClient,
}));

import { changeSubscriptionPlan } from '@server/shared/subscription/services/change-subscription-plan';

const input = {
  organizationId: 'org_1',
  userId: 'user_owner',
  subscriptionPlanPriceId: 'price_plan_new',
};

const organization = {
  ownerUserId: 'user_owner',
  currentBillingSubscription: {
    id: 'sub_local_1',
    provider: BillingProvider.STRIPE,
    providerSubscriptionId: 'sub_stripe_1',
    status: SubscriptionStatus.ACTIVE,
    subscriptionPlanPriceId: 'price_plan_current',
  },
};

const targetPrice = {
  id: 'price_plan_new',
  providerPriceId: 'price_stripe_new',
};

const stripeSubscription = {
  id: 'sub_stripe_1',
  items: {
    data: [
      {
        id: 'si_1',
        price: {
          id: 'price_stripe_current',
        },
      },
    ],
  },
};

const updatedStripeSubscription = {
  id: 'sub_stripe_1',
  status: 'active',
};

describe('changeSubscriptionPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.organizationFindUnique.mockResolvedValue(organization);
    mocks.subscriptionPlanPriceFindFirst.mockResolvedValue(targetPrice);

    mocks.stripeSubscriptionsRetrieve.mockResolvedValue(stripeSubscription);
    mocks.stripeSubscriptionsUpdate.mockResolvedValue(updatedStripeSubscription);

    mocks.getStripeClient.mockReturnValue({
      subscriptions: {
        retrieve: mocks.stripeSubscriptionsRetrieve,
        update: mocks.stripeSubscriptionsUpdate,
      },
    });
  });

  it('throws when the organization is not found', async () => {
    mocks.organizationFindUnique.mockResolvedValue(null);

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('queries the organization by ID and selects the required subscription fields', async () => {
    await changeSubscriptionPlan(input);

    expect(mocks.organizationFindUnique).toHaveBeenCalledWith({
      where: {
        id: input.organizationId,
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
  });

  it('throws when the user is not the organization owner', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      ownerUserId: 'user_other',
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('throws when the organization has no current subscription', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      currentBillingSubscription: null,
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('throws when the subscription provider is unsupported', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      currentBillingSubscription: {
        ...organization.currentBillingSubscription,
        provider: 'MANUAL' as BillingProvider,
      },
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it.each([
    SubscriptionStatus.CANCELED,
    SubscriptionStatus.PAST_DUE,
    SubscriptionStatus.UNPAID,
    SubscriptionStatus.INCOMPLETE,
    SubscriptionStatus.INCOMPLETE_EXPIRED,
  ])('rejects plan changes when subscription status is %s', async (status) => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      currentBillingSubscription: {
        ...organization.currentBillingSubscription,
        status,
      },
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('throws when the requested plan is already active', async () => {
    await expect(
      changeSubscriptionPlan({
        ...input,
        subscriptionPlanPriceId: 'price_plan_current',
      }),
    ).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mocks.subscriptionPlanPriceFindFirst).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('queries only active Stripe prices belonging to active plans', async () => {
    await changeSubscriptionPlan(input);

    expect(mocks.subscriptionPlanPriceFindFirst).toHaveBeenCalledWith({
      where: {
        id: input.subscriptionPlanPriceId,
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
  });

  it('throws when the target plan price is not active or not found', async () => {
    mocks.subscriptionPlanPriceFindFirst.mockResolvedValue(null);

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(mocks.stripeSubscriptionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('throws when Stripe subscription has multiple items', async () => {
    mocks.stripeSubscriptionsRetrieve.mockResolvedValue({
      ...stripeSubscription,
      items: {
        data: [{ id: 'si_1' }, { id: 'si_2' }],
      },
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('throws when Stripe subscription has no items', async () => {
    mocks.stripeSubscriptionsRetrieve.mockResolvedValue({
      ...stripeSubscription,
      items: {
        data: [],
      },
    });

    await expect(changeSubscriptionPlan(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('updates the Stripe subscription with the target price and proration', async () => {
    const result = await changeSubscriptionPlan(input);

    expect(mocks.stripeSubscriptionsRetrieve).toHaveBeenCalledWith('sub_stripe_1');

    expect(mocks.stripeSubscriptionsUpdate).toHaveBeenCalledWith(
      'sub_stripe_1',
      {
        items: [
          {
            id: 'si_1',
            price: 'price_stripe_new',
          },
        ],
        proration_behavior: 'create_prorations',
      },
      {
        idempotencyKey: 'change-subscription-plan:sub_local_1:price_plan_current:price_plan_new',
      },
    );

    expect(result).toEqual({
      subscriptionId: 'sub_local_1',
      stripeSubscriptionId: 'sub_stripe_1',
      status: 'active',
      subscriptionPlanPriceId: 'price_plan_new',
    });
  });

  it('allows plan changes for trialing subscriptions', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      currentBillingSubscription: {
        ...organization.currentBillingSubscription,
        status: SubscriptionStatus.TRIALING,
      },
    });

    await expect(changeSubscriptionPlan(input)).resolves.toMatchObject({
      subscriptionId: 'sub_local_1',
      subscriptionPlanPriceId: 'price_plan_new',
    });

    expect(mocks.stripeSubscriptionsUpdate).toHaveBeenCalled();
  });

  it('propagates Stripe retrieval errors', async () => {
    const error = new Error('Stripe retrieval failed');

    mocks.stripeSubscriptionsRetrieve.mockRejectedValue(error);

    await expect(changeSubscriptionPlan(input)).rejects.toBe(error);

    expect(mocks.stripeSubscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('propagates Stripe update errors', async () => {
    const error = new Error('Stripe update failed');

    mocks.stripeSubscriptionsUpdate.mockRejectedValue(error);

    await expect(changeSubscriptionPlan(input)).rejects.toBe(error);
  });
});
