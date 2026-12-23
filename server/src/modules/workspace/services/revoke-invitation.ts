import { WorkspaceRole } from '@server/generated/prisma/enums.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { lockWorkspaceForEntitlementCheck } from '@server/shared/entitlements/locks/entitlement-lock.js';
import { requireWorkspaceRole } from './require-workspace-role.js';

type RevokeInvitationInput = {
  invitationId: string;
};

export async function revokeInvitation(context: ExecutionContext, { invitationId }: RevokeInvitationInput) {
  requireWorkspaceRole(context, [WorkspaceRole.OWNER]);

  const workspaceId = context.workspace.workspaceId;

  return prisma.$transaction(async (tx) => {
    await lockWorkspaceForEntitlementCheck(tx, workspaceId);

    const invitation = await tx.invitation.findFirst({
      where: {
        id: invitationId,
        workspaceId,
        acceptedAt: null,
        revokedAt: null,
      },
    });

    if (!invitation) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Active invitation not found.', 404);
    }

    return tx.invitation.update({
      where: {
        id: invitation.id,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  });
}
