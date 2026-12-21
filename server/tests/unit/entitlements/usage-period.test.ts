import { describe, expect, it } from 'vitest';

import { getUsagePeriod } from '@server/shared/entitlements/usage/usage-period.js';

describe('getUsagePeriod', () => {
  it('calculates the current monthly usage period', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2026-01-15T10:00:00.000Z'),
      now: new Date('2026-02-20T10:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2026-02-15T10:00:00.000Z');

    expect(result.periodEnd.toISOString()).toBe('2026-03-15T10:00:00.000Z');
  });

  it('starts a new period exactly at the anniversary', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2026-01-15T10:00:00.000Z'),
      now: new Date('2026-02-15T10:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2026-02-15T10:00:00.000Z');
  });

  it('handles January 31 when February has fewer days', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2025-01-31T10:00:00.000Z'),
      now: new Date('2025-02-15T10:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2025-01-31T10:00:00.000Z');

    expect(result.periodEnd.toISOString()).toBe('2025-02-28T10:00:00.000Z');
  });

  it('restores the original anchor day after February', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2025-01-31T10:00:00.000Z'),
      now: new Date('2025-03-15T10:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2025-02-28T10:00:00.000Z');

    expect(result.periodEnd.toISOString()).toBe('2025-03-31T10:00:00.000Z');
  });

  it('handles February 29 during a leap year', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2024-01-31T10:00:00.000Z'),
      now: new Date('2024-02-15T10:00:00.000Z'),
    });

    expect(result.periodEnd.toISOString()).toBe('2024-02-29T10:00:00.000Z');
  });

  it('handles annual subscriptions with monthly usage periods', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2026-01-15T10:00:00.000Z'),
      now: new Date('2026-08-20T10:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2026-08-15T10:00:00.000Z');

    expect(result.periodEnd.toISOString()).toBe('2026-09-15T10:00:00.000Z');
  });

  it('preserves the original UTC time', () => {
    const result = getUsagePeriod({
      anchorDate: new Date('2026-01-15T14:35:20.000Z'),
      now: new Date('2026-02-20T00:00:00.000Z'),
    });

    expect(result.periodStart.toISOString()).toBe('2026-02-15T14:35:20.000Z');
  });

  it('rejects dates before the anchor date', () => {
    expect(() =>
      getUsagePeriod({
        anchorDate: new Date('2026-03-15T10:00:00.000Z'),
        now: new Date('2026-03-01T10:00:00.000Z'),
      }),
    ).toThrow(RangeError);
  });
});
