-- AlterTable
ALTER TABLE "stripe_webhook_events" ADD COLUMN     "lockToken" TEXT,
ADD COLUMN     "lockedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "stripe_webhook_events_status_lockedAt_idx" ON "stripe_webhook_events"("status", "lockedAt");
