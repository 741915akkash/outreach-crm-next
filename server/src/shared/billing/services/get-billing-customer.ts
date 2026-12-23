import { BillingProvider } from '@server/generated/prisma/client.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type GetBillingCustomerInput = {
  organizationId: string;
  userId: string;
};

export async function getBillingCustomer({ organizationId, userId }: GetBillingCustomerInput) {
  const organization = await prisma.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      ownerUserId: true,
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can access billing', 403);
  }

  return prisma.billingCustomer.findUnique({
    where: {
      organizationId_provider: {
        organizationId,
        provider: BillingProvider.STRIPE,
      },
    },
  });
}
