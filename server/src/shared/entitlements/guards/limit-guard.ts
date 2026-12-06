export function isWithinLimit(currentUsage: number, limit: number, requested = 1): boolean {
  return currentUsage + requested <= limit;
}
