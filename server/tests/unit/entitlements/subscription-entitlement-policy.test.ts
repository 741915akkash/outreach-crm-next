import { describe, expect, it } from 'vitest';

import { isSubscriptionEntitlementEligible } from '../../../src/shared/entitlements/resolver/subscription-entitlement-policy.js';

describe('Subscription Entitlement Policy', () => {
  const now = new Date('2026-11-30T10:00:00.000Z');
  const currentPeriodEnd = new Date('2026-12-01T10:00:00.000Z');

  it.each(['ACTIVE', 'TRIALING'] as const)('grants entitlements for %s subscriptions', (status) => {
    expect(
      isSubscriptionEntitlementEligible({
        status,
        currentPeriodEnd,
        now,
      }),
    ).toBe(true);
  });

  it('grants entitlements for PAST_DUE before currentPeriodEnd', () => {
    expect(
      isSubscriptionEntitlementEligible({
        status: 'PAST_DUE',
        currentPeriodEnd,
        now,
      }),
    ).toBe(true);
  });

  it('denies entitlements for PAST_DUE exactly at currentPeriodEnd', () => {
    expect(
      isSubscriptionEntitlementEligible({
        status: 'PAST_DUE',
        currentPeriodEnd: now,
        now,
      }),
    ).toBe(false);
  });

  it('denies entitlements for PAST_DUE after currentPeriodEnd', () => {
    expect(
      isSubscriptionEntitlementEligible({
        status: 'PAST_DUE',
        currentPeriodEnd: new Date('2026-11-29T10:00:00.000Z'),
        now,
      }),
    ).toBe(false);
  });

  it('denies entitlements for PAST_DUE without currentPeriodEnd', () => {
    expect(
      isSubscriptionEntitlementEligible({
        status: 'PAST_DUE',
        currentPeriodEnd: null,
        now,
      }),
    ).toBe(false);
  });

  it.each(['INCOMPLETE', 'INCOMPLETE_EXPIRED', 'CANCELED', 'UNPAID', 'PAUSED'] as const)(
    'denies entitlements for %s subscriptions',
    (status) => {
      expect(
        isSubscriptionEntitlementEligible({
          status,
          currentPeriodEnd,
          now,
        }),
      ).toBe(false);
    },
  );
});
