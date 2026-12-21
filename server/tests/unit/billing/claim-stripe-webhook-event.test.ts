import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    stripeWebhookEvent: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock('node:crypto', () => ({
  randomUUID: vi.fn(() => 'test-processing-token'),
}));

import { prisma } from '@server/shared/db/client.js';
import { randomUUID } from 'node:crypto';
import { claimStripeWebhookEvent } from '@server/shared/billing/services/webhooks/claim-stripe-webhook-event.js';

const findUnique = prisma.stripeWebhookEvent.findUnique as ReturnType<typeof vi.fn>;
const updateMany = prisma.stripeWebhookEvent.updateMany as ReturnType<typeof vi.fn>;

const stripeEventId = 'evt_test_123';

const payload = {
  id: stripeEventId,
  type: 'customer.subscription.updated',
  data: {
    object: {
      id: 'sub_test_123',
    },
  },
};

function createWebhookEvent(overrides: Record<string, unknown> = {}) {
  return {
    stripeEventId,
    status: 'RECEIVED',
    payload,
    attempts: 0,
    lockToken: null,
    lockedAt: null,
    lastError: null,
    processedAt: null,
    ...overrides,
  };
}

describe('claimStripeWebhookEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('throws when the webhook event does not exist', async () => {
    findUnique.mockResolvedValue(null);

    await expect(claimStripeWebhookEvent({ stripeEventId })).rejects.toThrow(
      `Stripe webhook event not found: ${stripeEventId}.`,
    );

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('returns null when the event is already processed', async () => {
    findUnique.mockResolvedValue(createWebhookEvent({ status: 'PROCESSED' }));

    await expect(claimStripeWebhookEvent({ stripeEventId })).resolves.toBeNull();

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('claims an event in RECEIVED status', async () => {
    findUnique.mockResolvedValue(createWebhookEvent());
    updateMany.mockResolvedValue({ count: 1 });

    const result = await claimStripeWebhookEvent({ stripeEventId });

    expect(result).toEqual({
      event: payload,
      processingToken: 'test-processing-token',
    });

    expect(randomUUID).toHaveBeenCalledOnce();
  });

  it('claims an event in FAILED status', async () => {
    findUnique.mockResolvedValue(createWebhookEvent({ status: 'FAILED' }));
    updateMany.mockResolvedValue({ count: 1 });

    const result = await claimStripeWebhookEvent({ stripeEventId });

    expect(result).toEqual({
      event: payload,
      processingToken: 'test-processing-token',
    });
  });

  it('reclaims a stale PROCESSING event', async () => {
    vi.useFakeTimers();

    const now = new Date('2026-12-15T12:00:00.000Z');
    vi.setSystemTime(now);

    findUnique.mockResolvedValue(
      createWebhookEvent({
        status: 'PROCESSING',
        lockedAt: new Date(now.getTime() - 5 * 60 * 1000 - 1),
      }),
    );
    updateMany.mockResolvedValue({ count: 1 });

    await claimStripeWebhookEvent({ stripeEventId });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          stripeEventId,
          OR: [
            {
              status: {
                in: ['RECEIVED', 'FAILED'],
              },
            },
            {
              status: 'PROCESSING',
              OR: [
                {
                  lockedAt: {
                    lte: new Date(now.getTime() - 5 * 60 * 1000),
                  },
                },
                {
                  lockedAt: null,
                },
              ],
            },
          ],
        }),
      }),
    );
  });

  it('reclaims a PROCESSING event with a null lockedAt', async () => {
    findUnique.mockResolvedValue(
      createWebhookEvent({
        status: 'PROCESSING',
        lockedAt: null,
      }),
    );
    updateMany.mockResolvedValue({ count: 1 });

    const result = await claimStripeWebhookEvent({ stripeEventId });

    expect(result).not.toBeNull();
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({
              status: 'PROCESSING',
              OR: expect.arrayContaining([{ lockedAt: null }]),
            }),
          ]),
        }),
      }),
    );
  });

  it('updates the event with processing metadata when claimed', async () => {
    vi.useFakeTimers();

    const now = new Date('2026-12-15T12:00:00.000Z');
    vi.setSystemTime(now);

    findUnique.mockResolvedValue(
      createWebhookEvent({
        status: 'FAILED',
        attempts: 2,
        lastError: 'Previous failure',
        processedAt: new Date('2026-12-14T12:00:00.000Z'),
      }),
    );
    updateMany.mockResolvedValue({ count: 1 });

    await claimStripeWebhookEvent({ stripeEventId });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          stripeEventId,
          OR: expect.any(Array),
        },
        data: {
          status: 'PROCESSING',
          lockToken: 'test-processing-token',
          lockedAt: now,
          attempts: {
            increment: 1,
          },
          lastError: null,
          processedAt: null,
        },
      }),
    );
  });

  it('returns null when a concurrent claim discovers the event was processed', async () => {
    findUnique.mockResolvedValueOnce(createWebhookEvent()).mockResolvedValueOnce({ status: 'PROCESSED' });

    updateMany.mockResolvedValue({ count: 0 });

    await expect(claimStripeWebhookEvent({ stripeEventId })).resolves.toBeNull();

    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('throws when the event is already being processed', async () => {
    findUnique.mockResolvedValueOnce(createWebhookEvent()).mockResolvedValueOnce({ status: 'PROCESSING' });

    updateMany.mockResolvedValue({ count: 0 });

    await expect(claimStripeWebhookEvent({ stripeEventId })).rejects.toThrow(
      `Stripe webhook event is already being processed: ${stripeEventId}.`,
    );
  });

  it('throws when the claim fails and the event is not processed', async () => {
    findUnique.mockResolvedValueOnce(createWebhookEvent()).mockResolvedValueOnce({ status: 'FAILED' });

    updateMany.mockResolvedValue({ count: 0 });

    await expect(claimStripeWebhookEvent({ stripeEventId })).rejects.toThrow(
      `Stripe webhook event is already being processed: ${stripeEventId}.`,
    );
  });

  it('uses an atomic updateMany claim for the event', async () => {
    findUnique.mockResolvedValue(createWebhookEvent());
    updateMany.mockResolvedValue({ count: 1 });

    await claimStripeWebhookEvent({ stripeEventId });

    expect(updateMany).toHaveBeenCalledOnce();
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          stripeEventId,
        }),
        data: expect.objectContaining({
          status: 'PROCESSING',
          lockToken: 'test-processing-token',
        }),
      }),
    );
  });
});
