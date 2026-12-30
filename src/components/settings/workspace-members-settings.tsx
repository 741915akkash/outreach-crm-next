'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Check, Copy, Loader2, Mail, RefreshCw, Shield, Trash2, UserPlus, X } from 'lucide-react';

import { apiRequest } from '@/lib/api-client';

type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';

type WorkspaceMember = {
  id: string;
  role: WorkspaceRole;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
};

type WorkspaceInvitation = {
  id: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  expiresAt: string;
  createdAt: string;
  status: 'PENDING' | 'EXPIRED';
};

type WorkspaceListItem = {
  role: WorkspaceRole;
  workspace: {
    id: string;
  };
};

type MembersResponse = {
  members: WorkspaceMember[];
};

type InvitationsResponse = {
  invitations: WorkspaceInvitation[];
};

type WorkspacesResponse = {
  workspaces: WorkspaceListItem[];
};

type CreateInvitationResponse = {
  invitation: WorkspaceInvitation;
  token: string;
};

type ResendInvitationResponse = {
  invitation: WorkspaceInvitation;
  token: string;
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(new Date(value));
}

function getInvitationUrl(token: string) {
  return `${window.location.origin}/invitations/${token}`;
}

export function WorkspaceMembersSettings() {
  const { workspaceId } = useParams<{ workspaceId: string }>();

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitation[]>([]);
  const [currentRole, setCurrentRole] = useState<WorkspaceRole | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'MEMBER'>('MEMBER');
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null);

  const isOwner = currentRole === 'OWNER';

  const loadData = useCallback(async () => {
    setError(null);

    try {
      // Load members and workspace membership independently of invitations.
      const [membersResult, workspacesResult] = await Promise.all([
        apiRequest<MembersResponse>(`/workspaces/${encodeURIComponent(workspaceId)}/members`),
        apiRequest<WorkspacesResponse>('/workspaces'),
      ]);

      const currentMembership = workspacesResult.workspaces.find((item) => item.workspace.id === workspaceId);

      const role = currentMembership?.role ?? null;

      setMembers(membersResult.members);
      setCurrentRole(role);

      // Only OWNER and ADMIN can access pending invitations.
      if (role === 'OWNER' || role === 'ADMIN') {
        const invitationsResult = await apiRequest<InvitationsResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
        );

        setInvitations(invitationsResult.invitations);
      } else {
        setInvitations([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace members.');
    } finally {
      setIsLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setInvitationUrl(null);
    setIsSubmitting(true);

    try {
      const result = await apiRequest<CreateInvitationResponse>(
        `/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
        {
          method: 'POST',
          body: {
            email: inviteEmail.trim(),
            role: inviteRole,
          },
        },
      );

      setInvitationUrl(getInvitationUrl(result.token));
      setInviteEmail('');
      setSuccess('Invitation created. Copy and share the invitation link.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invitation.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyInvitation(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setSuccess('Invitation link copied to clipboard.');
      setError(null);
    } catch {
      setError('Could not copy the link. Please copy it manually.');
    }
  }

  async function handleResendInvitation(invitationId: string) {
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      const result = await apiRequest<ResendInvitationResponse>(
        `/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
        { method: 'POST' },
      );

      const url = getInvitationUrl(result.token);
      setInvitationUrl(url);
      setSuccess('Invitation renewed. Copy and share the new link.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend invitation.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    if (!window.confirm('Revoke this invitation? Its link will stop working.')) {
      return;
    }

    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await apiRequest(
        `/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}`,
        { method: 'DELETE' },
      );

      setSuccess('Invitation revoked.');
      if (invitationUrl) setInvitationUrl(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invitation.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleChangeRole(membershipId: string, role: 'ADMIN' | 'MEMBER') {
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await apiRequest(
        `/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(membershipId)}/role`,
        {
          method: 'PATCH',
          body: { role },
        },
      );

      setSuccess('Member role updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member role.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRemoveMember(member: WorkspaceMember) {
    if (!window.confirm(`Remove ${member.user.name} from this workspace? They will lose access.`)) {
      return;
    }

    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await apiRequest(`/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(member.id)}`, {
        method: 'DELETE',
      });

      setSuccess('Workspace member removed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 p-12 text-sm text-gray-500">
        <Loader2 className="size-4 animate-spin" />
        Loading workspace members...
      </div>
    );
  }

  return (
    <div className="space-y-8 p-5 sm:p-6">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          {success}
        </div>
      )}

      {/* Members */}
      <section>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="text-sm font-semibold text-gray-900">Workspace members</h4>
            <p className="mt-1 text-xs text-gray-500">
              {members.length} {members.length === 1 ? 'member' : 'members'} with access to this workspace.
            </p>
          </div>

          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setShowInviteForm((current) => !current);
                setInvitationUrl(null);
                setError(null);
              }}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700"
            >
              {showInviteForm ? <X className="size-4" /> : <UserPlus className="size-4" />}
              {showInviteForm ? 'Close' : 'Invite member'}
            </button>
          )}
        </div>

        {showInviteForm && isOwner && (
          <form
            onSubmit={handleCreateInvitation}
            className="mb-5 space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4"
          >
            <div>
              <label htmlFor="invite-email" className="mb-1.5 block text-sm font-medium text-gray-700">
                Email address
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="colleague@example.com"
                className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>

            <div>
              <label htmlFor="invite-role" className="mb-1.5 block text-sm font-medium text-gray-700">
                Workspace role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as 'ADMIN' | 'MEMBER')}
                className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              >
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting || !inviteEmail.trim()}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                <Mail className="size-4" />
                Create invitation
              </button>
            </div>
          </form>
        )}

        {invitationUrl && (
          <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-900">Invitation link</p>
            <p className="mt-1 text-xs text-emerald-800">
              Share this link with the invited person. It expires after seven days.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                readOnly
                value={invitationUrl}
                aria-label="Invitation URL"
                className="h-10 min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 text-xs text-gray-700"
              />
              <button
                type="button"
                onClick={() => void handleCopyInvitation(invitationUrl)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <Copy className="size-4" />
                Copy link
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="py-3 pr-4 text-xs font-medium text-gray-500">Member</th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500">Role</th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500">Joined</th>
                {isOwner && <th className="py-3 pl-4 text-right text-xs font-medium text-gray-500">Actions</th>}
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {members.map((member) => {
                const isCurrentUser = member.role === 'OWNER' && currentRole === 'OWNER';

                return (
                  <tr key={member.id}>
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">
                          {getInitials(member.user.name || member.user.email)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {member.user.name || 'Unnamed user'}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-gray-500">{member.user.email}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
                        {member.role === 'OWNER' && <Shield className="size-3.5 text-emerald-600" />}
                        {member.role.charAt(0) + member.role.slice(1).toLowerCase()}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-500">{formatDate(member.createdAt)}</td>

                    {isOwner && (
                      <td className="py-4 pl-4 text-right">
                        {member.role !== 'OWNER' && !isCurrentUser && (
                          <div className="flex items-center justify-end gap-2">
                            <select
                              aria-label={`Role for ${member.user.name}`}
                              value={member.role}
                              disabled={isSubmitting}
                              onChange={(event) =>
                                void handleChangeRole(member.id, event.target.value as 'ADMIN' | 'MEMBER')
                              }
                              className="h-8 rounded-md border border-gray-200 bg-white px-2 text-xs text-gray-700 outline-none focus:border-emerald-500"
                            >
                              <option value="MEMBER">Member</option>
                              <option value="ADMIN">Admin</option>
                            </select>
                            <button
                              type="button"
                              title={`Remove ${member.user.name}`}
                              disabled={isSubmitting}
                              onClick={() => void handleRemoveMember(member)}
                              className="inline-flex size-8 items-center justify-center rounded-md text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}

              {members.length === 0 && (
                <tr>
                  <td colSpan={isOwner ? 4 : 3} className="py-8 text-center text-sm text-gray-500">
                    No workspace members found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pending invitations */}
      <section className="border-t border-gray-100 pt-6">
        <div className="mb-4">
          <h4 className="text-sm font-semibold text-gray-900">Pending invitations</h4>
          <p className="mt-1 text-xs text-gray-500">Invitations that have not yet been accepted.</p>
        </div>

        {invitations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center">
            <Mail className="mx-auto size-5 text-gray-400" />
            <p className="mt-2 text-sm font-medium text-gray-700">No pending invitations</p>
            <p className="mt-1 text-xs text-gray-500">Invitations you create will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                    <Mail className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">{invitation.email}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {invitation.role} · Expires {formatDate(invitation.expiresAt)}
                    </p>
                    <span
                      className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                        invitation.status === 'PENDING' ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {invitation.status === 'PENDING' ? 'Pending' : 'Expired'}
                    </span>
                  </div>
                </div>

                {isOwner && (
                  <div className="flex shrink-0 items-center gap-2 sm:justify-end">
                    {invitation.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => void handleResendInvitation(invitation.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 px-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
                      >
                        <RefreshCw className="size-3.5" />
                        Renew link
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleRevokeInvitation(invitation.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 px-2.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      <X className="size-3.5" />
                      Revoke
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
