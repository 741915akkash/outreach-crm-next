import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: vi.fn(),
}));

import { BillingProvider, SubscriptionStatus } from '@server/generated/prisma/client.js';
import { prisma } from '@server/shared/db/client.js';
import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { cancelSubscription } from '@server/shared/subscription/services/cancel-subscription.js';

const findUnique = prisma.organization.findUnique as ReturnType<typeof vi.fn>;
const mockGetStripeClient = getStripeClient as ReturnType<typeof vi.fn>;

const organizationId = 'org_test_123';
const userId = 'user_owner_123';
const subscriptionId = 'subscription_test_123';
const stripeSubscriptionId = 'sub_stripe_123';

const stripeUpdate = vi.fn();

function createOrganization(overrides: Record<string, unknown> = {}) {
  return {
    ownerUserId: userId,
    currentBillingSubscription: {
      id: subscriptionId,
      provider: BillingProvider.STRIPE,
      providerSubscriptionId: stripeSubscriptionId,
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: false,
      cancelAt: null,
    },
    ...overrides,
  };
}

describe('cancelSubscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    stripeUpdate.mockResolvedValue({
      cancel_at_period_end: true,
      cancel_at: 1_800_000_000,
    });

    mockGetStripeClient.mockReturnValue({
      subscriptions: {
        update: stripeUpdate,
      },
    });
  });

  it('throws NOT_FOUND when the organization does not exist', async () => {
    findUnique.mockResolvedValue(null);

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when the user is not the organization owner', async () => {
    findUnique.mockResolvedValue(createOrganization({ ownerUserId: 'another_user' }));

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND when there is no current subscription', async () => {
    findUnique.mockResolvedValue(createOrganization({ currentBillingSubscription: null }));

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('throws a business rule error for an unsupported billing provider', async () => {
    findUnique.mockResolvedValue(
      createOrganization({
        currentBillingSubscription: {
          ...createOrganization().currentBillingSubscription,
          provider: 'UNSUPPORTED_PROVIDER',
        },
      }),
    );

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('throws when the subscription is already canceled', async () => {
    findUnique.mockResolvedValue(
      createOrganization({
        currentBillingSubscription: {
          ...createOrganization().currentBillingSubscription,
          status: SubscriptionStatus.CANCELED,
        },
      }),
    );

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('throws when the subscription is INCOMPLETE_EXPIRED', async () => {
    findUnique.mockResolvedValue(
      createOrganization({
        currentBillingSubscription: {
          ...createOrganization().currentBillingSubscription,
          status: SubscriptionStatus.INCOMPLETE_EXPIRED,
        },
      }),
    );

    await expect(cancelSubscription({ organizationId, userId })).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 400,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
  });

  it('returns existing cancellation details without calling Stripe when cancellation is already scheduled', async () => {
    const cancelAt = new Date('2027-01-01T00:00:00.000Z');

    findUnique.mockResolvedValue(
      createOrganization({
        currentBillingSubscription: {
          ...createOrganization().currentBillingSubscription,
          cancelAtPeriodEnd: true,
          cancelAt,
        },
      }),
    );

    await expect(cancelSubscription({ organizationId, userId })).resolves.toEqual({
      subscriptionId,
      cancelAtPeriodEnd: true,
      cancelAt,
    });

    expect(mockGetStripeClient).not.toHaveBeenCalled();
    expect(stripeUpdate).not.toHaveBeenCalled();
  });

  it.each([
    SubscriptionStatus.ACTIVE,
    SubscriptionStatus.TRIALING,
    SubscriptionStatus.PAST_DUE,
    SubscriptionStatus.UNPAID,
    SubscriptionStatus.PAUSED,
    SubscriptionStatus.INCOMPLETE,
  ])('cancels a subscription in %s status through Stripe', async (status) => {
    findUnique.mockResolvedValue(
      createOrganization({
        currentBillingSubscription: {
          ...createOrganization().currentBillingSubscription,
          status,
        },
      }),
    );

    const result = await cancelSubscription({ organizationId, userId });

    expect(mockGetStripeClient).toHaveBeenCalledOnce();
    expect(stripeUpdate).toHaveBeenCalledWith(stripeSubscriptionId, {
      cancel_at_period_end: true,
    });

    expect(result).toEqual({
      subscriptionId,
      cancelAtPeriodEnd: true,
      cancelAt: new Date(1_800_000_000 * 1000),
    });
  });

  it('returns null cancelAt when Stripe does not provide a cancel timestamp', async () => {
    stripeUpdate.mockResolvedValue({
      cancel_at_period_end: true,
      cancel_at: null,
    });

    findUnique.mockResolvedValue(createOrganization());

    await expect(cancelSubscription({ organizationId, userId })).resolves.toEqual({
      subscriptionId,
      cancelAtPeriodEnd: true,
      cancelAt: null,
    });
  });

  it('returns null cancelAt when Stripe provides a zero timestamp', async () => {
    stripeUpdate.mockResolvedValue({
      cancel_at_period_end: true,
      cancel_at: 0,
    });

    findUnique.mockResolvedValue(createOrganization());

    await expect(cancelSubscription({ organizationId, userId })).resolves.toEqual({
      subscriptionId,
      cancelAtPeriodEnd: true,
      cancelAt: null,
    });
  });

  it('propagates Stripe API errors', async () => {
    const stripeError = new Error('Stripe API unavailable');
    stripeUpdate.mockRejectedValue(stripeError);

    findUnique.mockResolvedValue(createOrganization());

    await expect(cancelSubscription({ organizationId, userId })).rejects.toThrow(stripeError);
  });
});
