import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import { lockOrganizationForEntitlementCheck } from '../locks/entitlement-lock.js';

interface FinalizeApiUsageReservationInput {
  organizationId: string;
  requestId: string;
  now?: Date;
}

export async function finalizeApiUsageReservation({
  organizationId,
  requestId,
  now = new Date(),
}: FinalizeApiUsageReservationInput) {
  return prisma.$transaction(async (tx) => {
    // 1. Lock the organization.
    await lockOrganizationForEntitlementCheck(tx, organizationId);

    // 2. Find the reservation and its bucket.
    const reservation = await tx.apiUsageReservation.findUnique({
      where: { requestId },
      include: {
        bucket: true,
      },
    });

    if (!reservation) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'API usage reservation not found.', 404);
    }

    // 3. Verify organization ownership through the bucket.
    if (reservation.bucket.organizationId !== organizationId) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'API usage reservation does not belong to this organization.', 403);
    }

    // 4. Ensure the reservation is still active.
    if (reservation.status !== 'RESERVED') {
      throw new AppError(ERROR_CODES.CONFLICT, 'API usage reservation has already been finalized.', 409);
    }

    if (reservation.expiresAt <= now) {
      throw new AppError(ERROR_CODES.CONFLICT, 'API usage reservation has expired.', 409);
    }

    // 5. Atomically finalize the reservation.
    const updatedReservation = await tx.apiUsageReservation.updateMany({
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

    if (updatedReservation.count !== 1) {
      throw new AppError(ERROR_CODES.CONFLICT, 'API usage reservation could not be finalized.', 409);
    }

    // 6. Move one request from reserved to committed.
    const updatedBucket = await tx.apiUsageBucket.updateMany({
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

    if (updatedBucket.count !== 1) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'API usage bucket reservation counter is inconsistent.', 500);
    }

    return tx.apiUsageReservation.findUniqueOrThrow({
      where: {
        id: reservation.id,
      },
      include: {
        bucket: true,
      },
    });
  });
}
