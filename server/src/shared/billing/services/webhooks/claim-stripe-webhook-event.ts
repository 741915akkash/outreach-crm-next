import type Stripe from 'stripe';
import { randomUUID } from 'node:crypto';

import { prisma } from '@server/shared/db/client.js';

interface ClaimStripeWebhookEventInput {
  stripeEventId: string;
}

const PROCESSING_STALE_AFTER_MS = 5 * 60 * 1000;

interface ClaimedStripeWebhookEvent {
  event: Stripe.Event;
  processingToken: string;
}

export async function claimStripeWebhookEvent({
  stripeEventId,
}: ClaimStripeWebhookEventInput): Promise<ClaimedStripeWebhookEvent | null> {
  const webhookEvent = await prisma.stripeWebhookEvent.findUnique({
    where: {
      stripeEventId,
    },
  });

  if (!webhookEvent) {
    throw new Error(`Stripe webhook event not found: ${stripeEventId}.`);
  }

  if (webhookEvent.status === 'PROCESSED') {
    return null;
  }

  const processingToken = randomUUID();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - PROCESSING_STALE_AFTER_MS);

  // Atomically claim a retryable event or reclaim an abandoned processing attempt.
  const claim = await prisma.stripeWebhookEvent.updateMany({
    where: {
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
                lte: staleBefore,
              },
            },
            {
              lockedAt: null,
            },
          ],
        },
      ],
    },
    data: {
      status: 'PROCESSING',
      lockToken: processingToken,
      lockedAt: now,
      attempts: {
        increment: 1,
      },
      lastError: null,
      processedAt: null,
    },
  });

  if (claim.count !== 1) {
    const currentEvent = await prisma.stripeWebhookEvent.findUnique({
      where: {
        stripeEventId,
      },
      select: {
        status: true,
      },
    });

    if (currentEvent?.status === 'PROCESSED') {
      return null;
    }

    throw new Error(`Stripe webhook event is already being processed: ${stripeEventId}.`);
  }

  return {
    event: webhookEvent.payload as unknown as Stripe.Event,
    processingToken,
  };
}
