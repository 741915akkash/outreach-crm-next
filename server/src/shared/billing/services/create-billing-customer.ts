import { BillingProvider, Prisma } from '@server/generated/prisma/client.js';

import { getStripeClient } from '../stripe-client.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type CreateBillingCustomerInput = {
  organizationId: string;
  userId: string;
};

export async function createBillingCustomer({ organizationId, userId }: CreateBillingCustomerInput) {
  const organization = await prisma.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      id: true,
      name: true,
      ownerUserId: true,
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can manage billing', 403);
  }

  const existingCustomer = await prisma.billingCustomer.findUnique({
    where: {
      organizationId_provider: {
        organizationId,
        provider: BillingProvider.STRIPE,
      },
    },
  });

  if (existingCustomer) {
    return existingCustomer;
  }

  const stripe = getStripeClient();

  const stripeCustomer = await stripe.customers.create(
    {
      name: organization.name,
      metadata: {
        organizationId: organization.id,
      },
    },
    {
      idempotencyKey: `billing-customer:${organization.id}`,
    },
  );

  try {
    return await prisma.billingCustomer.create({
      data: {
        organizationId: organization.id,
        provider: BillingProvider.STRIPE,
        providerCustomerId: stripeCustomer.id,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const customer = await prisma.billingCustomer.findUnique({
        where: {
          organizationId_provider: {
            organizationId,
            provider: BillingProvider.STRIPE,
          },
        },
      });

      if (customer) {
        return customer;
      }
    }

    throw error;
  }
}
