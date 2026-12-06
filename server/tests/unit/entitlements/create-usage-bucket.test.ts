import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    apiUsageBucket: {
      create: mocks.create,
    },
  },
}));

import { createUsageBucket } from '@server/shared/entitlements/api-usage/create-usage-bucket.js';

const periodStart = new Date('2026-11-01T00:00:00.000Z');
const periodEnd = new Date('2026-12-01T00:00:00.000Z');

describe('Create Usage Bucket', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a usage bucket with the supplied organization and period', async () => {
    const bucket = {
      id: 'bucket_123',
      organizationId: 'org_123',
      periodStart,
      periodEnd,
      committedRequests: 0,
      reservedRequests: 0,
    };

    mocks.create.mockResolvedValue(bucket);

    const result = await createUsageBucket({
      organizationId: 'org_123',
      periodStart,
      periodEnd,
    });

    expect(result).toEqual(bucket);

    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_123',
        periodStart,
        periodEnd,
      },
    });
  });

  it('uses the provided transaction instead of global Prisma', async () => {
    const txCreate = vi.fn().mockResolvedValue({ id: 'bucket_tx' });

    const tx = {
      apiUsageBucket: {
        create: txCreate,
      },
    };

    const result = await createUsageBucket({
      organizationId: 'org_123',
      periodStart,
      periodEnd,
      tx: tx as never,
    });

    expect(result).toEqual({ id: 'bucket_tx' });
    expect(txCreate).toHaveBeenCalledOnce();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('propagates database errors', async () => {
    const error = new Error('Database unavailable');

    mocks.create.mockRejectedValue(error);

    await expect(
      createUsageBucket({
        organizationId: 'org_123',
        periodStart,
        periodEnd,
      }),
    ).rejects.toThrow('Database unavailable');
  });
});
