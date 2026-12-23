import type { Prisma } from '@server/generated/prisma/client.js';

import { prisma } from '@server/shared/db/client.js';

interface CreateUsageBucketInput {
  organizationId: string;
  periodStart: Date;
  periodEnd: Date;
  tx?: Prisma.TransactionClient;
}

export async function createUsageBucket({ organizationId, periodStart, periodEnd, tx }: CreateUsageBucketInput) {
  const db = tx ?? prisma;

  return db.apiUsageBucket.create({
    data: {
      organizationId,
      periodStart,
      periodEnd,
    },
  });
}
