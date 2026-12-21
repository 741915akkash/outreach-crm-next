import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    apiUsageBucket: {
      findUnique: mocks.findUnique,
    },
  },
}));

import { getUsageBucket } from '@server/shared/entitlements/api-usage/get-usage-bucket.js';

const periodStart = new Date('2026-11-01T00:00:00.000Z');

describe('Get Usage Bucket', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finds a usage bucket using organizationId and periodStart', async () => {
    const bucket = {
      id: 'bucket_123',
      organizationId: 'org_123',
      periodStart,
      committedRequests: 100,
      reservedRequests: 5,
    };

    mocks.findUnique.mockResolvedValue(bucket);

    const result = await getUsageBucket({
      organizationId: 'org_123',
      periodStart,
    });

    expect(result).toEqual(bucket);

    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: {
        organizationId_periodStart: {
          organizationId: 'org_123',
          periodStart,
        },
      },
    });
  });

  it('returns null when no usage bucket exists', async () => {
    mocks.findUnique.mockResolvedValue(null);

    const result = await getUsageBucket({
      organizationId: 'org_123',
      periodStart,
    });

    expect(result).toBeNull();
  });

  it('uses the provided transaction instead of global Prisma', async () => {
    const txFindUnique = vi.fn().mockResolvedValue({ id: 'bucket_tx' });

    const tx = {
      apiUsageBucket: {
        findUnique: txFindUnique,
      },
    };

    const result = await getUsageBucket({
      organizationId: 'org_123',
      periodStart,
      tx: tx as never,
    });

    expect(result).toEqual({ id: 'bucket_tx' });
    expect(txFindUnique).toHaveBeenCalledOnce();
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
