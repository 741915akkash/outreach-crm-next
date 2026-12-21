/*
  Warnings:

  - A unique constraint covering the columns `[activityId,companyId]` on the table `activity_companies` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "organization_role" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN     "organizationId" TEXT;

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "singletonKey" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_memberships" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "organization_role" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_memberships_pkey" PRIMARY KEY ("id")
);


-- =====================================================
-- DATA BACKFILL
-- =====================================================

DO $$
DECLARE
    initial_owner_id TEXT;
    initial_organization_id TEXT := 'org_initial_installation_001';
BEGIN
    -- Find the first registered user.
    SELECT "id"
    INTO initial_owner_id
    FROM "user"
    ORDER BY "createdAt" ASC, "id" ASC
    LIMIT 1;

    -- An empty database is expected when Prisma replays
    -- migrations against its shadow database.
    IF initial_owner_id IS NOT NULL THEN

        -- Create the initial organization.
        INSERT INTO "organizations" (
            "id",
            "name",
            "ownerUserId",
            "singletonKey",
            "createdAt",
            "updatedAt"
        )
        SELECT
            initial_organization_id,
            CASE
                WHEN TRIM(u."name") <> ''
                THEN TRIM(u."name") || '''s Organization'
                ELSE 'My Organization'
            END,
            u."id",
            1,
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        FROM "user" u
        WHERE u."id" = initial_owner_id;

        -- Add the permanent organization owner.
        INSERT INTO "organization_memberships" (
            "id",
            "organizationId",
            "userId",
            "role",
            "createdAt",
            "updatedAt"
        )
        VALUES (
            'orgmem_initial_owner_001',
            initial_organization_id,
            initial_owner_id,
            'OWNER',
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        );

        -- Add every distinct existing workspace member
        -- to the organization as MEMBER, excluding the owner.
        INSERT INTO "organization_memberships" (
            "id",
            "organizationId",
            "userId",
            "role",
            "createdAt",
            "updatedAt"
        )
        SELECT
            'orgmem_initial_' || md5(wm."userId"),
            initial_organization_id,
            wm."userId",
            'MEMBER',
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        FROM "workspace_memberships" wm
        WHERE wm."userId" <> initial_owner_id
        GROUP BY wm."userId";

        -- Assign all existing workspaces to the organization.
        UPDATE "workspaces"
        SET "organizationId" = initial_organization_id;

    END IF;
END $$;


-- Every workspace must belong to an organization.
ALTER TABLE "workspaces"
ALTER COLUMN "organizationId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "organizations_ownerUserId_key" ON "organizations"("ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_singletonKey_key" ON "organizations"("singletonKey");

-- Enforce exactly one allowed singleton key value.
ALTER TABLE "organizations"
ADD CONSTRAINT "organizations_singletonKey_check"
CHECK ("singletonKey" = 1);

-- CreateIndex
CREATE INDEX "organization_memberships_userId_idx" ON "organization_memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "organization_memberships_organizationId_userId_key" ON "organization_memberships"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "activity_companies_activityId_companyId_key" ON "activity_companies"("activityId", "companyId");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
