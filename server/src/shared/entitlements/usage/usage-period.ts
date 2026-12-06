export type UsagePeriod = {
  periodStart: Date;
  periodEnd: Date;
};

type GetUsagePeriodInput = {
  anchorDate: Date;
  now: Date;
};

/**
 * Calculates a monthly usage period anchored to the original subscription
 * start date (or organization creation date for FREE organizations).
 *
 * All calculations use UTC.
 */
export function getUsagePeriod({ anchorDate, now }: GetUsagePeriodInput): UsagePeriod {
  if (Number.isNaN(anchorDate.getTime()) || Number.isNaN(now.getTime())) {
    throw new RangeError('Invalid usage period date.');
  }

  if (now < anchorDate) {
    throw new RangeError('Usage period has not started yet.');
  }

  const monthDifference =
    (now.getUTCFullYear() - anchorDate.getUTCFullYear()) * 12 + now.getUTCMonth() - anchorDate.getUTCMonth();

  let periodIndex = monthDifference;

  let periodStart = addMonthsClamped(anchorDate, periodIndex);

  // If the current month's anniversary is still in the future,
  // the current usage period started in the previous month.
  if (periodStart > now) {
    periodIndex--;
    periodStart = addMonthsClamped(anchorDate, periodIndex);
  }

  const periodEnd = addMonthsClamped(anchorDate, periodIndex + 1);

  return {
    periodStart,
    periodEnd,
  };
}

/**
 * Adds calendar months while preserving the original anchor day and UTC time.
 *
 * If the target month does not contain the anchor day, use its last day.
 *
 * Example:
 * January 31 -> February 28 -> March 31
 */
function addMonthsClamped(anchorDate: Date, months: number): Date {
  const monthIndex = anchorDate.getUTCFullYear() * 12 + anchorDate.getUTCMonth() + months;

  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12;

  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const day = Math.min(anchorDate.getUTCDate(), lastDayOfMonth);

  const result = new Date(0);

  result.setUTCFullYear(year, month, day);

  result.setUTCHours(
    anchorDate.getUTCHours(),
    anchorDate.getUTCMinutes(),
    anchorDate.getUTCSeconds(),
    anchorDate.getUTCMilliseconds(),
  );

  return result;
}
