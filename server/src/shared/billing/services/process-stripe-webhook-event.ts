import { claimStripeWebhookEvent } from './webhooks/claim-stripe-webhook-event.js';
import { finalizeStripeWebhookEvent } from './webhooks/finalize-stripe-webhook-event.js';
import { handleStripeEvent } from './webhooks/handle-stripe-event.js';
import { syncStripeSubscription } from './webhooks/sync-stripe-subscription.js';

interface ProcessStripeWebhookEventInput {
  stripeEventId: string;
}

export async function processStripeWebhookEvent({ stripeEventId }: ProcessStripeWebhookEventInput): Promise<void> {
  const claimedEvent = await claimStripeWebhookEvent({
    stripeEventId,
  });

  if (!claimedEvent) {
    return;
  }

  try {
    await handleStripeEvent(claimedEvent.event, {
      syncStripeSubscription,
    });

    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken: claimedEvent.processingToken,
      status: 'PROCESSED',
    });
  } catch (error) {
    await finalizeStripeWebhookEvent({
      stripeEventId,
      processingToken: claimedEvent.processingToken,
      status: 'FAILED',
      error,
    });

    throw error;
  }
}
