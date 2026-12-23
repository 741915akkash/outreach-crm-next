import type Stripe from 'stripe';

import { Prisma } from '@server/generated/prisma/client.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { getStripeClient } from '../stripe-client.js';

interface IngestStripeWebhookInput {
  rawBody: Buffer;
  signature: string;
}

export async function ingestStripeWebhook({ rawBody, signature }: IngestStripeWebhookInput) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    throw new AppError('INTERNAL_ERROR', 'Stripe webhook secret is not configured.', 500);
  }

  if (!signature) {
    throw new AppError('VALIDATION_ERROR', 'Missing Stripe webhook signature.', 400);
  }

  let event: Stripe.Event;

  try {
    event = getStripeClient().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Invalid Stripe webhook signature.', 400);
  }

  // Idempotency: Stripe may deliver the same event multiple times.
  const existingEvent = await prisma.stripeWebhookEvent.findUnique({
    where: {
      stripeEventId: event.id,
    },
  });

  if (existingEvent) {
    return existingEvent;
  }

  try {
    return await prisma.stripeWebhookEvent.create({
      data: {
        stripeEventId: event.id,
        type: event.type,
        payload: event as unknown as Prisma.InputJsonValue,
        status: 'RECEIVED',
      },
    });
  } catch (error) {
    // Handle concurrent requests for the same Stripe event.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const duplicateEvent = await prisma.stripeWebhookEvent.findUnique({
        where: {
          stripeEventId: event.id,
        },
      });

      if (duplicateEvent) {
        return duplicateEvent;
      }
    }

    throw error;
  }
}
