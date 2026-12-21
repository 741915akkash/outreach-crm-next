-- CreateEnum
CREATE TYPE "ApiUsageReservationStatus" AS ENUM ('RESERVED', 'COMMITTED', 'RELEASED');

-- CreateTable
CREATE TABLE "api_usage_buckets" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "committedRequests" INTEGER NOT NULL DEFAULT 0,
    "reservedRequests" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_usage_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_usage_reservations" (
    "id" TEXT NOT NULL,
    "bucketId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" "ApiUsageReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_usage_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "api_usage_buckets_organizationId_periodEnd_idx" ON "api_usage_buckets"("organizationId", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_buckets_organizationId_periodStart_key" ON "api_usage_buckets"("organizationId", "periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_reservations_requestId_key" ON "api_usage_reservations"("requestId");

-- CreateIndex
CREATE INDEX "api_usage_reservations_bucketId_status_idx" ON "api_usage_reservations"("bucketId", "status");

-- CreateIndex
CREATE INDEX "api_usage_reservations_status_expiresAt_idx" ON "api_usage_reservations"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "api_usage_reservations_finalizedAt_idx" ON "api_usage_reservations"("finalizedAt");

-- AddForeignKey
ALTER TABLE "api_usage_buckets" ADD CONSTRAINT "api_usage_buckets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage_reservations" ADD CONSTRAINT "api_usage_reservations_bucketId_fkey" FOREIGN KEY ("bucketId") REFERENCES "api_usage_buckets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ensure usage periods are valid.
ALTER TABLE "api_usage_buckets"
ADD CONSTRAINT "api_usage_buckets_valid_period_check"
CHECK ("periodEnd" > "periodStart");

-- Prevent negative usage counters.
ALTER TABLE "api_usage_buckets"
ADD CONSTRAINT "api_usage_buckets_non_negative_counts_check"
CHECK (
    "committedRequests" >= 0
    AND "reservedRequests" >= 0
);

-- Ensure reservation status and finalization timestamp remain consistent.
ALTER TABLE "api_usage_reservations"
ADD CONSTRAINT "api_usage_reservations_finalization_check"
CHECK (
    (
        "status" = 'RESERVED'
        AND "finalizedAt" IS NULL
    )
    OR
    (
        "status" IN ('COMMITTED', 'RELEASED')
        AND "finalizedAt" IS NOT NULL
    )
);