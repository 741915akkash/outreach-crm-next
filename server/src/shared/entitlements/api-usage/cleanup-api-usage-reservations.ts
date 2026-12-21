import { prisma } from '@server/shared/db/client.js';

const RESERVATION_RETENTION_DAYS = 90;
const CLEANUP_BATCH_SIZE = 500;

export interface ApiUsageCleanupResult {
  deleted: number;
}

export async function cleanupApiUsageReservations(now = new Date()): Promise<ApiUsageCleanupResult> {
  const retentionBefore = new Date(now);
  retentionBefore.setUTCDate(retentionBefore.getUTCDate() - RESERVATION_RETENTION_DAYS);

  let deleted = 0;

  while (true) {
    const reservations = await prisma.apiUsageReservation.findMany({
      where: {
        status: {
          in: ['COMMITTED', 'RELEASED'],
        },
        finalizedAt: {
          lt: retentionBefore,
        },
      },
      select: {
        id: true,
      },
      orderBy: {
        finalizedAt: 'asc',
      },
      take: CLEANUP_BATCH_SIZE,
    });

    if (reservations.length === 0) {
      break;
    }

    const result = await prisma.apiUsageReservation.deleteMany({
      where: {
        id: {
          in: reservations.map((reservation) => reservation.id),
        },
        status: {
          in: ['COMMITTED', 'RELEASED'],
        },
        finalizedAt: {
          lt: retentionBefore,
        },
      },
    });

    deleted += result.count;

    if (reservations.length < CLEANUP_BATCH_SIZE) {
      break;
    }
  }

  return { deleted };
}
