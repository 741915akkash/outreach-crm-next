import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    stripeWebhookEvent: {
      updateMany: vi.fn(),
    },
  },
}));

import { prisma } from '@server/shared/db/client.js';
import { finalizeStripeWebhookEvent } from '@server/shared/billing/services/webhooks/finalize-stripe-webhook-event.js';

const updateMany = prisma.stripeWebhookEvent.updateMany as ReturnType<typeof vi.fn>;

const stripeEventId = 'evt_test_123';
const processingToken = 'processing-token-123';

describe('finalizeStripeWebhookEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finalizes a successfully processed event', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'PROCESSED',
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        stripeEventId,
        status: 'PROCESSING',
        lockToken: processingToken,
      },
      data: expect.objectContaining({
        status: 'PROCESSED',
        lockToken: null,
        lockedAt: null,
        lastError: null,
        processedAt: expect.any(Date),
      }),
    });
  });

  it('finalizes a failed event with an Error message', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'FAILED',
      error: new Error('Stripe subscription sync failed'),
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        stripeEventId,
        status: 'PROCESSING',
        lockToken: processingToken,
      },
      data: {
        status: 'FAILED',
        lockToken: null,
        lockedAt: null,
        lastError: 'Stripe subscription sync failed',
      },
    });
  });

  it('uses a fallback message for non-Error failure values', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'FAILED',
      error: 'unexpected string error',
    });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          lastError: 'Unknown Stripe processing error.',
        }),
      }),
    );
  });

  it('uses the fallback message when error is undefined', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'FAILED',
    });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastError: 'Unknown Stripe processing error.',
        }),
      }),
    );
  });

  it('clears the processing lock when finalizing a failed event', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'FAILED',
      error: new Error('Failure'),
    });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lockToken: null,
          lockedAt: null,
        }),
      }),
    );
  });

  it('clears lastError and sets processedAt for a processed event', async () => {
    updateMany.mockResolvedValue({ count: 1 });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken,
      status: 'PROCESSED',
      error: new Error('This error should not be stored'),
    });

    const call = updateMany.mock.calls[0][0];

    expect(call.data.lastError).toBeNull();
    expect(call.data.processedAt).toBeInstanceOf(Date);
  });

  it('throws when processing ownership is lost', async () => {
    updateMany.mockResolvedValue({ count: 0 });

    await expect(
      finalizeStripeWebhookEvent({
        stripeEventId,
        processingToken,
        status: 'PROCESSED',
      }),
    ).rejects.toThrow(`Stripe webhook processing ownership lost: ${stripeEventId}.`);
  });

  it('throws when more than one event is updated', async () => {
    updateMany.mockResolvedValue({ count: 2 });

    await expect(
      finalizeStripeWebhookEvent({
        stripeEventId,
        processingToken,
        status: 'FAILED',
        error: new Error('Failure'),
      }),
    ).rejects.toThrow(`Stripe webhook processing ownership lost: ${stripeEventId}.`);
  });

  it('propagates database errors', async () => {
    const databaseError = new Error('Database unavailable');
    updateMany.mockRejectedValue(databaseError);

    await expect(
      finalizeStripeWebhookEvent({
        stripeEventId,
        processingToken,
        status: 'PROCESSED',
      }),
    ).rejects.toThrow(databaseError);
  });
});
