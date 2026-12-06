import { prisma } from '@server/shared/db/client.js';
import {
  lockOrganizationForEntitlementCheck,
  lockWorkspaceForEntitlementCheck,
} from '@server/shared/entitlements/locks/entitlement-lock.js';

type BootstrapWorkspaceInput = {
  userId: string;
  userName: string;
};

export async function bootstrapWorkspace({ userId, userName }: BootstrapWorkspaceInput) {
  return prisma.$transaction(async (tx) => {
    // 1. Check whether this installation already has an organization.
    const existingOrganization = await tx.organization.findUnique({
      where: {
        singletonKey: 1,
      },
      select: {
        id: true,
      },
    });

    if (existingOrganization) {
      return null;
    }

    // 2. Identify the earliest registered user.
    const firstUser = await tx.user.findFirst({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
      },
    });

    // Only the first registered user can bootstrap the installation.
    if (!firstUser || firstUser.id !== userId) {
      return null;
    }

    const normalizedName = userName.trim();

    const organizationName = normalizedName ? `${normalizedName}'s Organization` : 'My Organization';

    const workspaceName = normalizedName ? `${normalizedName}'s Workspace` : 'My Workspace';

    // 3. Create the organization.
    const organization = await tx.organization.create({
      data: {
        name: organizationName,
        ownerUserId: userId,
      },
    });

    // 4. Lock the newly created organization.
    await lockOrganizationForEntitlementCheck(tx, organization.id);

    // 5. Create organization ownership.
    await tx.organizationMembership.create({
      data: {
        organizationId: organization.id,
        userId,
        role: 'OWNER',
      },
    });

    // 6. Create the initial workspace.
    const workspace = await tx.workspace.create({
      data: {
        name: workspaceName,
        organizationId: organization.id,
      },
    });

    // 7. Lock the newly created workspace.
    await lockWorkspaceForEntitlementCheck(tx, workspace.id);

    // 8. Create workspace ownership.
    await tx.membership.create({
      data: {
        userId,
        workspaceId: workspace.id,
        role: 'OWNER',
      },
    });

    return {
      organization,
      workspace,
    };
  });
}
