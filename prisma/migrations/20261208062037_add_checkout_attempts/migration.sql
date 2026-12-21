-- CreateEnum
CREATE TYPE "checkout_attempt_status" AS ENUM ('CREATING', 'OPEN', 'COMPLETED', 'EXPIRED', 'FAILED');

-- CreateTable
CREATE TABLE "checkout_attempts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionPlanPriceId" TEXT NOT NULL,
    "provider" "billing_provider" NOT NULL,
    "status" "checkout_attempt_status" NOT NULL DEFAULT 'CREATING',
    "providerCheckoutSessionId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkout_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "checkout_attempts_providerCheckoutSessionId_key" ON "checkout_attempts"("providerCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "checkout_attempts_idempotencyKey_key" ON "checkout_attempts"("idempotencyKey");

-- CreateIndex
CREATE INDEX "checkout_attempts_organizationId_status_idx" ON "checkout_attempts"("organizationId", "status");

-- CreateIndex
CREATE INDEX "checkout_attempts_status_expiresAt_idx" ON "checkout_attempts"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "checkout_attempts" ADD CONSTRAINT "checkout_attempts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkout_attempts" ADD CONSTRAINT "checkout_attempts_subscriptionPlanPriceId_fkey" FOREIGN KEY ("subscriptionPlanPriceId") REFERENCES "subscription_plan_prices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ensure only one active checkout attempt per organization
CREATE UNIQUE INDEX "checkout_attempts_one_open_per_organization"
ON "checkout_attempts" ("organizationId")
WHERE "status" IN ('CREATING', 'OPEN');