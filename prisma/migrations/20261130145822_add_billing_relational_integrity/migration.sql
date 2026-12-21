/*
  Warnings:

  - A unique constraint covering the columns `[id,organizationId,provider]` on the table `billing_customers` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[id,subscriptionPlanId,provider]` on the table `subscription_plan_prices` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "billing_subscriptions" DROP CONSTRAINT "billing_subscriptions_billingCustomerId_fkey";

-- DropForeignKey
ALTER TABLE "billing_subscriptions" DROP CONSTRAINT "billing_subscriptions_subscriptionPlanPriceId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "billing_customers_id_organizationId_provider_key" ON "billing_customers"("id", "organizationId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plan_prices_id_subscriptionPlanId_provider_key" ON "subscription_plan_prices"("id", "subscriptionPlanId", "provider");

-- AddForeignKey
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_billingCustomerId_organizationId_pro_fkey" FOREIGN KEY ("billingCustomerId", "organizationId", "provider") REFERENCES "billing_customers"("id", "organizationId", "provider") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_subscriptionPlanPriceId_subscription_fkey" FOREIGN KEY ("subscriptionPlanPriceId", "subscriptionPlanId", "provider") REFERENCES "subscription_plan_prices"("id", "subscriptionPlanId", "provider") ON DELETE RESTRICT ON UPDATE CASCADE;
