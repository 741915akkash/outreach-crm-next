import { prisma } from '@server/shared/db/client.js';
import type { Prisma } from '@server/generated/prisma/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { isCommunityEdition } from '@server/shared/config/deployment-edition.js';

import type { ResolvedEntitlements } from '../contracts/resolved-entitlements.js';
import { planEntitlementsSchema } from '../schemas/plan-entitlements.schema.js';
import { isSubscriptionEntitlementEligible } from './subscription-entitlement-policy.js';

const communityEntitlements = {
  features: {
    crm: {
      leads: true,
      companies: true,
      deals: true,
      pipelines: true,
      tasks: true,
      activities: true,
      dashboard: true,
    },
    api: {
      rest: true,
      webhooks: true,
      mcp: true,
    },
    ai: {
      agents: true,
    },
    automation: {
      workflows: true,
    },
    reporting: {
      advanced: true,
    },
  },
  limits: {
    workspaces: null,
    membersPerWorkspace: null,
    leadsPerWorkspace: null,
    companiesPerWorkspace: null,
    dealsPerWorkspace: null,
    pipelinesPerWorkspace: null,
    apiRequestsPerMonth: null,
  },
} as const;

export async function resolveEntitlements(
  organizationId: string,
  now = new Date(),
  tx?: Prisma.TransactionClient,
): Promise<ResolvedEntitlements> {
  const db = tx ?? prisma;

  const organization = await db.organization.findUnique({
    where: {
      id: organizationId,
    },
    select: {
      id: true,
      currentBillingSubscription: {
        select: {
          id: true,
          status: true,
          currentPeriodEnd: true,
          subscriptionPlan: {
            select: {
              id: true,
              code: true,
              name: true,
              features: true,
              limits: true,
            },
          },
        },
      },
    },
  });

  if (!organization) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Organization not found.', 404);
  }

  if (isCommunityEdition) {
    const parsedEntitlements = planEntitlementsSchema.safeParse(communityEntitlements);

    if (!parsedEntitlements.success) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'Invalid Community entitlement configuration.', 500);
    }

    return {
      organizationId: organization.id,
      subscriptionId: null,
      plan: {
        id: 'community',
        code: 'COMMUNITY',
        name: 'Community',
      },
      features: parsedEntitlements.data.features,
      limits: parsedEntitlements.data.limits,
      resolvedAt: now,
    };
  }

  const subscription = organization.currentBillingSubscription;

  const hasEligibleSubscription =
    subscription !== null &&
    isSubscriptionEntitlementEligible({
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
      now,
    });

  let selectedPlan;
  let subscriptionId: string | null = null;

  if (hasEligibleSubscription) {
    selectedPlan = subscription.subscriptionPlan;

    if (!selectedPlan) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'Current subscription has no associated subscription plan.', 500);
    }

    subscriptionId = subscription.id;
  } else {
    selectedPlan = await db.subscriptionPlan.findUnique({
      where: {
        code: 'FREE',
      },
      select: {
        id: true,
        code: true,
        name: true,
        features: true,
        limits: true,
      },
    });

    if (!selectedPlan) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'FREE subscription plan is not configured.', 500);
    }
  }

  const parsedEntitlements = planEntitlementsSchema.safeParse({
    features: selectedPlan.features,
    limits: selectedPlan.limits,
  });

  if (!parsedEntitlements.success) {
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      `Invalid entitlement configuration for plan "${selectedPlan.code}".`,
      500,
    );
  }

  return {
    organizationId: organization.id,
    subscriptionId,
    plan: {
      id: selectedPlan.id,
      code: selectedPlan.code,
      name: selectedPlan.name,
    },
    features: parsedEntitlements.data.features,
    limits: parsedEntitlements.data.limits,
    resolvedAt: now,
  };
}
