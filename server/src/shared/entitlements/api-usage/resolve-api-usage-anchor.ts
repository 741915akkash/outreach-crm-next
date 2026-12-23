import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import type { Prisma } from '@server/generated/prisma/client.js';
import { isSubscriptionEntitlementEligible } from '../resolver/subscription-entitlement-policy.js';

interface ResolveApiUsageAnchorInput {
  organizationId: string;
  now?: Date;
  tx?: Prisma.TransactionClient;
}

export async function resolveApiUsageAnchor({
  organizationId,
  now = new Date(),
  tx,
}: ResolveApiUsageAnchorInput): Promise<Date> {
  const db = tx ?? prisma;
  const organization = await db.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      createdAt: true,
      currentBillingSubscription: {
        select: {
          status: true,
          currentPeriodEnd: true,
          startedAt: true,
        },
      },
    },
  });

  if (!organization) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Organization not found.', 404);
  }

  const subscription = organization.currentBillingSubscription;

  const hasEligibleSubscription =
    subscription !== null &&
    isSubscriptionEntitlementEligible({
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
      now,
    });

  if (hasEligibleSubscription) {
    return subscription.startedAt;
  }

  return organization.createdAt;
}
