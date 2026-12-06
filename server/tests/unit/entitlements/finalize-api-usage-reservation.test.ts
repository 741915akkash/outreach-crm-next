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

import { finalizeApiUsageReservation } from '@server/shared/entitlements/api-usage/finalize-api-usage-reservation.js';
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

const updatedReservation = {
  ...reservation,
  status: 'COMMITTED',
  finalizedAt: now,
  bucket: {
    ...bucket,
    committedRequests: 101,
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

describe('Finalize API Usage Reservation', () => {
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

    mocks.reservationFindUniqueOrThrow.mockResolvedValue(updatedReservation);
  });

  it('commits an active reservation successfully', async () => {
    const result = await finalizeApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(result).toEqual(updatedReservation);

    expect(mocks.reservationUpdateMany).toHaveBeenCalledOnce();
    expect(mocks.bucketUpdateMany).toHaveBeenCalledOnce();
  });

  it('locks the organization before finalizing the reservation', async () => {
    await finalizeApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.lockOrganization).toHaveBeenCalledOnce();

    expect(mocks.lockOrganization).toHaveBeenCalledWith(tx, organizationId);
  });

  it('finds the reservation using requestId and includes its bucket', async () => {
    await finalizeApiUsageReservation({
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
      finalizeApiUsageReservation({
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
      finalizeApiUsageReservation({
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
      status: 'COMMITTED',
    });

    await expect(
      finalizeApiUsageReservation({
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

  it('throws CONFLICT when the reservation has expired', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      expiresAt: now,
    });

    await expect(
      finalizeApiUsageReservation({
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

  it('conditionally changes RESERVED to COMMITTED', async () => {
    await finalizeApiUsageReservation({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.reservationUpdateMany).toHaveBeenCalledWith({
      where: {
        id: reservation.id,
        status: 'RESERVED',
        expiresAt: {
          gt: now,
        },
      },
      data: {
        status: 'COMMITTED',
        finalizedAt: now,
      },
    });
  });

  it('throws CONFLICT when the conditional reservation update affects zero rows', async () => {
    mocks.reservationUpdateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      finalizeApiUsageReservation({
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

  it('decrements reservedRequests and increments committedRequests', async () => {
    await finalizeApiUsageReservation({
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
        committedRequests: {
          increment: 1,
        },
      },
    });
  });

  it('throws INTERNAL_ERROR when the bucket counter is inconsistent', async () => {
    mocks.bucketUpdateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      finalizeApiUsageReservation({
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
    const result = await finalizeApiUsageReservation({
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

    expect(result.status).toBe('COMMITTED');
    expect(result.bucket.committedRequests).toBe(101);
    expect(result.bucket.reservedRequests).toBe(4);
  });
});
