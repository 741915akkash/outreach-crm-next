import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import { lockOrganizationForEntitlementCheck } from '../locks/entitlement-lock.js';

interface ReleaseApiUsageReservationInput {
  organizationId: string;
  requestId: string;
  now?: Date;
}

export async function releaseApiUsageReservation({
  organizationId,
  requestId,
  now = new Date(),
}: ReleaseApiUsageReservationInput) {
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

    // 3. Verify organization ownership.
    if (reservation.bucket.organizationId !== organizationId) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'API usage reservation does not belong to this organization.', 403);
    }

    // 4. Verify reservation state.
    if (reservation.status !== 'RESERVED') {
      throw new AppError(ERROR_CODES.CONFLICT, 'API usage reservation has already been finalized.', 409);
    }

    // 5. Release the reservation.
    const updatedReservation = await tx.apiUsageReservation.updateMany({
      where: {
        id: reservation.id,
        status: 'RESERVED',
      },
      data: {
        status: 'RELEASED',
        finalizedAt: now,
      },
    });

    if (updatedReservation.count !== 1) {
      throw new AppError(ERROR_CODES.CONFLICT, 'API usage reservation could not be released.', 409);
    }

    // 6. Decrement the reserved counter.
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
