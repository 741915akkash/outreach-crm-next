import type { Prisma } from '@server/generated/prisma/client.js';

import { prisma } from '@server/shared/db/client.js';

interface GetUsageBucketInput {
  organizationId: string;
  periodStart: Date;
  tx?: Prisma.TransactionClient;
}

export async function getUsageBucket({ organizationId, periodStart, tx }: GetUsageBucketInput) {
  const db = tx ?? prisma;

  return db.apiUsageBucket.findUnique({
    where: {
      organizationId_periodStart: {
        organizationId,
        periodStart,
      },
    },
  });
}
