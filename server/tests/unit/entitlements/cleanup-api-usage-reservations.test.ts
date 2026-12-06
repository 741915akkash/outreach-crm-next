import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    apiUsageReservation: {
      findMany: mocks.findMany,
      deleteMany: mocks.deleteMany,
    },
  },
}));

import { cleanupApiUsageReservations } from '@server/shared/entitlements/api-usage/cleanup-api-usage-reservations.js';

const now = new Date('2026-11-30T10:00:00.000Z');

function getRetentionCutoff() {
  return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
}

describe('Cleanup API Usage Reservations', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.findMany.mockResolvedValue([]);
    mocks.deleteMany.mockResolvedValue({ count: 0 });
  });

  it('returns zero when there are no eligible reservations', async () => {
    const result = await cleanupApiUsageReservations(now);

    expect(result).toEqual({
      deleted: 0,
    });

    expect(mocks.findMany).toHaveBeenCalledOnce();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it('selects only finalized reservations older than 90 days', async () => {
    await cleanupApiUsageReservations(now);

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: {
        status: {
          in: ['COMMITTED', 'RELEASED'],
        },
        finalizedAt: {
          lt: getRetentionCutoff(),
        },
      },
      select: {
        id: true,
      },
      orderBy: {
        finalizedAt: 'asc',
      },
      take: 500,
    });
  });

  it('uses a batch size of 500', async () => {
    await cleanupApiUsageReservations(now);

    expect(mocks.findMany.mock.calls[0][0].take).toBe(500);
  });

  it('deletes the selected reservation IDs with the same eligibility conditions', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'reservation_1' }, { id: 'reservation_2' }]);

    await cleanupApiUsageReservations(now);

    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ['reservation_1', 'reservation_2'],
        },
        status: {
          in: ['COMMITTED', 'RELEASED'],
        },
        finalizedAt: {
          lt: getRetentionCutoff(),
        },
      },
    });
  });

  it('returns the number of deleted reservations', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'reservation_1' }, { id: 'reservation_2' }]);

    mocks.deleteMany.mockResolvedValue({
      count: 2,
    });

    const result = await cleanupApiUsageReservations(now);

    expect(result).toEqual({
      deleted: 2,
    });
  });

  it('processes multiple full batches until a smaller batch is returned', async () => {
    const firstBatch = Array.from({ length: 500 }, (_, index) => ({
      id: `reservation_${index}`,
    }));

    const secondBatch = [{ id: 'reservation_501' }, { id: 'reservation_502' }];

    mocks.findMany.mockResolvedValueOnce(firstBatch).mockResolvedValueOnce(secondBatch);

    mocks.deleteMany.mockResolvedValueOnce({ count: 500 }).mockResolvedValueOnce({ count: 2 });

    const result = await cleanupApiUsageReservations(now);

    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.deleteMany).toHaveBeenCalledTimes(2);

    expect(result).toEqual({
      deleted: 502,
    });
  });

  it('continues processing when a full batch is returned', async () => {
    const fullBatch = Array.from({ length: 500 }, (_, index) => ({
      id: `reservation_${index}`,
    }));

    mocks.findMany.mockResolvedValueOnce(fullBatch).mockResolvedValueOnce([]);

    mocks.deleteMany.mockResolvedValue({
      count: 500,
    });

    const result = await cleanupApiUsageReservations(now);

    expect(mocks.findMany).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      deleted: 500,
    });
  });

  it('stops after deleting a batch smaller than 500', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'reservation_1' }, { id: 'reservation_2' }]);

    mocks.deleteMany.mockResolvedValue({
      count: 2,
    });

    await cleanupApiUsageReservations(now);

    expect(mocks.findMany).toHaveBeenCalledOnce();
    expect(mocks.deleteMany).toHaveBeenCalledOnce();
  });

  it('does not delete usage buckets', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'reservation_1' }]);

    await cleanupApiUsageReservations(now);

    // Only the reservation model is accessed by this cleanup process.
    expect(mocks.deleteMany).toHaveBeenCalledOnce();
  });

  it('uses the default current date when no date is supplied', async () => {
    await cleanupApiUsageReservations();

    const cutoff = mocks.findMany.mock.calls[0][0].where.finalizedAt.lt;

    expect(cutoff).toBeInstanceOf(Date);
  });
});
