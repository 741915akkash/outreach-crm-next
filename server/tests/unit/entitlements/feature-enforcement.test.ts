import { describe, expect, it } from 'vitest';

import { assertFeatureEnabled } from '../../../src/shared/entitlements/guards/feature-enforcement.js';
import type { ResolvedEntitlements } from '../../../src/shared/entitlements/contracts/resolved-entitlements.js';
import { ERROR_CODES } from '../../../src/shared/errors/error-codes.js';

const entitlements: ResolvedEntitlements = {
  organizationId: 'org_123',
  subscriptionId: null,
  plan: {
    id: 'plan_free',
    code: 'FREE',
    name: 'Free',
  },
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
  resolvedAt: new Date('2026-11-30T10:00:00.000Z'),
};

describe('Feature Enforcement', () => {
  it('allows access when the feature is enabled', () => {
    expect(() => assertFeatureEnabled(entitlements, 'crm.deals')).not.toThrow();
  });

  it('throws BUSINESS_RULE_VIOLATION when the feature is disabled', () => {
    expect(() => assertFeatureEnabled(entitlements, 'api.webhooks')).toThrow(
      expect.objectContaining({
        code: ERROR_CODES.BUSINESS_RULE_VIOLATION,
        status: 403,
      }),
    );
  });

  it('includes the disabled feature in the error message', () => {
    expect(() => assertFeatureEnabled(entitlements, 'ai.agents')).toThrow(
      'Your current plan does not include the "ai.agents" feature.',
    );
  });
});
