import { listBillingPlans } from '@server/shared/billing/services/list-billing-plans.js';
import { prisma } from '@server/shared/db/client.js';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    subscriptionPlan: {
      findMany: vi.fn(),
    },
  },
}));

const mockPlans = [
  {
    id: 'plan_basic',
    code: 'BASIC',
    name: 'Basic',
    description: 'Basic CRM plan',
    features: ['contacts', 'deals'],
    limits: { contacts: 1000 },
    prices: [
      {
        id: 'price_monthly',
        interval: 'MONTH',
        unitAmount: 700,
        currency: 'USD',
      },
    ],
  },
];

describe('listBillingPlans', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.subscriptionPlan.findMany).mockResolvedValue(mockPlans as never);
  });

  it('returns active plans with their active prices', async () => {
    const result = await listBillingPlans();

    expect(result).toEqual({
      data: mockPlans,
    });
  });

  it('returns an empty data array when no active plans exist', async () => {
    vi.mocked(prisma.subscriptionPlan.findMany).mockResolvedValue([]);

    const result = await listBillingPlans();

    expect(result).toEqual({
      data: [],
    });
  });

  it('queries plans using the expected filters, ordering, and selected fields', async () => {
    await listBillingPlans();

    expect(prisma.subscriptionPlan.findMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
      },
      orderBy: [
        {
          sortOrder: 'asc',
        },
        {
          id: 'asc',
        },
      ],
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        features: true,
        limits: true,
        prices: {
          where: {
            isActive: true,
          },
          orderBy: [
            {
              interval: 'asc',
            },
            {
              unitAmount: 'asc',
            },
          ],
          select: {
            id: true,
            interval: true,
            unitAmount: true,
            currency: true,
          },
        },
      },
    });
  });

  it('propagates database errors', async () => {
    const databaseError = new Error('Database unavailable');

    vi.mocked(prisma.subscriptionPlan.findMany).mockRejectedValue(databaseError);

    await expect(listBillingPlans()).rejects.toBe(databaseError);
  });
});
