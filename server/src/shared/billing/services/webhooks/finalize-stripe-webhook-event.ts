import { prisma } from '@server/shared/db/client.js';

interface FinalizeStripeWebhookEventInput {
  stripeEventId: string;
  processingToken: string;
  status: 'PROCESSED' | 'FAILED';
  error?: unknown;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown Stripe processing error.';
}

export async function finalizeStripeWebhookEvent({
  stripeEventId,
  processingToken,
  status,
  error,
}: FinalizeStripeWebhookEventInput): Promise<void> {
  const result = await prisma.stripeWebhookEvent.updateMany({
    where: {
      stripeEventId,
      status: 'PROCESSING',
      lockToken: processingToken,
    },
    data: {
      status,
      lockToken: null,
      lockedAt: null,
      ...(status === 'PROCESSED'
        ? {
            processedAt: new Date(),
            lastError: null,
          }
        : {
            lastError: getErrorMessage(error),
          }),
    },
  });

  if (result.count !== 1) {
    throw new Error(`Stripe webhook processing ownership lost: ${stripeEventId}.`);
  }
}
