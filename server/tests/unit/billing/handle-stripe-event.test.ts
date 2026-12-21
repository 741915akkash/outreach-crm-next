import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    checkoutAttempt: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

import { prisma } from '@server/shared/db/client.js';
import { handleStripeEvent } from '@server/shared/billing/services/webhooks/handle-stripe-event.js';

const updateMany = prisma.checkoutAttempt.updateMany as ReturnType<typeof vi.fn>;
const findUnique = prisma.checkoutAttempt.findUnique as ReturnType<typeof vi.fn>;

const stripeEventCreatedAt = 1735689600;

const syncStripeSubscription = vi.fn().mockResolvedValue(undefined);

function createEvent(type: string, object: unknown, created = stripeEventCreatedAt) {
  return {
    id: 'evt_test_123',
    type,
    created,
    data: {
      object,
    },
  } as unknown as Parameters<typeof handleStripeEvent>[0];
}

function createCheckoutSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cs_test_123',
    subscription: 'sub_test_123',
    metadata: {
      checkoutAttemptId: 'attempt_test_123',
    },
    ...overrides,
  };
}

describe('handleStripeEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    syncStripeSubscription.mockResolvedValue(undefined);
  });

  describe('subscription events', () => {
    it.each(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'])(
      'syncs the subscription for %s',
      async (type) => {
        const event = createEvent(type, {
          id: 'sub_test_123',
        });

        await handleStripeEvent(event, { syncStripeSubscription });

        expect(syncStripeSubscription).toHaveBeenCalledOnce();
        expect(syncStripeSubscription).toHaveBeenCalledWith('sub_test_123', BigInt(stripeEventCreatedAt));
        expect(updateMany).not.toHaveBeenCalled();
      },
    );

    it('propagates subscription synchronization errors', async () => {
      const error = new Error('Subscription sync failed');
      syncStripeSubscription.mockRejectedValueOnce(error);

      const event = createEvent('customer.subscription.updated', {
        id: 'sub_test_123',
      });

      await expect(handleStripeEvent(event, { syncStripeSubscription })).rejects.toThrow(error);
    });
  });

  describe('checkout.session.completed', () => {
    it('syncs the subscription and completes the checkout attempt', async () => {
      updateMany.mockResolvedValue({ count: 1 });

      const session = createCheckoutSession();

      const event = createEvent('checkout.session.completed', session);

      await handleStripeEvent(event, { syncStripeSubscription });

      expect(syncStripeSubscription).toHaveBeenCalledWith('sub_test_123', BigInt(stripeEventCreatedAt));

      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                status: {
                  in: ['CREATING', 'OPEN'],
                },
              },
              {
                id: 'attempt_test_123',
                OR: [{ providerCheckoutSessionId: null }, { providerCheckoutSessionId: 'cs_test_123' }],
              },
            ],
          },
          data: expect.objectContaining({
            status: 'COMPLETED',
            providerCheckoutSessionId: 'cs_test_123',
            completedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('supports a subscription object instead of a subscription ID string', async () => {
      updateMany.mockResolvedValue({ count: 1 });

      const session = createCheckoutSession({
        subscription: {
          id: 'sub_object_123',
        },
      });

      await handleStripeEvent(createEvent('checkout.session.completed', session), { syncStripeSubscription });

      expect(syncStripeSubscription).toHaveBeenCalledWith('sub_object_123', BigInt(stripeEventCreatedAt));
    });

    it('throws when the completed session has no subscription ID', async () => {
      const session = createCheckoutSession({
        subscription: null,
      });

      await expect(
        handleStripeEvent(createEvent('checkout.session.completed', session), { syncStripeSubscription }),
      ).rejects.toThrow('Checkout session cs_test_123 completed without a subscription ID.');

      expect(syncStripeSubscription).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
    });

    it('looks up the checkout attempt by session ID when metadata is absent', async () => {
      updateMany.mockResolvedValue({ count: 1 });

      const session = createCheckoutSession({
        metadata: {},
      });

      await handleStripeEvent(createEvent('checkout.session.completed', session), { syncStripeSubscription });

      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                status: {
                  in: ['CREATING', 'OPEN'],
                },
              },
              {
                providerCheckoutSessionId: 'cs_test_123',
              },
            ],
          },
        }),
      );
    });

    it('accepts an already completed attempt with the same session ID', async () => {
      updateMany.mockResolvedValue({ count: 0 });
      findUnique.mockResolvedValue({
        status: 'COMPLETED',
        providerCheckoutSessionId: 'cs_test_123',
      });

      await expect(
        handleStripeEvent(createEvent('checkout.session.completed', createCheckoutSession()), {
          syncStripeSubscription,
        }),
      ).resolves.toBeUndefined();

      expect(findUnique).toHaveBeenCalledWith({
        where: {
          id: 'attempt_test_123',
        },
        select: {
          status: true,
          providerCheckoutSessionId: true,
        },
      });
    });

    it('throws when the checkout attempt cannot be completed', async () => {
      updateMany.mockResolvedValue({ count: 0 });
      findUnique.mockResolvedValue({
        status: 'OPEN',
        providerCheckoutSessionId: null,
      });

      await expect(
        handleStripeEvent(createEvent('checkout.session.completed', createCheckoutSession()), {
          syncStripeSubscription,
        }),
      ).rejects.toThrow('Unable to complete checkout attempt for Stripe session cs_test_123.');
    });
  });

  describe('checkout.session.expired', () => {
    it('marks the checkout attempt as expired', async () => {
      updateMany.mockResolvedValue({ count: 1 });

      const session = createCheckoutSession();

      await handleStripeEvent(createEvent('checkout.session.expired', session), { syncStripeSubscription });

      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                status: {
                  in: ['CREATING', 'OPEN'],
                },
              },
              {
                id: 'attempt_test_123',
                OR: [{ providerCheckoutSessionId: null }, { providerCheckoutSessionId: 'cs_test_123' }],
              },
            ],
          },
          data: {
            status: 'EXPIRED',
            providerCheckoutSessionId: 'cs_test_123',
          },
        }),
      );

      expect(syncStripeSubscription).not.toHaveBeenCalled();
    });

    it('does not throw when an expired attempt cannot be updated', async () => {
      updateMany.mockResolvedValue({ count: 0 });
      findUnique.mockResolvedValue({
        status: 'OPEN',
        providerCheckoutSessionId: null,
      });

      await expect(
        handleStripeEvent(createEvent('checkout.session.expired', createCheckoutSession()), { syncStripeSubscription }),
      ).resolves.toBeUndefined();
    });
  });

  describe('unhandled events', () => {
    it('acknowledges unhandled event types without side effects', async () => {
      const event = createEvent('invoice.payment_succeeded', {
        id: 'in_test_123',
      });

      await expect(handleStripeEvent(event, { syncStripeSubscription })).resolves.toBeUndefined();

      expect(syncStripeSubscription).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
      expect(findUnique).not.toHaveBeenCalled();
    });
  });
});
