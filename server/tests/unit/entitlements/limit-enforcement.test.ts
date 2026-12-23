import type { Prisma } from '@server/generated/prisma/client.js';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  measureOrganizationWorkspaceUsage: vi.fn(),
  measureWorkspaceMemberUsage: vi.fn(),
  measureWorkspaceLeadUsage: vi.fn(),
  measureWorkspaceCompanyUsage: vi.fn(),
  measureWorkspaceDealUsage: vi.fn(),
  measureWorkspacePipelineUsage: vi.fn(),
}));

vi.mock('../../../src/shared/entitlements/usage/usage-measurement.js', () => ({
  measureOrganizationWorkspaceUsage: mocks.measureOrganizationWorkspaceUsage,
  measureWorkspaceMemberUsage: mocks.measureWorkspaceMemberUsage,
  measureWorkspaceLeadUsage: mocks.measureWorkspaceLeadUsage,
  measureWorkspaceCompanyUsage: mocks.measureWorkspaceCompanyUsage,
  measureWorkspaceDealUsage: mocks.measureWorkspaceDealUsage,
  measureWorkspacePipelineUsage: mocks.measureWorkspacePipelineUsage,
}));

import {
  checkWorkspaceLimit,
  checkOrganizationLimit,
} from '../../../src/shared/entitlements/guards/limit-enforcement.js';

import type { ResolvedEntitlements } from '../../../src/shared/entitlements/contracts/resolved-entitlements.js';

import { ERROR_CODES } from '../../../src/shared/errors/error-codes.js';

const tx = {} as Prisma.TransactionClient;

const entitlements: ResolvedEntitlements = {
  organizationId: 'org_123',
  subscriptionId: 'sub_123',
  plan: {
    id: 'plan_free',
    code: 'FREE',
    name: 'Free',
  },
  features: {
    crm: {
      leads: true,
      companies: true,
      deals: true,
      pipelines: true,
      tasks: true,
      activities: true,
      dashboard: true,
    },
    api: {
      rest: true,
      webhooks: false,
      mcp: false,
    },
    ai: {
      agents: false,
    },
    automation: {
      workflows: false,
    },
    reporting: {
      advanced: false,
    },
  },
  limits: {
    workspaces: 1,
    membersPerWorkspace: 2,
    leadsPerWorkspace: 500,
    companiesPerWorkspace: 100,
    dealsPerWorkspace: 100,
    pipelinesPerWorkspace: 1,
    apiRequestsPerMonth: 1000,
  },
  resolvedAt: new Date('2026-11-30T10:00:00.000Z'),
};

describe('Limit Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.measureOrganizationWorkspaceUsage.mockResolvedValue(0);
    mocks.measureWorkspaceMemberUsage.mockResolvedValue(0);
    mocks.measureWorkspaceLeadUsage.mockResolvedValue(0);
    mocks.measureWorkspaceCompanyUsage.mockResolvedValue(0);
    mocks.measureWorkspaceDealUsage.mockResolvedValue(0);
    mocks.measureWorkspacePipelineUsage.mockResolvedValue(0);
  });

  describe('Workspace limits', () => {
    it('measures membership usage using the transaction client', async () => {
      const now = new Date('2026-11-30T10:00:00.000Z');

      await checkWorkspaceLimit({
        tx,
        workspaceId: 'workspace_123',
        entitlements,
        limit: 'membersPerWorkspace',
        now,
      });

      expect(mocks.measureWorkspaceMemberUsage).toHaveBeenCalledWith(tx, 'workspace_123', now);
    });

    it('measures lead usage using the transaction client', async () => {
      await checkWorkspaceLimit({
        tx,
        workspaceId: 'workspace_123',
        entitlements,
        limit: 'leadsPerWorkspace',
      });

      expect(mocks.measureWorkspaceLeadUsage).toHaveBeenCalledWith(tx, 'workspace_123');
    });

    it('measures company usage using the transaction client', async () => {
      await checkWorkspaceLimit({
        tx,
        workspaceId: 'workspace_123',
        entitlements,
        limit: 'companiesPerWorkspace',
      });

      expect(mocks.measureWorkspaceCompanyUsage).toHaveBeenCalledWith(tx, 'workspace_123');
    });

    it('measures deal usage using the transaction client', async () => {
      await checkWorkspaceLimit({
        tx,
        workspaceId: 'workspace_123',
        entitlements,
        limit: 'dealsPerWorkspace',
      });

      expect(mocks.measureWorkspaceDealUsage).toHaveBeenCalledWith(tx, 'workspace_123');
    });

    it('measures pipeline usage using the transaction client', async () => {
      await checkWorkspaceLimit({
        tx,
        workspaceId: 'workspace_123',
        entitlements,
        limit: 'pipelinesPerWorkspace',
      });

      expect(mocks.measureWorkspacePipelineUsage).toHaveBeenCalledWith(tx, 'workspace_123');
    });

    it('allows usage within the configured limit', async () => {
      mocks.measureWorkspaceLeadUsage.mockResolvedValue(499);

      await expect(
        checkWorkspaceLimit({
          tx,
          workspaceId: 'workspace_123',
          entitlements,
          limit: 'leadsPerWorkspace',
        }),
      ).resolves.toBeUndefined();
    });

    it('throws BUSINESS_RULE_VIOLATION when the limit is reached', async () => {
      mocks.measureWorkspaceLeadUsage.mockResolvedValue(500);

      await expect(
        checkWorkspaceLimit({
          tx,
          workspaceId: 'workspace_123',
          entitlements,
          limit: 'leadsPerWorkspace',
        }),
      ).rejects.toMatchObject({
        code: ERROR_CODES.BUSINESS_RULE_VIOLATION,
        status: 403,
      });
    });

    it('supports bulk requests', async () => {
      mocks.measureWorkspaceLeadUsage.mockResolvedValue(450);

      await expect(
        checkWorkspaceLimit({
          tx,
          workspaceId: 'workspace_123',
          entitlements,
          limit: 'leadsPerWorkspace',
          requested: 51,
        }),
      ).rejects.toMatchObject({
        code: ERROR_CODES.BUSINESS_RULE_VIOLATION,
        status: 403,
      });
    });

    it('uses one as the default requested amount', async () => {
      mocks.measureWorkspaceLeadUsage.mockResolvedValue(499);

      await expect(
        checkWorkspaceLimit({
          tx,
          workspaceId: 'workspace_123',
          entitlements,
          limit: 'leadsPerWorkspace',
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('Organization limits', () => {
    it('measures organization workspace usage using the transaction client', async () => {
      await checkOrganizationLimit({
        tx,
        organizationId: 'org_123',
        entitlements,
        limit: 'workspaces',
      });

      expect(mocks.measureOrganizationWorkspaceUsage).toHaveBeenCalledWith(tx, 'org_123');
    });

    it('allows workspace creation within the configured limit', async () => {
      mocks.measureOrganizationWorkspaceUsage.mockResolvedValue(0);

      await expect(
        checkOrganizationLimit({
          tx,
          organizationId: 'org_123',
          entitlements,
          limit: 'workspaces',
        }),
      ).resolves.toBeUndefined();
    });

    it('throws BUSINESS_RULE_VIOLATION when the workspace limit is reached', async () => {
      mocks.measureOrganizationWorkspaceUsage.mockResolvedValue(1);

      await expect(
        checkOrganizationLimit({
          tx,
          organizationId: 'org_123',
          entitlements,
          limit: 'workspaces',
        }),
      ).rejects.toMatchObject({
        code: ERROR_CODES.BUSINESS_RULE_VIOLATION,
        status: 403,
      });
    });

    it('rejects an organization ID that does not match the entitlements', async () => {
      await expect(
        checkOrganizationLimit({
          tx,
          organizationId: 'org_different',
          entitlements,
          limit: 'workspaces',
        }),
      ).rejects.toMatchObject({
        code: ERROR_CODES.INTERNAL_ERROR,
        status: 500,
      });

      expect(mocks.measureOrganizationWorkspaceUsage).not.toHaveBeenCalled();
    });
  });
});
