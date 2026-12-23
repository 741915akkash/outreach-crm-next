import type { WorkspaceRole } from '@server/generated/prisma/enums.js';

export type WorkspaceContext = {
  workspaceId: string;
  organizationId: string;
  role: WorkspaceRole;
};
