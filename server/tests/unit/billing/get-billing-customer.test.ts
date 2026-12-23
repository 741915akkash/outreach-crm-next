import { BillingProvider } from '@server/generated/prisma/client.js';

import { getBillingCustomer } from '@server/shared/billing/services/get-billing-customer.js';
import { prisma } from '@server/shared/db/client.js';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: vi.fn(),
    },
    billingCustomer: {
      findUnique: vi.fn(),
    },
  },
}));

const mockOrganization = {
  ownerUserId: 'user_123',
};

const mockBillingCustomer = {
  id: 'billing_customer_123',
  organizationId: 'org_123',
  provider: BillingProvider.STRIPE,
  providerCustomerId: 'cus_123',
};

describe('getBillingCustomer', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.organization.findUnique).mockResolvedValue(mockOrganization as never);

    vi.mocked(prisma.billingCustomer.findUnique).mockResolvedValue(mockBillingCustomer as never);
  });

  it('throws NOT_FOUND when organization does not exist', async () => {
    vi.mocked(prisma.organization.findUnique).mockResolvedValue(null);

    await expect(
      getBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_123',
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(prisma.billingCustomer.findUnique).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when user is not organization owner', async () => {
    await expect(
      getBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_other',
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(prisma.billingCustomer.findUnique).not.toHaveBeenCalled();
  });

  it('returns existing Stripe billing customer', async () => {
    const result = await getBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(result).toEqual(mockBillingCustomer);
  });

  it('returns null when Stripe billing customer does not exist', async () => {
    vi.mocked(prisma.billingCustomer.findUnique).mockResolvedValue(null);

    const result = await getBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(result).toBeNull();
  });

  it('queries billing customer using organization ID and Stripe provider', async () => {
    await getBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(prisma.billingCustomer.findUnique).toHaveBeenCalledWith({
      where: {
        organizationId_provider: {
          organizationId: 'org_123',
          provider: BillingProvider.STRIPE,
        },
      },
    });
  });
});
