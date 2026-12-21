import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  organizationFindUnique: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: mocks.organizationFindUnique,
    },
  },
}));

import { getSubscription } from '@server/shared/subscription/services/get-subscription';

const input = {
  organizationId: 'org_1',
  userId: 'user_owner',
};

const subscription = {
  id: 'sub_1',
  status: 'ACTIVE',
  currentPeriodStart: new Date('2026-12-01T00:00:00.000Z'),
  currentPeriodEnd: new Date('2027-01-01T00:00:00.000Z'),
  trialStart: null,
  trialEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  canceledAt: null,
  endedAt: null,
  unitAmount: 700,
  currency: 'USD',
  interval: 'MONTH',
  startedAt: new Date('2026-12-01T00:00:00.000Z'),
  subscriptionPlan: {
    code: 'STARTER',
    name: 'Starter',
    description: 'Starter plan',
    features: ['contacts'],
    limits: {
      contacts: 1000,
    },
  },
  subscriptionPlanPrice: {
    interval: 'MONTH',
    unitAmount: 700,
    currency: 'USD',
  },
};

const organization = {
  ownerUserId: 'user_owner',
  currentBillingSubscription: subscription,
};

describe('getSubscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.organizationFindUnique.mockResolvedValue(organization);
  });

  it('throws when the organization is not found', async () => {
    mocks.organizationFindUnique.mockResolvedValue(null);

    await expect(getSubscription(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('throws when the user is not the organization owner', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      ownerUserId: 'user_other',
    });

    await expect(getSubscription(input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(mocks.organizationFindUnique).toHaveBeenCalledTimes(1);
  });

  it('queries the organization by ID and selects the required subscription fields', async () => {
    await getSubscription(input);

    expect(mocks.organizationFindUnique).toHaveBeenCalledWith({
      where: {
        id: input.organizationId,
      },
      select: {
        ownerUserId: true,
        currentBillingSubscription: {
          select: {
            id: true,
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            trialStart: true,
            trialEnd: true,
            cancelAtPeriodEnd: true,
            cancelAt: true,
            canceledAt: true,
            endedAt: true,
            unitAmount: true,
            currency: true,
            interval: true,
            startedAt: true,
            subscriptionPlan: {
              select: {
                code: true,
                name: true,
                description: true,
                features: true,
                limits: true,
              },
            },
            subscriptionPlanPrice: {
              select: {
                interval: true,
                unitAmount: true,
                currency: true,
              },
            },
          },
        },
      },
    });
  });

  it('returns the current subscription details for the organization owner', async () => {
    await expect(getSubscription(input)).resolves.toEqual(subscription);
  });

  it('returns null when the organization has no current subscription', async () => {
    mocks.organizationFindUnique.mockResolvedValue({
      ...organization,
      currentBillingSubscription: null,
    });

    await expect(getSubscription(input)).resolves.toBeNull();
  });
});
