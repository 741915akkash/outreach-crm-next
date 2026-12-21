import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  workspaceCount: vi.fn(),
  membershipCount: vi.fn(),
  invitationCount: vi.fn(),
  leadCount: vi.fn(),
  companyCount: vi.fn(),
  dealCount: vi.fn(),
  pipelineCount: vi.fn(),
}));

import {
  measureOrganizationWorkspaceUsage,
  measureWorkspaceMemberUsage,
  measureWorkspaceLeadUsage,
  measureWorkspaceCompanyUsage,
  measureWorkspaceDealUsage,
  measureWorkspacePipelineUsage,
} from '../../../src/shared/entitlements/usage/usage-measurement.js';

const tx = {
  workspace: { count: mocks.workspaceCount },
  membership: { count: mocks.membershipCount },
  invitation: { count: mocks.invitationCount },
  lead: { count: mocks.leadCount },
  company: { count: mocks.companyCount },
  deal: { count: mocks.dealCount },
  pipeline: { count: mocks.pipelineCount },
} as never;

const now = new Date('2026-11-30T10:00:00.000Z');

describe('Usage Measurement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('measures workspaces belonging to an organization', async () => {
    mocks.workspaceCount.mockResolvedValue(3);

    const usage = await measureOrganizationWorkspaceUsage(tx, 'org_123');

    expect(usage).toBe(3);
    expect(mocks.workspaceCount).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_123',
      },
    });
  });

  it('combines memberships and valid pending invitations', async () => {
    mocks.membershipCount.mockResolvedValue(4);
    mocks.invitationCount.mockResolvedValue(2);

    const usage = await measureWorkspaceMemberUsage(tx, 'workspace_123', now);

    expect(usage).toBe(6);

    expect(mocks.membershipCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
      },
    });

    expect(mocks.invitationCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
        acceptedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
    });
  });

  it('measures leads belonging to a workspace', async () => {
    mocks.leadCount.mockResolvedValue(25);

    const usage = await measureWorkspaceLeadUsage(tx, 'workspace_123');

    expect(usage).toBe(25);
    expect(mocks.leadCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
      },
    });
  });

  it('measures companies belonging to a workspace', async () => {
    mocks.companyCount.mockResolvedValue(10);

    const usage = await measureWorkspaceCompanyUsage(tx, 'workspace_123');

    expect(usage).toBe(10);
    expect(mocks.companyCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
      },
    });
  });

  it('measures deals belonging to a workspace', async () => {
    mocks.dealCount.mockResolvedValue(15);

    const usage = await measureWorkspaceDealUsage(tx, 'workspace_123');

    expect(usage).toBe(15);
    expect(mocks.dealCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
      },
    });
  });

  it('measures pipelines belonging to a workspace', async () => {
    mocks.pipelineCount.mockResolvedValue(2);

    const usage = await measureWorkspacePipelineUsage(tx, 'workspace_123');

    expect(usage).toBe(2);
    expect(mocks.pipelineCount).toHaveBeenCalledWith({
      where: {
        workspaceId: 'workspace_123',
      },
    });
  });

  it('uses the current time by default for invitation expiration', async () => {
    mocks.membershipCount.mockResolvedValue(2);
    mocks.invitationCount.mockResolvedValue(1);

    await measureWorkspaceMemberUsage(tx, 'workspace_123');

    const invitationQuery = mocks.invitationCount.mock.calls[0][0];

    expect(invitationQuery.where.expiresAt.gt).toBeInstanceOf(Date);
  });
});
