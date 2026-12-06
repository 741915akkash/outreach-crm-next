import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import { resolveEntitlements } from '../resolver/entitlement-resolver.js';
import { lockOrganizationForEntitlementCheck } from '../locks/entitlement-lock.js';
import { isWithinLimit } from '../guards/limit-guard.js';

import { getUsagePeriod } from '../usage/usage-period.js';

import { resolveApiUsageAnchor } from './resolve-api-usage-anchor.js';
import { getUsageBucket } from './get-usage-bucket.js';
import { createUsageBucket } from './create-usage-bucket.js';

const RESERVATION_TTL_MS = 5 * 60 * 1000;

interface ReserveApiUsageInput {
  organizationId: string;
  requestId: string;
  now?: Date;
}

export async function reserveApiUsage({ organizationId, requestId, now = new Date() }: ReserveApiUsageInput) {
  return prisma.$transaction(async (tx) => {
    // 1. Serialize reservation operations for this organization.
    await lockOrganizationForEntitlementCheck(tx, organizationId);

    // 2. Handle duplicate request IDs.
    const existingReservation = await tx.apiUsageReservation.findUnique({
      where: {
        requestId,
      },
      include: {
        bucket: true,
      },
    });

    if (existingReservation) {
      // Verify that the reservation belongs to this organization.
      if (existingReservation.bucket.organizationId !== organizationId) {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'API usage reservation does not belong to this organization.', 403);
      }

      if (existingReservation.status === 'RESERVED' && existingReservation.expiresAt > now) {
        return {
          reservation: existingReservation,
          isReplay: true,
        };
      }

      throw new AppError(
        ERROR_CODES.CONFLICT,
        'This request ID already has an expired or finalized API usage reservation.',
        409,
      );
    }

    // 3. Resolve the organization's current API usage limit.
    const entitlements = await resolveEntitlements(organizationId, now, tx);

    const apiRequestLimit = entitlements.limits.apiRequestsPerMonth;

    // 4. Resolve the current usage period.
    const anchorDate = await resolveApiUsageAnchor({
      organizationId,
      now,
      tx,
    });

    const { periodStart, periodEnd } = getUsagePeriod({
      anchorDate,
      now,
    });

    // 5. Retrieve or create the current usage bucket.
    let bucket = await getUsageBucket({
      organizationId,
      periodStart,
      tx,
    });

    if (!bucket) {
      bucket = await createUsageBucket({
        organizationId,
        periodStart,
        periodEnd,
        tx,
      });
    }

    // 6. Check the organization's remaining API quota.
    const currentUsage = bucket.committedRequests + bucket.reservedRequests;

    if (!isWithinLimit(currentUsage, apiRequestLimit)) {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        `Monthly API request limit reached. Current usage: ${currentUsage}, limit: ${apiRequestLimit}.`,
        429,
      );
    }

    // 7. Create the reservation.
    const reservation = await tx.apiUsageReservation.create({
      data: {
        bucketId: bucket.id,
        requestId,
        expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS),
      },
      include: {
        bucket: true,
      },
    });

    // 8. Increment the reserved request counter.
    await tx.apiUsageBucket.update({
      where: {
        id: bucket.id,
      },
      data: {
        reservedRequests: {
          increment: 1,
        },
      },
    });

    const updatedReservation = await tx.apiUsageReservation.findUniqueOrThrow({
      where: {
        id: reservation.id,
      },
      include: {
        bucket: true,
      },
    });

    return {
      reservation: updatedReservation,
      isReplay: false,
    };
  });
}
