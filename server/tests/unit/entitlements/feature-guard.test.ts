import { describe, expect, it } from 'vitest';

import { hasFeature } from '../../../src/shared/entitlements/guards/feature-guard.js';
import type { EntitlementFeatures } from '../../../src/shared/entitlements/contracts/entitlement-features.js';

const features: EntitlementFeatures = {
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
    mcp: false,
  },
  ai: {
    agents: false,
  },
  automation: {
    workflows: false,
  },
  reporting: {
    advanced: true,
  },
};

describe('Feature Guard', () => {
  it('returns true when a feature is enabled', () => {
    expect(hasFeature(features, 'api.webhooks')).toBe(true);
  });

  it('returns false when a feature is disabled', () => {
    expect(hasFeature(features, 'ai.agents')).toBe(false);
  });

  it('supports features from different categories', () => {
    expect(hasFeature(features, 'crm.leads')).toBe(true);
    expect(hasFeature(features, 'api.mcp')).toBe(false);
    expect(hasFeature(features, 'automation.workflows')).toBe(false);
    expect(hasFeature(features, 'reporting.advanced')).toBe(true);
  });
});
