import { describe, expect, it } from 'vitest';

import { isWithinLimit } from '../../../src/shared/entitlements/guards/limit-guard.js';

describe('Limit Guard', () => {
  it('allows usage below the limit', () => {
    expect(isWithinLimit(499, 500)).toBe(true);
  });

  it('denies usage at the limit', () => {
    expect(isWithinLimit(500, 500)).toBe(false);
  });

  it('denies usage above the limit', () => {
    expect(isWithinLimit(501, 500)).toBe(false);
  });

  it('allows a request that exactly reaches the limit', () => {
    expect(isWithinLimit(498, 500, 2)).toBe(true);
  });

  it('denies a request that exceeds the limit', () => {
    expect(isWithinLimit(499, 500, 2)).toBe(false);
  });

  it('uses one as the default requested amount', () => {
    expect(isWithinLimit(99, 100)).toBe(true);
  });

  it('supports zero current usage', () => {
    expect(isWithinLimit(0, 500)).toBe(true);
  });
});
