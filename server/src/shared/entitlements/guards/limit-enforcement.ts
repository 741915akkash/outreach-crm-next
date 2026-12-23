import type { Prisma } from '@server/generated/prisma/client.js';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import type { EntitlementLimits } from '../contracts/entitlement-limits.js';
import type { ResolvedEntitlements } from '../contracts/resolved-entitlements.js';

import { isWithinLimit } from './limit-guard.js';

import {
  measureOrganizationWorkspaceUsage,
  measureWorkspaceMemberUsage,
  measureWorkspaceLeadUsage,
  measureWorkspaceCompanyUsage,
  measureWorkspaceDealUsage,
  measureWorkspacePipelineUsage,
} from '../usage/usage-measurement.js';

type WorkspaceLimitKey = Exclude<keyof EntitlementLimits, 'workspaces' | 'apiRequestsPerMonth'>;

interface WorkspaceLimitInput {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  entitlements: ResolvedEntitlements;
  limit: WorkspaceLimitKey;
  requested?: number;
  now?: Date;
}

interface OrganizationLimitInput {
  tx: Prisma.TransactionClient;
  organizationId: string;
  entitlements: ResolvedEntitlements;
  limit: 'workspaces';
  requested?: number;
}

async function measureWorkspaceUsage(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  limit: WorkspaceLimitKey,
  now: Date,
): Promise<number> {
  switch (limit) {
    case 'membersPerWorkspace':
      return measureWorkspaceMemberUsage(tx, workspaceId, now);

    case 'leadsPerWorkspace':
      return measureWorkspaceLeadUsage(tx, workspaceId);

    case 'companiesPerWorkspace':
      return measureWorkspaceCompanyUsage(tx, workspaceId);

    case 'dealsPerWorkspace':
      return measureWorkspaceDealUsage(tx, workspaceId);

    case 'pipelinesPerWorkspace':
      return measureWorkspacePipelineUsage(tx, workspaceId);
  }
}

export async function checkWorkspaceLimit({
  tx,
  workspaceId,
  entitlements,
  limit,
  requested = 1,
  now = new Date(),
}: WorkspaceLimitInput): Promise<void> {
  const currentUsage = await measureWorkspaceUsage(tx, workspaceId, limit, now);

  const configuredLimit = entitlements.limits[limit];

  if (!isWithinLimit(currentUsage, configuredLimit, requested)) {
    throw new AppError(
      ERROR_CODES.BUSINESS_RULE_VIOLATION,
      `Plan limit "${limit}" reached. Current usage: ${currentUsage}, limit: ${configuredLimit}, requested: ${requested}.`,
      403,
    );
  }
}

export async function checkOrganizationLimit({
  tx,
  organizationId,
  entitlements,
  limit,
  requested = 1,
}: OrganizationLimitInput): Promise<void> {
  if (organizationId !== entitlements.organizationId) {
    throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'Organization ID does not match the resolved entitlements.', 500);
  }

  const currentUsage = await measureOrganizationWorkspaceUsage(tx, organizationId);

  const configuredLimit = entitlements.limits[limit];

  if (!isWithinLimit(currentUsage, configuredLimit, requested)) {
    throw new AppError(
      ERROR_CODES.BUSINESS_RULE_VIOLATION,
      `Plan limit "${limit}" reached. Current usage: ${currentUsage}, limit: ${configuredLimit}, requested: ${requested}.`,
      403,
    );
  }
}
