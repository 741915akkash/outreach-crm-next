import type { SubscriptionStatus } from '@server/generated/prisma/client.js';

interface SubscriptionEntitlementPolicyInput {
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  now?: Date;
}

export function isSubscriptionEntitlementEligible({
  status,
  currentPeriodEnd,
  now = new Date(),
}: SubscriptionEntitlementPolicyInput): boolean {
  switch (status) {
    case 'ACTIVE':
    case 'TRIALING':
      return true;

    case 'PAST_DUE':
      return currentPeriodEnd !== null && now < currentPeriodEnd;

    case 'INCOMPLETE':
    case 'INCOMPLETE_EXPIRED':
    case 'CANCELED':
    case 'UNPAID':
    case 'PAUSED':
      return false;

    default: {
      const exhaustiveCheck: never = status;
      return exhaustiveCheck;
    }
  }
}
