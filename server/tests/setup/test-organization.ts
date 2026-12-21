import { randomUUID } from 'node:crypto';

import { prisma } from '@server/shared/db/client.js';

let organizationPromise: Promise<string> | undefined;

/**
 * Returns the shared test Organization.
 * Creates its owner and OWNER membership if it doesn't exist.
 */
export function getTestOrganizationId(): Promise<string> {
  if (!organizationPromise) {
    organizationPromise = createTestOrganization().catch((error) => {
      organizationPromise = undefined;
      throw error;
    });
  }

  return organizationPromise;
}

async function createTestOrganization(): Promise<string> {
  const existing = await prisma.organization.findUnique({
    where: { singletonKey: 1 },
    select: { id: true },
  });

  if (existing) {
    return existing.id;
  }

  return prisma.$transaction(async (tx) => {
    const owner = await tx.user.create({
      data: {
        id: randomUUID(),
        name: 'Vitest Organization Owner',
        email: `vitest-owner-${randomUUID()}@example.test`,
      },
    });

    const organization = await tx.organization.create({
      data: {
        name: 'Vitest Organization',
        ownerUserId: owner.id,
      },
    });

    await tx.organizationMembership.create({
      data: {
        organizationId: organization.id,
        userId: owner.id,
        role: 'OWNER',
      },
    });

    return organization.id;
  });
}
