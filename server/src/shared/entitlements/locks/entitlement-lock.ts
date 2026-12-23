import type { Prisma } from '@server/generated/prisma/client.js';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

export async function lockWorkspaceForEntitlementCheck(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM workspaces
    WHERE id = ${workspaceId}
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Workspace not found.', 404);
  }
}

export async function lockOrganizationForEntitlementCheck(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM organizations
    WHERE id = ${organizationId}
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Organization not found.', 404);
  }
}
