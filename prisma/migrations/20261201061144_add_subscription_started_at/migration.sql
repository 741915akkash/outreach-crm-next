/*
  Warnings:

  - Added the required column `startedAt` to the `billing_subscriptions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "billing_subscriptions" ADD COLUMN     "startedAt" TIMESTAMP(3) NOT NULL;
