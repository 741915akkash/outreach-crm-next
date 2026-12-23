import { BillingProvider } from '@server/generated/prisma/client.js';
import { Prisma } from '@server/generated/prisma/client.js';

import { createBillingCustomer } from '@server/shared/billing/services/create-billing-customer.js';
import { prisma } from '@server/shared/db/client.js';
import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { AppError } from '@server/shared/errors/app-error.js';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: vi.fn(),
    },
    billingCustomer: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: vi.fn(),
}));

const mockOrganization = {
  id: 'org_123',
  name: 'Acme Inc',
  ownerUserId: 'user_123',
};

const mockStripeCustomer = {
  id: 'cus_123',
};

const mockBillingCustomer = {
  id: 'billing_customer_123',
  organizationId: 'org_123',
  provider: BillingProvider.STRIPE,
  providerCustomerId: 'cus_123',
};

const mockStripe = {
  customers: {
    create: vi.fn(),
  },
};

describe('createBillingCustomer', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.organization.findUnique).mockResolvedValue(mockOrganization as never);

    vi.mocked(prisma.billingCustomer.findUnique).mockResolvedValue(null);

    vi.mocked(prisma.billingCustomer.create).mockResolvedValue(mockBillingCustomer as never);

    vi.mocked(getStripeClient).mockReturnValue(mockStripe as never);

    mockStripe.customers.create.mockResolvedValue(mockStripeCustomer);
  });

  it('throws NOT_FOUND when organization does not exist', async () => {
    vi.mocked(prisma.organization.findUnique).mockResolvedValue(null);

    await expect(
      createBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_123',
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(getStripeClient).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when user is not organization owner', async () => {
    await expect(
      createBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_other',
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(prisma.billingCustomer.findUnique).not.toHaveBeenCalled();
    expect(getStripeClient).not.toHaveBeenCalled();
  });

  it('returns existing billing customer without creating a Stripe customer', async () => {
    vi.mocked(prisma.billingCustomer.findUnique).mockResolvedValue(mockBillingCustomer as never);

    const result = await createBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(result).toEqual(mockBillingCustomer);
    expect(getStripeClient).not.toHaveBeenCalled();
    expect(prisma.billingCustomer.create).not.toHaveBeenCalled();
  });

  it('creates a Stripe customer with organization name and metadata', async () => {
    await createBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(mockStripe.customers.create).toHaveBeenCalledWith(
      {
        name: 'Acme Inc',
        metadata: {
          organizationId: 'org_123',
        },
      },
      {
        idempotencyKey: 'billing-customer:org_123',
      },
    );
  });

  it('creates a billing customer record with the Stripe customer ID', async () => {
    const result = await createBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(prisma.billingCustomer.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_123',
        provider: BillingProvider.STRIPE,
        providerCustomerId: 'cus_123',
      },
    });

    expect(result).toEqual(mockBillingCustomer);
  });

  it('returns the concurrently created customer when database insert fails with P2002', async () => {
    const uniqueConstraintError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    vi.mocked(prisma.billingCustomer.create).mockRejectedValue(uniqueConstraintError);

    vi.mocked(prisma.billingCustomer.findUnique)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockBillingCustomer as never);

    const result = await createBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(result).toEqual(mockBillingCustomer);
    expect(prisma.billingCustomer.findUnique).toHaveBeenCalledTimes(2);
  });

  it('rethrows P2002 when no customer is found after race recovery', async () => {
    const uniqueConstraintError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    vi.mocked(prisma.billingCustomer.create).mockRejectedValue(uniqueConstraintError);

    vi.mocked(prisma.billingCustomer.findUnique).mockResolvedValue(null);

    await expect(
      createBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_123',
      }),
    ).rejects.toBe(uniqueConstraintError);

    expect(prisma.billingCustomer.findUnique).toHaveBeenCalledTimes(2);
  });

  it('rethrows non-P2002 database errors', async () => {
    const databaseError = new Error('Database unavailable');

    vi.mocked(prisma.billingCustomer.create).mockRejectedValue(databaseError);

    await expect(
      createBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_123',
      }),
    ).rejects.toBe(databaseError);

    expect(prisma.billingCustomer.findUnique).toHaveBeenCalledTimes(1);
  });

  it('propagates Stripe customer creation errors', async () => {
    const stripeError = new Error('Stripe unavailable');

    mockStripe.customers.create.mockRejectedValue(stripeError);

    await expect(
      createBillingCustomer({
        organizationId: 'org_123',
        userId: 'user_123',
      }),
    ).rejects.toBe(stripeError);

    expect(prisma.billingCustomer.create).not.toHaveBeenCalled();
  });

  it('uses the stable Stripe idempotency key for the organization', async () => {
    await createBillingCustomer({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(mockStripe.customers.create).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        idempotencyKey: 'billing-customer:org_123',
      }),
    );
  });
});
