import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),

  reservationFindUnique: vi.fn(),
  reservationUpdateMany: vi.fn(),
  reservationFindUniqueOrThrow: vi.fn(),

  bucketUpdateMany: vi.fn(),

  lockOrganization: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

vi.mock('@server/shared/entitlements/locks/entitlement-lock.js', () => ({
  lockOrganizationForEntitlementCheck: mocks.lockOrganization,
}));

import { releaseApiUsageReservation } from '@server/shared/entitlements/api-usage/release-api-usage-reservation.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

const now = new Date('2026-11-30T10:00:00.000Z');

const organizationId = 'org_123';
const requestId = 'request_123';

const bucket = {
  id: 'bucket_123',
  organizationId,
  committedRequests: 100,
  reservedRequests: 5,
};

const reservation = {
  id: 'reservation_123',
  bucketId: bucket.id,
  requestId,
  status: 'RESERVED',
  expiresAt: new Date(now.getTime() + 60_000),
  bucket,
};

const releasedReservation = {
  ...reservation,
  status: 'RELEASED',
  finalizedAt: now,
  bucket: {
    ...bucket,
    reservedRequests: 4,
  },
};

const tx = {
  apiUsageReservation: {
    findUnique: mocks.reservationFindUnique,
    updateMany: mocks.reservationUpdateMany,
    findUniqueOrThrow: mocks.reservationFindUniqueOrThrow,
  },
  apiUsageBucket: {
    updateMany: mocks.bucketUpdateMany,
  },
};

describe('Release API Usage Reservation', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) => callback(tx));

    mocks.reservationFindUnique.mockResolvedValue(reservation);

    mocks.reservationUpdateMany.mockResolvedValue({
      count: 1,
    });

    mocks.bucketUpdateMany.mockResolvedValue({
      count: 1,
    });

    mocks.reservationFindUniqueOrThrow.mockResolvedValue(releasedReservation);
  });

  it('releases an active reservation successfully', async () => {
    const result = await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(result).toEqual(releasedReservation);

    expect(mocks.reservationUpdateMany).toHaveBeenCalledOnce();
    expect(mocks.bucketUpdateMany).toHaveBeenCalledOnce();
  });

  it('locks the organization before releasing the reservation', async () => {
    await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.lockOrganization).toHaveBeenCalledOnce();

    expect(mocks.lockOrganization).toHaveBeenCalledWith(tx, organizationId);
  });

  it('finds the reservation using requestId and includes its bucket', async () => {
    await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.reservationFindUnique).toHaveBeenCalledWith({
      where: {
        requestId,
      },
      include: {
        bucket: true,
      },
    });
  });

  it('throws NOT_FOUND when the reservation does not exist', async () => {
    mocks.reservationFindUnique.mockResolvedValue(null);

    await expect(
      releaseApiUsageReservation({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.NOT_FOUND,
      status: 404,
    });

    expect(mocks.reservationUpdateMany).not.toHaveBeenCalled();
    expect(mocks.bucketUpdateMany).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when the reservation belongs to another organization', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      bucket: {
        ...bucket,
        organizationId: 'org_other',
      },
    });

    await expect(
      releaseApiUsageReservation({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.FORBIDDEN,
      status: 403,
    });

    expect(mocks.reservationUpdateMany).not.toHaveBeenCalled();
    expect(mocks.bucketUpdateMany).not.toHaveBeenCalled();
  });

  it('throws CONFLICT when the reservation is already finalized', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      status: 'RELEASED',
    });

    await expect(
      releaseApiUsageReservation({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.CONFLICT,
      status: 409,
    });

    expect(mocks.reservationUpdateMany).not.toHaveBeenCalled();
  });

  it('conditionally changes RESERVED to RELEASED', async () => {
    await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.reservationUpdateMany).toHaveBeenCalledWith({
      where: {
        id: reservation.id,
        status: 'RESERVED',
      },
      data: {
        status: 'RELEASED',
        finalizedAt: now,
      },
    });
  });

  it('throws CONFLICT when the conditional reservation update affects zero rows', async () => {
    mocks.reservationUpdateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      releaseApiUsageReservation({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.CONFLICT,
      status: 409,
    });

    expect(mocks.bucketUpdateMany).not.toHaveBeenCalled();
  });

  it('decrements reservedRequests by one', async () => {
    await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.bucketUpdateMany).toHaveBeenCalledWith({
      where: {
        id: reservation.bucketId,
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

  it('does not increment committedRequests', async () => {
    await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    const bucketUpdate = mocks.bucketUpdateMany.mock.calls[0][0];

    expect(bucketUpdate.data).not.toHaveProperty('committedRequests');
  });

  it('throws INTERNAL_ERROR when the bucket counter is inconsistent', async () => {
    mocks.bucketUpdateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      releaseApiUsageReservation({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      status: 500,
    });
  });

  it('returns the refreshed reservation with its bucket', async () => {
    const result = await releaseApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.reservationFindUniqueOrThrow).toHaveBeenCalledWith({
      where: {
        id: reservation.id,
      },
      include: {
        bucket: true,
      },
    });

    expect(result.status).toBe('RELEASED');
    expect(result.bucket.reservedRequests).toBe(4);
    expect(result.bucket.committedRequests).toBe(100);
  });
});
