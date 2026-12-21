import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';

type GetSubscriptionInput = {
  organizationId: string;
  userId: string;
};

export async function getSubscription({ organizationId, userId }: GetSubscriptionInput) {
  const organization = await prisma.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      ownerUserId: true,
      currentBillingSubscription: {
        select: {
          id: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          trialStart: true,
          trialEnd: true,
          cancelAtPeriodEnd: true,
          cancelAt: true,
          canceledAt: true,
          endedAt: true,
          unitAmount: true,
          currency: true,
          interval: true,
          startedAt: true,
          subscriptionPlan: {
            select: {
              code: true,
              name: true,
              description: true,
              features: true,
              limits: true,
            },
          },
          subscriptionPlanPrice: {
            select: {
              interval: true,
              unitAmount: true,
              currency: true,
            },
          },
        },
      },
    },
  });

  if (!organization) {
    throw new AppError('NOT_FOUND', 'Organization not found', 404);
  }

  if (organization.ownerUserId !== userId) {
    throw new AppError('FORBIDDEN', 'Only the organization owner can access subscription details', 403);
  }

  return organization.currentBillingSubscription;
}
