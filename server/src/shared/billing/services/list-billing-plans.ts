import { prisma } from '@server/shared/db/client.js';

export async function listBillingPlans() {
  const plans = await prisma.subscriptionPlan.findMany({
    where: {
      isActive: true,
    },
    orderBy: [
      {
        sortOrder: 'asc',
      },
      {
        id: 'asc',
      },
    ],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      features: true,
      limits: true,
      prices: {
        where: {
          isActive: true,
        },
        orderBy: [
          {
            interval: 'asc',
          },
          {
            unitAmount: 'asc',
          },
        ],
        select: {
          id: true,
          interval: true,
          unitAmount: true,
          currency: true,
        },
      },
    },
  });

  return {
    data: plans,
  };
}
