import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  stripeWebhookEventFindUnique: vi.fn(),
  stripeWebhookEventCreate: vi.fn(),
  constructEvent: vi.fn(),
  getStripeClient: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    stripeWebhookEvent: {
      findUnique: mocks.stripeWebhookEventFindUnique,
      create: mocks.stripeWebhookEventCreate,
    },
  },
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: mocks.getStripeClient,
}));

import { Prisma } from '@server/generated/prisma/client.js';
import { ingestStripeWebhook } from '@server/shared/billing/services/ingest-stripe-webhook.js';

describe('ingestStripeWebhook', () => {
  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  const rawBody = Buffer.from('{"id":"evt_test_123"}');
  const signature = 'test_signature';

  const stripeEvent = {
    id: 'evt_test_123',
    type: 'customer.subscription.created',
    data: {
      object: {
        id: 'sub_test_123',
      },
    },
  };

  const existingEvent = {
    stripeEventId: 'evt_test_123',
    type: 'customer.subscription.created',
    status: 'RECEIVED',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';

    mocks.getStripeClient.mockReturnValue({
      webhooks: {
        constructEvent: mocks.constructEvent,
      },
    });

    mocks.constructEvent.mockReturnValue(stripeEvent);
  });

  afterEach(() => {
    if (originalWebhookSecret === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
    }
  });

  it('throws when the webhook secret is not configured', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;

    await expect(ingestStripeWebhook({ rawBody, signature })).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
    });

    expect(mocks.getStripeClient).not.toHaveBeenCalled();
    expect(mocks.stripeWebhookEventFindUnique).not.toHaveBeenCalled();
  });

  it('throws when the signature is missing', async () => {
    await expect(ingestStripeWebhook({ rawBody, signature: '' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });

    expect(mocks.getStripeClient).not.toHaveBeenCalled();
  });

  it('throws when the Stripe signature is invalid', async () => {
    mocks.constructEvent.mockImplementation(() => {
      throw new Error('Invalid signature');
    });

    await expect(ingestStripeWebhook({ rawBody, signature })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });

    expect(mocks.stripeWebhookEventFindUnique).not.toHaveBeenCalled();
    expect(mocks.stripeWebhookEventCreate).not.toHaveBeenCalled();
  });

  it('returns an existing event without creating a duplicate', async () => {
    mocks.stripeWebhookEventFindUnique.mockResolvedValue(existingEvent);

    const result = await ingestStripeWebhook({ rawBody, signature });

    expect(result).toEqual(existingEvent);

    expect(mocks.stripeWebhookEventFindUnique).toHaveBeenCalledWith({
      where: {
        stripeEventId: stripeEvent.id,
      },
    });

    expect(mocks.stripeWebhookEventCreate).not.toHaveBeenCalled();
  });

  it('persists a new webhook event with RECEIVED status', async () => {
    mocks.stripeWebhookEventFindUnique.mockResolvedValue(null);
    mocks.stripeWebhookEventCreate.mockResolvedValue(existingEvent);

    const result = await ingestStripeWebhook({ rawBody, signature });

    expect(result).toEqual(existingEvent);

    expect(mocks.stripeWebhookEventCreate).toHaveBeenCalledWith({
      data: {
        stripeEventId: stripeEvent.id,
        type: stripeEvent.type,
        payload: stripeEvent,
        status: 'RECEIVED',
      },
    });
  });

  it('returns the existing event when a concurrent request creates a duplicate', async () => {
    mocks.stripeWebhookEventFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(existingEvent);

    mocks.stripeWebhookEventCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    const result = await ingestStripeWebhook({ rawBody, signature });

    expect(result).toEqual(existingEvent);

    expect(mocks.stripeWebhookEventFindUnique).toHaveBeenCalledTimes(2);
    expect(mocks.stripeWebhookEventCreate).toHaveBeenCalledTimes(1);
  });

  it('rethrows a non-duplicate database error', async () => {
    mocks.stripeWebhookEventFindUnique.mockResolvedValue(null);

    const databaseError = new Error('Database unavailable');

    mocks.stripeWebhookEventCreate.mockRejectedValue(databaseError);

    await expect(ingestStripeWebhook({ rawBody, signature })).rejects.toBe(databaseError);

    expect(mocks.stripeWebhookEventFindUnique).toHaveBeenCalledTimes(1);
  });

  it('rethrows a P2002 error if the duplicate event cannot be found', async () => {
    mocks.stripeWebhookEventFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    const duplicateError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

    mocks.stripeWebhookEventCreate.mockRejectedValue(duplicateError);

    await expect(ingestStripeWebhook({ rawBody, signature })).rejects.toBe(duplicateError);

    expect(mocks.stripeWebhookEventFindUnique).toHaveBeenCalledTimes(2);
  });
});
