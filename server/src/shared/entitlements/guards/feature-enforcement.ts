import type { ResolvedEntitlements } from '../contracts/resolved-entitlements.js';
import type { FeaturePath } from './feature-guard.js';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import { hasFeature } from './feature-guard.js';

export function assertFeatureEnabled(entitlements: ResolvedEntitlements, feature: FeaturePath): void {
  if (!hasFeature(entitlements.features, feature)) {
    throw new AppError(
      ERROR_CODES.BUSINESS_RULE_VIOLATION,
      `Your current plan does not include the "${feature}" feature.`,
      403,
    );
  }
}
