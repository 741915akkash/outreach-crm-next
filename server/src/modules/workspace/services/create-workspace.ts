import { WorkspaceRole } from '@server/generated/prisma/enums.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { resolveEntitlements } from '@server/shared/entitlements/resolver/entitlement-resolver.js';
import { checkOrganizationLimit, checkWorkspaceLimit } from '@server/shared/entitlements/guards/limit-enforcement.js';
import {
  lockOrganizationForEntitlementCheck,
  lockWorkspaceForEntitlementCheck,
} from '@server/shared/entitlements/locks/entitlement-lock.js';
import { requireWorkspaceRole } from './require-workspace-role.js';

type CreateWorkspaceInput = {
  name: string;
};

export async function createWorkspace(context: ExecutionContext, { name }: CreateWorkspaceInput) {
  requireWorkspaceRole(context, [WorkspaceRole.OWNER]);

  const userId = context.actor.id;
  const organizationId = context.workspace.organizationId;
  const workspaceName = name.trim();

  if (!workspaceName) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Workspace name is required.', 400);
  }

  const entitlements = await resolveEntitlements(organizationId);

  return prisma.$transaction(async (tx) => {
    // Serialize organization-wide workspace quota checks.
    await lockOrganizationForEntitlementCheck(tx, organizationId);

    await checkOrganizationLimit({
      tx,
      organizationId,
      entitlements,
      limit: 'workspaces',
    });

    const workspace = await tx.workspace.create({
      data: {
        name: workspaceName,
        organizationId,
      },
    });

    // The owner consumes the first member seat in this workspace.
    await lockWorkspaceForEntitlementCheck(tx, workspace.id);

    await checkWorkspaceLimit({
      tx,
      workspaceId: workspace.id,
      entitlements,
      limit: 'membersPerWorkspace',
    });

    await tx.membership.create({
      data: {
        userId,
        workspaceId: workspace.id,
        role: WorkspaceRole.OWNER,
      },
    });

    return workspace;
  });
}
