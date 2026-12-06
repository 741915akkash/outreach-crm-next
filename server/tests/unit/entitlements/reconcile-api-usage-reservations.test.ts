import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  reservationFindMany: vi.fn(),
  reservationUpdateMany: vi.fn(),
  bucketUpdateMany: vi.fn(),
  lockOrganization: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    $transaction: mocks.transaction,
    apiUsageReservation: {
      findMany: mocks.reservationFindMany,
    },
  },
}));

vi.mock('@server/shared/entitlements/locks/entitlement-lock.js', () => ({
  lockOrganizationForEntitlementCheck: mocks.lockOrganization,
}));

import { reconcileApiUsageReservations } from '@server/shared/entitlements/api-usage/reconcile-api-usage-reservations.js';

const now = new Date('2026-11-30T10:00:00.000Z');

const tx = {
  apiUsageReservation: {
    updateMany: mocks.reservationUpdateMany,
  },
  apiUsageBucket: {
    updateMany: mocks.bucketUpdateMany,
  },
};

const expiredReservations = [
  {
    id: 'reservation_1',
    bucketId: 'bucket_1',
    bucket: { organizationId: 'org_1' },
  },
  {
    id: 'reservation_2',
    bucketId: 'bucket_2',
    bucket: { organizationId: 'org_2' },
  },
];

describe('Reconcile API Usage Reservations', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();

    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mocks.transaction.mockImplementation(async (callback) => callback(tx));

    mocks.reservationFindMany.mockResolvedValue(expiredReservations);

    mocks.reservationUpdateMany.mockResolvedValue({ count: 1 });

    mocks.bucketUpdateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('releases expired reservations successfully', async () => {
    const result = await reconcileApiUsageReservations(now);

    expect(result).toEqual({
      inspected: 2,
      released: 2,
      skipped: 0,
      errors: 0,
    });

    expect(mocks.reservationUpdateMany).toHaveBeenCalledTimes(2);
    expect(mocks.bucketUpdateMany).toHaveBeenCalledTimes(2);
  });

  it('finds only expired RESERVED reservations', async () => {
    await reconcileApiUsageReservations(now);

    expect(mocks.reservationFindMany).toHaveBeenCalledWith({
      where: {
        status: 'RESERVED',
        expiresAt: {
          lte: now,
        },
      },
      select: {
        id: true,
        bucketId: true,
        bucket: {
          select: {
            organizationId: true,
          },
        },
      },
      orderBy: {
        expiresAt: 'asc',
      },
      take: 50,
    });
  });

  it('uses the default current date when no date is supplied', async () => {
    await reconcileApiUsageReservations();

    const query = mocks.reservationFindMany.mock.calls[0][0];

    expect(query.where.status).toBe('RESERVED');
    expect(query.where.expiresAt.lte).toBeInstanceOf(Date);
  });

  it('returns zero counts when there are no expired reservations', async () => {
    mocks.reservationFindMany.mockResolvedValue([]);

    const result = await reconcileApiUsageReservations(now);

    expect(result).toEqual({
      inspected: 0,
      released: 0,
      skipped: 0,
      errors: 0,
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('locks each reservation organization before updating it', async () => {
    await reconcileApiUsageReservations(now);

    expect(mocks.lockOrganization).toHaveBeenCalledTimes(2);

    expect(mocks.lockOrganization).toHaveBeenNthCalledWith(1, tx, 'org_1');

    expect(mocks.lockOrganization).toHaveBeenNthCalledWith(2, tx, 'org_2');
  });

  it('conditionally releases only reservations that are still expired and RESERVED', async () => {
    await reconcileApiUsageReservations(now);

    expect(mocks.reservationUpdateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: 'reservation_1',
        status: 'RESERVED',
        expiresAt: {
          lte: now,
        },
      },
      data: {
        status: 'RELEASED',
        finalizedAt: now,
      },
    });
  });

  it('decrements the bucket reservedRequests counter', async () => {
    await reconcileApiUsageReservations(now);

    expect(mocks.bucketUpdateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: 'bucket_1',
        reservedRequests: {
          gt: 0,
        },
      },
      data: {
        reservedRequests: {
          decrement: 1,
        },
      },
    });
  });

  it('counts a reservation as skipped when its conditional update affects zero rows', async () => {
    mocks.reservationUpdateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

    const result = await reconcileApiUsageReservations(now);

    expect(result).toEqual({
      inspected: 2,
      released: 1,
      skipped: 1,
      errors: 0,
    });

    expect(mocks.bucketUpdateMany).toHaveBeenCalledOnce();
  });

  it('does not decrement the bucket when the reservation update affects zero rows', async () => {
    mocks.reservationUpdateMany.mockResolvedValue({
      count: 0,
    });

    await reconcileApiUsageReservations(now);

    expect(mocks.bucketUpdateMany).not.toHaveBeenCalled();
  });

  it('counts a bucket counter inconsistency as an error', async () => {
    mocks.bucketUpdateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

    const result = await reconcileApiUsageReservations(now);

    expect(result).toEqual({
      inspected: 2,
      released: 1,
      skipped: 0,
      errors: 1,
    });

    expect(consoleErrorSpy).toHaveBeenCalledOnce();
  });

  it('continues processing other reservations when one reservation fails', async () => {
    mocks.reservationUpdateMany.mockRejectedValueOnce(new Error('Database error')).mockResolvedValueOnce({ count: 1 });

    const result = await reconcileApiUsageReservations(now);

    expect(result).toEqual({
      inspected: 2,
      released: 1,
      skipped: 0,
      errors: 1,
    });

    expect(mocks.reservationUpdateMany).toHaveBeenCalledTimes(2);
    expect(mocks.bucketUpdateMany).toHaveBeenCalledOnce();
    expect(consoleErrorSpy).toHaveBeenCalledOnce();
  });

  it('processes reservations sequentially', async () => {
    const processingOrder: string[] = [];

    mocks.lockOrganization.mockImplementation(async (_tx, organizationId) => {
      processingOrder.push(`lock:${organizationId}`);
    });

    mocks.reservationUpdateMany.mockImplementation(async ({ where }) => {
      processingOrder.push(`update:${where.id}`);
      return { count: 1 };
    });

    await reconcileApiUsageReservations(now);

    expect(processingOrder).toEqual(['lock:org_1', 'update:reservation_1', 'lock:org_2', 'update:reservation_2']);
  });

  it('uses a batch size of 50', async () => {
    await reconcileApiUsageReservations(now);

    expect(mocks.reservationFindMany.mock.calls[0][0].take).toBe(50);
  });
});
