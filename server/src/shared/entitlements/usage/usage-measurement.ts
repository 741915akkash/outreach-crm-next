import type { Prisma } from '@server/generated/prisma/client.js';

export async function measureOrganizationWorkspaceUsage(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  return tx.workspace.count({
    where: {
      organizationId,
    },
  });
}

export async function measureWorkspaceMemberUsage(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  now = new Date(),
): Promise<number> {
  const [membershipCount, pendingInvitationCount] = await Promise.all([
    tx.membership.count({
      where: {
        workspaceId,
      },
    }),

    tx.invitation.count({
      where: {
        workspaceId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
    }),
  ]);

  return membershipCount + pendingInvitationCount;
}

export async function measureWorkspaceLeadUsage(tx: Prisma.TransactionClient, workspaceId: string): Promise<number> {
  return tx.lead.count({
    where: {
      workspaceId,
    },
  });
}

export async function measureWorkspaceCompanyUsage(tx: Prisma.TransactionClient, workspaceId: string): Promise<number> {
  return tx.company.count({
    where: {
      workspaceId,
    },
  });
}

export async function measureWorkspaceDealUsage(tx: Prisma.TransactionClient, workspaceId: string): Promise<number> {
  return tx.deal.count({
    where: {
      workspaceId,
    },
  });
}

export async function measureWorkspacePipelineUsage(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<number> {
  return tx.pipeline.count({
    where: {
      workspaceId,
    },
  });
}
