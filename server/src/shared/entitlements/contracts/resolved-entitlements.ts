import type { EntitlementFeatures, EntitlementLimits } from '../schemas/plan-entitlements.schema.js';

export interface ResolvedEntitlements {
  organizationId: string;

  subscriptionId: string | null;

  plan: {
    id: string;
    code: string;
    name: string;
  };

  features: EntitlementFeatures;
  limits: EntitlementLimits;

  resolvedAt: Date;
}
