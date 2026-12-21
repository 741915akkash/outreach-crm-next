import { prisma } from '@server/shared/db/client.js';

import { lockOrganizationForEntitlementCheck } from '../locks/entitlement-lock.js';

const RECONCILIATION_BATCH_SIZE = 50;

interface ExpiredReservation {
  id: string;
  bucketId: string;
  bucket: {
    organizationId: string;
  };
}

export interface ApiUsageReconciliationResult {
  inspected: number;
  released: number;
  skipped: number;
  errors: number;
}

async function releaseExpiredReservation(reservation: ExpiredReservation, now: Date): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // 1. Lock the organization.
    await lockOrganizationForEntitlementCheck(tx, reservation.bucket.organizationId);

    // 2. Conditionally release the reservation.
    const updatedReservation = await tx.apiUsageReservation.updateMany({
      where: {
        id: reservation.id,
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

    if (updatedReservation.count !== 1) {
      return false;
    }

    // 3. Decrement the reserved counter.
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
      throw new Error(`API usage bucket ${reservation.bucketId} has an inconsistent reserved request counter.`);
    }

    return true;
  });
}

export async function reconcileApiUsageReservations(now = new Date()): Promise<ApiUsageReconciliationResult> {
  const result: ApiUsageReconciliationResult = {
    inspected: 0,
    released: 0,
    skipped: 0,
    errors: 0,
  };

  const expiredReservations = await prisma.apiUsageReservation.findMany({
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
    take: RECONCILIATION_BATCH_SIZE,
  });

  for (const reservation of expiredReservations) {
    result.inspected++;

    try {
      const released = await releaseExpiredReservation(reservation, now);

      if (released) {
        result.released++;
      } else {
        result.skipped++;
      }
    } catch (error) {
      result.errors++;

      console.error(`[API Usage Reconciliation] Failed to release reservation ${reservation.id}:`, error);
    }
  }

  return result;
}
