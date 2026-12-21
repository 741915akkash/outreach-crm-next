import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  organizationFindUnique: vi.fn(),
  subscriptionPlanFindUnique: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: mocks.organizationFindUnique,
    },
    subscriptionPlan: {
      findUnique: mocks.subscriptionPlanFindUnique,
    },
  },
}));

import { resolveEntitlements } from '../../../src/shared/entitlements/resolver/entitlement-resolver.js';

import { AppError } from '../../../src/shared/errors/app-error.js';
import { ERROR_CODES } from '../../../src/shared/errors/error-codes.js';

const now = new Date('2026-11-30T10:00:00.000Z');
const currentPeriodEnd = new Date('2026-12-01T10:00:00.000Z');

const freePlan = {
  id: 'plan_free',
  code: 'FREE',
  name: 'Free',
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
      webhooks: false,
      mcp: false,
    },
    ai: {
      agents: false,
    },
    automation: {
      workflows: false,
    },
    reporting: {
      advanced: false,
    },
  },
  limits: {
    workspaces: 1,
    membersPerWorkspace: 2,
    leadsPerWorkspace: 500,
    companiesPerWorkspace: 100,
    dealsPerWorkspace: 100,
    pipelinesPerWorkspace: 1,
    apiRequestsPerMonth: 1000,
  },
};

const proPlan = {
  ...freePlan,
  id: 'plan_pro',
  code: 'PRO',
  name: 'Pro',
  features: {
    ...freePlan.features,
    api: {
      rest: true,
      webhooks: true,
      mcp: false,
    },
    reporting: {
      advanced: true,
    },
  },
  limits: {
    ...freePlan.limits,
    workspaces: 3,
    membersPerWorkspace: 5,
    leadsPerWorkspace: 5000,
  },
};

function createOrganization(subscription: unknown = null) {
  return {
    id: 'org_123',
    currentBillingSubscription: subscription,
  };
}

function createSubscription(
  status: 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED',
  plan: typeof proPlan | null = proPlan,
  periodEnd: Date | null = currentPeriodEnd,
) {
  return {
    id: 'sub_123',
    status,
    currentPeriodEnd: periodEnd,
    subscriptionPlan: plan,
  };
}

describe('Entitlement Resolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws NOT_FOUND when the organization does not exist', async () => {
    mocks.organizationFindUnique.mockResolvedValue(null);

    await expect(resolveEntitlements('org_missing', now)).rejects.toMatchObject({
      code: ERROR_CODES.NOT_FOUND,
      status: 404,
    });

    expect(mocks.subscriptionPlanFindUnique).not.toHaveBeenCalled();
  });

  it('resolves FREE when the organization has no current subscription', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization());

    mocks.subscriptionPlanFindUnique.mockResolvedValue(freePlan);

    const result = await resolveEntitlements('org_123', now);

    expect(result.organizationId).toBe('org_123');
    expect(result.subscriptionId).toBeNull();
    expect(result.plan.code).toBe('FREE');
    expect(result.limits.workspaces).toBe(1);
    expect(result.resolvedAt).toBe(now);
  });

  it.each(['ACTIVE', 'TRIALING'] as const)('resolves the subscribed plan for %s subscriptions', async (status) => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription(status)));

    const result = await resolveEntitlements('org_123', now);

    expect(result.subscriptionId).toBe('sub_123');
    expect(result.plan.code).toBe('PRO');
    expect(result.features.api.webhooks).toBe(true);
    expect(result.limits.workspaces).toBe(3);
    expect(mocks.subscriptionPlanFindUnique).not.toHaveBeenCalled();
  });

  it('resolves the subscribed plan for PAST_DUE before period end', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('PAST_DUE')));

    const result = await resolveEntitlements('org_123', now);

    expect(result.subscriptionId).toBe('sub_123');
    expect(result.plan.code).toBe('PRO');
  });

  it.each([
    ['at period end', now],
    ['after period end', new Date('2026-12-02T10:00:00.000Z')],
  ] as const)('resolves FREE for PAST_DUE subscriptions %s', async (_description, currentTime) => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('PAST_DUE', proPlan, now)));

    mocks.subscriptionPlanFindUnique.mockResolvedValue(freePlan);

    const result = await resolveEntitlements('org_123', currentTime);

    expect(result.subscriptionId).toBeNull();
    expect(result.plan.code).toBe('FREE');
  });

  it('resolves FREE for an ineligible subscription', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('CANCELED')));

    mocks.subscriptionPlanFindUnique.mockResolvedValue(freePlan);

    const result = await resolveEntitlements('org_123', now);

    expect(result.subscriptionId).toBeNull();
    expect(result.plan.code).toBe('FREE');
  });

  it('throws INTERNAL_ERROR when the FREE plan is missing', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization());

    mocks.subscriptionPlanFindUnique.mockResolvedValue(null);

    await expect(resolveEntitlements('org_123', now)).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      status: 500,
    });
  });

  it('throws INTERNAL_ERROR when plan entitlement JSON is invalid', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization());

    mocks.subscriptionPlanFindUnique.mockResolvedValue({
      ...freePlan,
      features: {
        crm: {
          leads: 'true',
        },
      },
    });

    await expect(resolveEntitlements('org_123', now)).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      status: 500,
    });
  });

  it('throws INTERNAL_ERROR when an eligible subscription has no plan', async () => {
    mocks.organizationFindUnique.mockResolvedValue(createOrganization(createSubscription('ACTIVE', null)));

    await expect(resolveEntitlements('org_123', now)).rejects.toThrow();
  });
});
