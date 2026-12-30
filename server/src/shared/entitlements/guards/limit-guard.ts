export function isWithinLimit(currentUsage: number, limit: number | null, requested = 1): boolean {
  if (limit === null) {
    return true;
  }

  return currentUsage + requested <= limit;
}
