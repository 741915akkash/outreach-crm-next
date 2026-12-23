import { BillingProvider, CheckoutAttemptStatus, Prisma } from '@server/generated/prisma/client.js';

import { createCheckoutSession } from '@server/shared/billing/services/create-checkout-session.js';
import { createBillingCustomer } from '@server/shared/billing/services/create-billing-customer.js';
import { getBillingCustomer } from '@server/shared/billing/services/get-billing-customer.js';
import { getStripeClient } from '@server/shared/billing/stripe-client.js';
import { prisma } from '@server/shared/db/client.js';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    organization: {
      findUnique: vi.fn(),
    },
    subscriptionPlanPrice: {
      findFirst: vi.fn(),
    },
    checkoutAttempt: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock('@server/shared/billing/services/get-billing-customer.js', () => ({
  getBillingCustomer: vi.fn(),
}));

vi.mock('@server/shared/billing/services/create-billing-customer.js', () => ({
  createBillingCustomer: vi.fn(),
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: vi.fn(),
}));

const mockOrganization = {
  id: 'org_123',
  ownerUserId: 'user_123',
  currentBillingSubscriptionId: null,
};

const mockTargetPrice = {
  id: 'price_db_123',
  providerPriceId: 'price_stripe_123',
};

const mockBillingCustomer = {
  id: 'billing_customer_123',
  organizationId: 'org_123',
  provider: BillingProvider.STRIPE,
  providerCustomerId: 'cus_123',
};

const mockAttempt = {
  id: 'attempt_123',
  organizationId: 'org_123',
  subscriptionPlanPriceId: 'price_db_123',
  provider: BillingProvider.STRIPE,
  status: CheckoutAttemptStatus.CREATING,
  idempotencyKey: 'checkout-session:org_123:req_123',
  providerCheckoutSessionId: null,
  expiresAt: null,
  createdAt: new Date('2026-12-15T00:00:00.000Z'),
};

const mockCheckoutSession = {
  id: 'cs_123',
  url: 'https://checkout.stripe.com/cs_123',
  status: 'open',
  expires_at: 1797379200,
};

const mockStripe = {
  checkout: {
    sessions: {
      create: vi.fn(),
      retrieve: vi.fn(),
    },
  },
};

const input = {
  organizationId: 'org_123',
  userId: 'user_123',
  subscriptionPlanPriceId: 'price_db_123',
  requestId: 'req_123',
};

describe('createCheckoutSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    process.env.APP_URL = 'https://app.example.com';

    vi.mocked(prisma.organization.findUnique).mockResolvedValue(mockOrganization as never);

    vi.mocked(prisma.subscriptionPlanPrice.findFirst).mockResolvedValue(mockTargetPrice as never);

    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue(null);

    vi.mocked(prisma.checkoutAttempt.create).mockResolvedValue(mockAttempt as never);

    vi.mocked(prisma.checkoutAttempt.updateMany).mockResolvedValue({
      count: 1,
    } as never);

    vi.mocked(getBillingCustomer).mockResolvedValue(mockBillingCustomer as never);

    vi.mocked(createBillingCustomer).mockResolvedValue(mockBillingCustomer as never);

    vi.mocked(getStripeClient).mockReturnValue(mockStripe as never);

    mockStripe.checkout.sessions.create.mockResolvedValue(mockCheckoutSession);

    mockStripe.checkout.sessions.retrieve.mockResolvedValue(mockCheckoutSession);
  });

  it('throws VALIDATION_ERROR when request ID is empty', async () => {
    await expect(
      createCheckoutSession({
        ...input,
        requestId: '   ',
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });

    expect(prisma.organization.findUnique).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND when organization does not exist', async () => {
    vi.mocked(prisma.organization.findUnique).mockResolvedValue(null);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(prisma.subscriptionPlanPrice.findFirst).not.toHaveBeenCalled();
  });

  it('throws FORBIDDEN when user is not organization owner', async () => {
    await expect(
      createCheckoutSession({
        ...input,
        userId: 'user_other',
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    expect(prisma.subscriptionPlanPrice.findFirst).not.toHaveBeenCalled();
  });

  it('throws BUSINESS_RULE_VIOLATION when organization already has a subscription', async () => {
    vi.mocked(prisma.organization.findUnique).mockResolvedValue({
      ...mockOrganization,
      currentBillingSubscriptionId: 'sub_123',
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND when active subscription plan price does not exist', async () => {
    vi.mocked(prisma.subscriptionPlanPrice.findFirst).mockResolvedValue(null);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('throws INTERNAL_ERROR when APP_URL is missing', async () => {
    delete process.env.APP_URL;

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('throws INTERNAL_ERROR when APP_URL is invalid', async () => {
    process.env.APP_URL = 'invalid-url';

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('throws INTERNAL_ERROR when APP_URL uses HTTP outside localhost', async () => {
    process.env.APP_URL = 'http://example.com';

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });
  });

  it('throws conflict when request ID belongs to another organization', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      organizationId: 'org_other',
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('throws conflict when request ID was used for another plan price', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      subscriptionPlanPriceId: 'price_other',
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });

    expect(prisma.checkoutAttempt.create).not.toHaveBeenCalled();
  });

  it('creates a checkout attempt and Stripe Checkout Session', async () => {
    const result = await createCheckoutSession(input);

    expect(prisma.checkoutAttempt.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_123',
        subscriptionPlanPriceId: 'price_db_123',
        provider: BillingProvider.STRIPE,
        status: CheckoutAttemptStatus.CREATING,
        idempotencyKey: 'checkout-session:org_123:req_123',
      },
    });

    expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
      {
        mode: 'subscription',
        customer: 'cus_123',
        line_items: [
          {
            price: 'price_stripe_123',
            quantity: 1,
          },
        ],
        success_url: 'https://app.example.com/workspaces/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}',
        cancel_url: 'https://app.example.com/workspaces/billing?checkout=cancelled',
        metadata: {
          organizationId: 'org_123',
          subscriptionPlanPriceId: 'price_db_123',
          checkoutAttemptId: 'attempt_123',
        },
        subscription_data: {
          metadata: {
            organizationId: 'org_123',
            subscriptionPlanPriceId: 'price_db_123',
            checkoutAttemptId: 'attempt_123',
          },
        },
      },
      {
        idempotencyKey: 'checkout-session:org_123:req_123',
      },
    );

    expect(result).toEqual({
      checkoutSessionId: 'cs_123',
      checkoutUrl: 'https://checkout.stripe.com/cs_123',
    });
  });

  it('updates checkout attempt to OPEN after Stripe session creation', async () => {
    await createCheckoutSession(input);

    expect(prisma.checkoutAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'attempt_123',
        status: CheckoutAttemptStatus.CREATING,
      },
      data: {
        status: CheckoutAttemptStatus.OPEN,
        providerCheckoutSessionId: 'cs_123',
        expiresAt: new Date(mockCheckoutSession.expires_at * 1000),
      },
    });
  });

  it('reuses existing billing customer without creating another', async () => {
    await createCheckoutSession(input);

    expect(getBillingCustomer).toHaveBeenCalledWith({
      organizationId: 'org_123',
      userId: 'user_123',
    });

    expect(createBillingCustomer).not.toHaveBeenCalled();
  });

  it('creates billing customer when one does not exist', async () => {
    vi.mocked(getBillingCustomer).mockResolvedValue(null);

    await createCheckoutSession(input);

    expect(createBillingCustomer).toHaveBeenCalledWith({
      organizationId: 'org_123',
      userId: 'user_123',
    });
  });

  it('returns existing open checkout session for an OPEN attempt', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      status: CheckoutAttemptStatus.OPEN,
      providerCheckoutSessionId: 'cs_existing',
    } as never);

    mockStripe.checkout.sessions.retrieve.mockResolvedValue({
      id: 'cs_existing',
      url: 'https://checkout.stripe.com/cs_existing',
      status: 'open',
    });

    const result = await createCheckoutSession(input);

    expect(result).toEqual({
      checkoutSessionId: 'cs_existing',
      checkoutUrl: 'https://checkout.stripe.com/cs_existing',
    });

    expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('throws INTERNAL_ERROR when OPEN attempt has no Stripe session ID', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      status: CheckoutAttemptStatus.OPEN,
      providerCheckoutSessionId: null,
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });

    expect(mockStripe.checkout.sessions.retrieve).not.toHaveBeenCalled();
  });

  it('marks an expired OPEN attempt as EXPIRED and throws conflict', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      status: CheckoutAttemptStatus.OPEN,
      providerCheckoutSessionId: 'cs_existing',
    } as never);

    mockStripe.checkout.sessions.retrieve.mockResolvedValue({
      id: 'cs_existing',
      url: null,
      status: 'expired',
    });

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });

    expect(prisma.checkoutAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'attempt_123',
        status: CheckoutAttemptStatus.OPEN,
      },
      data: {
        status: CheckoutAttemptStatus.EXPIRED,
      },
    });
  });

  it('throws conflict when existing checkout session is completed or finalized', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      status: CheckoutAttemptStatus.OPEN,
      providerCheckoutSessionId: 'cs_existing',
    } as never);

    mockStripe.checkout.sessions.retrieve.mockResolvedValue({
      id: 'cs_existing',
      url: null,
      status: 'complete',
    });

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });
  });

  it('throws conflict when attempt cannot be resumed from its status', async () => {
    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValue({
      ...mockAttempt,
      status: CheckoutAttemptStatus.EXPIRED,
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });

    expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('propagates Stripe Checkout Session creation errors', async () => {
    const stripeError = new Error('Stripe unavailable');

    mockStripe.checkout.sessions.create.mockRejectedValue(stripeError);

    await expect(createCheckoutSession(input)).rejects.toBe(stripeError);

    expect(prisma.checkoutAttempt.updateMany).not.toHaveBeenCalled();
  });

  it('throws INTERNAL_ERROR when Stripe does not return a checkout URL', async () => {
    mockStripe.checkout.sessions.create.mockResolvedValue({
      ...mockCheckoutSession,
      url: null,
    });

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });
  });

  it('reconciles when attempt update loses a concurrent state transition and current attempt is OPEN', async () => {
    vi.mocked(prisma.checkoutAttempt.updateMany).mockResolvedValue({
      count: 0,
    } as never);

    vi.mocked(prisma.checkoutAttempt.findUnique)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...mockAttempt,
        status: CheckoutAttemptStatus.OPEN,
        providerCheckoutSessionId: 'cs_123',
      } as never);

    const result = await createCheckoutSession(input);

    expect(result).toEqual({
      checkoutSessionId: 'cs_123',
      checkoutUrl: 'https://checkout.stripe.com/cs_123',
    });
  });

  it('throws conflict when concurrent transition completed checkout', async () => {
    vi.mocked(prisma.checkoutAttempt.updateMany).mockResolvedValue({
      count: 0,
    } as never);

    vi.mocked(prisma.checkoutAttempt.findUnique)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...mockAttempt,
        status: CheckoutAttemptStatus.COMPLETED,
        providerCheckoutSessionId: 'cs_123',
      } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });
  });

  it('throws conflict when attempt state changed unexpectedly during session creation', async () => {
    vi.mocked(prisma.checkoutAttempt.updateMany).mockResolvedValue({
      count: 0,
    } as never);

    vi.mocked(prisma.checkoutAttempt.findUnique)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...mockAttempt,
        status: CheckoutAttemptStatus.EXPIRED,
        providerCheckoutSessionId: null,
      } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });
  });

  it('recovers a P2002 race by reusing an active attempt for the same plan', async () => {
    const uniqueConstraintError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    vi.mocked(prisma.checkoutAttempt.create).mockRejectedValue(uniqueConstraintError);

    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    vi.mocked(prisma.checkoutAttempt.findFirst).mockResolvedValue(mockAttempt as never);

    const result = await createCheckoutSession(input);

    expect(prisma.checkoutAttempt.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_123',
        status: {
          in: [CheckoutAttemptStatus.CREATING, CheckoutAttemptStatus.OPEN],
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    expect(result).toEqual({
      checkoutSessionId: 'cs_123',
      checkoutUrl: 'https://checkout.stripe.com/cs_123',
    });
  });

  it('throws conflict when active attempt exists for a different plan', async () => {
    const uniqueConstraintError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    vi.mocked(prisma.checkoutAttempt.create).mockRejectedValue(uniqueConstraintError);

    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    vi.mocked(prisma.checkoutAttempt.findFirst).mockResolvedValue({
      ...mockAttempt,
      subscriptionPlanPriceId: 'price_other',
    } as never);

    await expect(createCheckoutSession(input)).rejects.toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      status: 409,
    });
  });

  it('rethrows P2002 when no active attempt is found', async () => {
    const uniqueConstraintError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    vi.mocked(prisma.checkoutAttempt.create).mockRejectedValue(uniqueConstraintError);

    vi.mocked(prisma.checkoutAttempt.findUnique).mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    vi.mocked(prisma.checkoutAttempt.findFirst).mockResolvedValue(null);

    await expect(createCheckoutSession(input)).rejects.toBe(uniqueConstraintError);
  });

  it('rethrows non-P2002 checkout attempt creation errors', async () => {
    const databaseError = new Error('Database unavailable');

    vi.mocked(prisma.checkoutAttempt.create).mockRejectedValue(databaseError);

    await expect(createCheckoutSession(input)).rejects.toBe(databaseError);

    expect(prisma.checkoutAttempt.findFirst).not.toHaveBeenCalled();
  });
});
