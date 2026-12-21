import express from 'express';
import { toNodeHandler } from 'better-auth/node';

import { auth } from './auth/index.js';
import { errorHandler } from './shared/errors/error-response.js';
import { requestContext } from './shared/middleware/request-context.js';
import apiRouter from './routes/index.js';
import cookieParser from 'cookie-parser';
import { ingestStripeWebhook } from './shared/billing/services/ingest-stripe-webhook.js';
import { processStripeWebhookEvent } from './shared/billing/services/process-stripe-webhook-event.js';

const app = express();

// Assign a unique ID to every request.
app.use(requestContext);

// Better Auth handles its own request parsing.
// Register this before express.json().
app.all('/api/auth/*splat', toNodeHandler(auth));

// Stripe webhook: raw body is required for signature verification.
// IMPORTANT: This must be registered before express.json().
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.get('stripe-signature');

  if (!signature) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Missing Stripe webhook signature.',
      },
    });
    return;
  }

  const webhookEvent = await ingestStripeWebhook({
    rawBody: req.body as Buffer,
    signature,
  });

  await processStripeWebhookEvent({
    stripeEventId: webhookEvent.stripeEventId,
  });

  res.status(200).json({
    received: true,
    eventId: webhookEvent.stripeEventId,
    status: 'PROCESSED',
  });
});

// Parse JSON for our application API routes.
app.use(express.json());
app.use(cookieParser());

// Versioned application API.
app.use('/api', apiRouter);

// Health check endpoint.
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'outreach-crm-api',
  });
});

// Centralized error handling must be registered last.
app.use(errorHandler);

export default app;
