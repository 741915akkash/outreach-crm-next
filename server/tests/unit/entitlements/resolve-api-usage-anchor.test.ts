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

import { resolveApiUsageAnchor } from '@server/shared/entitlements/api-usage/resolve-api-usage-anchor.js';

import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

const now = new Date('2026-11-30T10:00:00.000Z');

const organizationCreatedAt = new Date('2026-01-10T08:00:00.000Z');
const subscriptionStartedAt = new Date('2026-06-15T12:00:00.000Z');
const currentPeriodEnd = new Date('2026-12-01T10:00:00.000Z');

function createOrganization(subscription: unknown = null) {
  return {
    createdAt: organizationCreatedAt,
    currentBillingSubscription: subscription,
  };
}

function createSubscription(
  status: 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED',
  periodEnd: Date | null = currentPeriodEnd,
) {
  return {
    status,
    currentPeriodEnd: periodEnd,
    startedAt: subscriptionStartedAt,
  };
}

describe('Resolve API Usage Anchor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws NOT_FOUND when the organization does not exist', async () => {
    mocks.organizationFindUnique.mockResolvedValue(null);

    await expect(
      resolveApiUsageAnchor({
        organizationId: 'org_missing',
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.NOT_FOUND,
      status: 404,
    });
  });

  it('uses organization createdAt when there is no subscription', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization());

    const result = await resolveApiUsageAnchor({
      organizationId: 'org_123',
      now,
    });

    expect(result).toBe(organizationCreatedAt);
  });

  it.each(['ACTIVE', 'TRIALING'] as const)('uses subscription startedAt for %s subscriptions', async (status) => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription(status)));

    const result = await resolveApiUsageAnchor({
      organizationId: 'org_123',
      now,
    });

    expect(result).toBe(subscriptionStartedAt);
  });

  it('uses subscription startedAt for PAST_DUE before period end', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('PAST_DUE')));

    const result = await resolveApiUsageAnchor({
      organizationId: 'org_123',
      now,
    });

    expect(result).toBe(subscriptionStartedAt);
  });

  it.each([
    ['at period end', now],
    ['after period end', new Date('2026-12-02T10:00:00.000Z')],
  ] as const)('uses organization createdAt for PAST_DUE subscriptions %s', async (_description, currentTime) => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('PAST_DUE', now)));

    const result = await resolveApiUsageAnchor({
      organizationId: 'org_123',
      now: currentTime,
    });

    expect(result).toBe(organizationCreatedAt);
  });

  it('uses organization createdAt for ineligible subscriptions', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('CANCELED')));

    const result = await resolveApiUsageAnchor({
      organizationId: 'org_123',
      now,
    });

    expect(result).toBe(organizationCreatedAt);
  });
});
