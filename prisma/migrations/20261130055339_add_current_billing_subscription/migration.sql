/*
  Warnings:

  - A unique constraint covering the columns `[id,organizationId]` on the table `billing_subscriptions` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[currentBillingSubscriptionId]` on the table `organizations` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[currentBillingSubscriptionId,id]` on the table `organizations` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "currentBillingSubscriptionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "billing_subscriptions_id_organizationId_key" ON "billing_subscriptions"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_currentBillingSubscriptionId_key" ON "organizations"("currentBillingSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_currentBillingSubscriptionId_id_key" ON "organizations"("currentBillingSubscriptionId", "id");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_currentBillingSubscriptionId_id_fkey" FOREIGN KEY ("currentBillingSubscriptionId", "id") REFERENCES "billing_subscriptions"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
