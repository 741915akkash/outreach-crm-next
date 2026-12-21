import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  claimStripeWebhookEvent: vi.fn(),
  finalizeStripeWebhookEvent: vi.fn(),
  handleStripeEvent: vi.fn(),
  syncStripeSubscription: vi.fn(),
}));

vi.mock('@server/shared/billing/services/webhooks/claim-stripe-webhook-event.js', () => ({
  claimStripeWebhookEvent: mocks.claimStripeWebhookEvent,
}));

vi.mock('@server/shared/billing/services/webhooks/finalize-stripe-webhook-event.js', () => ({
  finalizeStripeWebhookEvent: mocks.finalizeStripeWebhookEvent,
}));

vi.mock('@server/shared/billing/services/webhooks/handle-stripe-event.js', () => ({
  handleStripeEvent: mocks.handleStripeEvent,
}));

vi.mock('@server/shared/billing/services/webhooks/sync-stripe-subscription.js', () => ({
  syncStripeSubscription: mocks.syncStripeSubscription,
}));

import { processStripeWebhookEvent } from '@server/shared/billing/services/process-stripe-webhook-event.js';

describe('processStripeWebhookEvent', () => {
  const stripeEventId = 'evt_test_123';
  const processingToken = 'processing-token-123';

  const event = {
    id: stripeEventId,
    type: 'customer.subscription.created',
    created: 1_700_000_000,
    data: {
      object: {
        id: 'sub_test_123',
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.claimStripeWebhookEvent.mockResolvedValue({
      event,
      processingToken,
    });

    mocks.handleStripeEvent.mockResolvedValue(undefined);
    mocks.finalizeStripeWebhookEvent.mockResolvedValue(undefined);
  });

  it('returns without processing when the event is not claimed', async () => {
    mocks.claimStripeWebhookEvent.mockResolvedValue(null);

    await expect(processStripeWebhookEvent({ stripeEventId })).resolves.toBeUndefined();

    expect(mocks.handleStripeEvent).not.toHaveBeenCalled();
    expect(mocks.finalizeStripeWebhookEvent).not.toHaveBeenCalled();
  });

  it('handles the event and finalizes it as PROCESSED', async () => {
    await processStripeWebhookEvent({ stripeEventId });

    expect(mocks.claimStripeWebhookEvent).toHaveBeenCalledWith({
      stripeEventId,
    });

    expect(mocks.handleStripeEvent).toHaveBeenCalledWith(event, {
      syncStripeSubscription: mocks.syncStripeSubscription,
    });

    expect(mocks.finalizeStripeWebhookEvent).toHaveBeenCalledWith({
      stripeEventId,
      processingToken,
      status: 'PROCESSED',
    });
  });

  it('finalizes the event as FAILED when handling fails and rethrows', async () => {
    const processingError = new Error('Subscription sync failed');

    mocks.handleStripeEvent.mockRejectedValue(processingError);

    await expect(processStripeWebhookEvent({ stripeEventId })).rejects.toBe(processingError);

    expect(mocks.finalizeStripeWebhookEvent).toHaveBeenCalledWith({
      stripeEventId,
      processingToken,
      status: 'FAILED',
      error: processingError,
    });
  });
});
