import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),

  reservationFindUnique: vi.fn(),
  reservationCreate: vi.fn(),
  reservationFindUniqueOrThrow: vi.fn(),

  bucketUpdate: vi.fn(),

  lockOrganization: vi.fn(),
  resolveEntitlements: vi.fn(),
  resolveApiUsageAnchor: vi.fn(),
  getUsagePeriod: vi.fn(),
  getUsageBucket: vi.fn(),
  createUsageBucket: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

vi.mock('@server/shared/entitlements/locks/entitlement-lock.js', () => ({
  lockOrganizationForEntitlementCheck: mocks.lockOrganization,
}));

vi.mock('@server/shared/entitlements/resolver/entitlement-resolver.js', () => ({
  resolveEntitlements: mocks.resolveEntitlements,
}));

vi.mock('@server/shared/entitlements/api-usage/resolve-api-usage-anchor.js', () => ({
  resolveApiUsageAnchor: mocks.resolveApiUsageAnchor,
}));

vi.mock('@server/shared/entitlements/api-usage/get-usage-bucket.js', () => ({
  getUsageBucket: mocks.getUsageBucket,
}));

vi.mock('@server/shared/entitlements/api-usage/create-usage-bucket.js', () => ({
  createUsageBucket: mocks.createUsageBucket,
}));

vi.mock('@server/shared/entitlements/usage/usage-period.js', () => ({
  getUsagePeriod: mocks.getUsagePeriod,
}));

import { reserveApiUsage } from '@server/shared/entitlements/api-usage/reserve-api-usage.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

const now = new Date('2026-11-30T10:00:00.000Z');
const periodStart = new Date('2026-11-01T00:00:00.000Z');
const periodEnd = new Date('2026-12-01T00:00:00.000Z');
const anchorDate = new Date('2026-06-15T12:00:00.000Z');

const organizationId = 'org_123';
const requestId = 'request_123';

const bucket = {
  id: 'bucket_123',
  organizationId,
  periodStart,
  periodEnd,
  committedRequests: 100,
  reservedRequests: 5,
};

const updatedBucket = {
  ...bucket,
  reservedRequests: 6,
};

const reservation = {
  id: 'reservation_123',
  bucketId: bucket.id,
  requestId,
  status: 'RESERVED',
  expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
  bucket,
};

const updatedReservation = {
  ...reservation,
  bucket: updatedBucket,
};

const tx = {
  apiUsageReservation: {
    findUnique: mocks.reservationFindUnique,
    create: mocks.reservationCreate,
    findUniqueOrThrow: mocks.reservationFindUniqueOrThrow,
  },
  apiUsageBucket: {
    update: mocks.bucketUpdate,
  },
};

describe('Reserve API Usage', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) => callback(tx));

    mocks.reservationFindUnique.mockResolvedValue(null);

    mocks.resolveEntitlements.mockResolvedValue({
      organizationId,
      subscriptionId: null,
      plan: {
        id: 'plan_free',
        code: 'FREE',
        name: 'Free',
      },
      features: {},
      limits: {
        apiRequestsPerMonth: 1000,
      },
      resolvedAt: now,
    });

    mocks.resolveApiUsageAnchor.mockResolvedValue(anchorDate);

    mocks.getUsagePeriod.mockReturnValue({
      periodStart,
      periodEnd,
    });

    mocks.getUsageBucket.mockResolvedValue(bucket);

    mocks.reservationCreate.mockResolvedValue(reservation);

    mocks.bucketUpdate.mockResolvedValue({
      ...updatedBucket,
    });

    mocks.reservationFindUniqueOrThrow.mockResolvedValue(updatedReservation);
  });

  it('creates a reservation when quota is available', async () => {
    const result = await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(result).toEqual({
      reservation: updatedReservation,
      isReplay: false,
    });

    expect(mocks.reservationCreate).toHaveBeenCalledOnce();

    expect(mocks.bucketUpdate).toHaveBeenCalledWith({
      where: {
        id: bucket.id,
      },
      data: {
        reservedRequests: {
          increment: 1,
        },
      },
    });
  });

  it('locks the organization before performing reservation operations', async () => {
    await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.lockOrganization).toHaveBeenCalledOnce();

    expect(mocks.lockOrganization).toHaveBeenCalledWith(tx, organizationId);
  });

  it('checks for an existing reservation using requestId', async () => {
    await reserveApiUsage({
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

  it('returns an existing active reservation as a replay', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      expiresAt: new Date(now.getTime() + 60_000),
    });

    const result = await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(result).toEqual({
      reservation: {
        ...reservation,
        expiresAt: new Date(now.getTime() + 60_000),
      },
      isReplay: true,
    });

    expect(mocks.resolveEntitlements).not.toHaveBeenCalled();
    expect(mocks.reservationCreate).not.toHaveBeenCalled();
    expect(mocks.bucketUpdate).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when an existing reservation belongs to another organization', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      bucket: {
        ...bucket,
        organizationId: 'org_other',
      },
    });

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.FORBIDDEN,
      status: 403,
    });

    expect(mocks.reservationCreate).not.toHaveBeenCalled();
  });

  it('throws CONFLICT when an existing reservation has expired', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      expiresAt: now,
    });

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.CONFLICT,
      status: 409,
    });

    expect(mocks.reservationCreate).not.toHaveBeenCalled();
  });

  it('throws CONFLICT when an existing reservation is already finalized', async () => {
    mocks.reservationFindUnique.mockResolvedValue({
      ...reservation,
      status: 'COMMITTED',
    });

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.CONFLICT,
      status: 409,
    });

    expect(mocks.reservationCreate).not.toHaveBeenCalled();
  });

  it('resolves entitlements using the current transaction', async () => {
    await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.resolveEntitlements).toHaveBeenCalledWith(organizationId, now, tx);
  });

  it('uses an existing usage bucket', async () => {
    await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.getUsageBucket).toHaveBeenCalledWith({
      organizationId,
      periodStart,
      tx,
    });

    expect(mocks.createUsageBucket).not.toHaveBeenCalled();
  });

  it('creates a usage bucket when one does not exist', async () => {
    mocks.getUsageBucket.mockResolvedValue(null);

    mocks.createUsageBucket.mockResolvedValue(bucket);

    await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.createUsageBucket).toHaveBeenCalledWith({
      organizationId,
      periodStart,
      periodEnd,
      tx,
    });

    expect(mocks.reservationCreate).toHaveBeenCalledOnce();
  });

  it('throws RATE_LIMITED when committed and reserved usage reaches the limit', async () => {
    mocks.getUsageBucket.mockResolvedValue({
      ...bucket,
      committedRequests: 900,
      reservedRequests: 100,
    });

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toMatchObject({
      code: ERROR_CODES.RATE_LIMITED,
      status: 429,
    });

    expect(mocks.reservationCreate).not.toHaveBeenCalled();
    expect(mocks.bucketUpdate).not.toHaveBeenCalled();
  });

  it('creates a reservation with a five-minute expiry', async () => {
    await reserveApiUsage({
      organizationId,
      requestId,
      now,
    });

    expect(mocks.reservationCreate).toHaveBeenCalledWith({
      data: {
        bucketId: bucket.id,
        requestId,
        expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
      },
      include: {
        bucket: true,
      },
    });
  });

  it('returns the refreshed reservation with the updated bucket', async () => {
    const result = await reserveApiUsage({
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

    expect(result.reservation.bucket.reservedRequests).toBe(6);
  });

  it('does not create a reservation when entitlement resolution fails', async () => {
    mocks.resolveEntitlements.mockRejectedValue(new Error('Entitlement resolution failed'));

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toThrow('Entitlement resolution failed');

    expect(mocks.reservationCreate).not.toHaveBeenCalled();
  });

  it('propagates reservation creation errors', async () => {
    mocks.reservationCreate.mockRejectedValue(new Error('Reservation creation failed'));

    await expect(
      reserveApiUsage({
        organizationId,
        requestId,
        now,
      }),
    ).rejects.toThrow('Reservation creation failed');
  });
});
