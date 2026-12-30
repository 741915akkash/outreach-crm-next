'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Check, ChevronDown, Loader2, Plus } from 'lucide-react';

import { apiRequest } from '@/lib/api-client';

type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';

type Workspace = {
  id: string;
  name: string;
};

type WorkspaceMembership = {
  role: WorkspaceRole;
  workspace: Workspace;
};

type WorkspacesResponse = {
  workspaces: WorkspaceMembership[];
};

type CreateWorkspaceResponse = {
  workspace: Workspace;
};

type WorkspaceSwitcherProps = {
  workspaceId: string;
  onNavigate?: () => void;
};

export function WorkspaceSwitcher({ workspaceId, onNavigate }: WorkspaceSwitcherProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [workspaces, setWorkspaces] = useState<WorkspaceMembership[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadWorkspaces() {
      try {
        const result = await apiRequest<WorkspacesResponse>('/workspaces');

        if (!cancelled) {
          setWorkspaces(result.workspaces);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load workspaces.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadWorkspaces();

    return () => {
      cancelled = true;
    };
  }, []);

  const currentMembership = workspaces.find((item) => item.workspace.id === workspaceId);

  const currentWorkspace = currentMembership?.workspace;
  const isOwner = currentMembership?.role === 'OWNER';

  async function switchWorkspace(nextWorkspaceId: string) {
    if (nextWorkspaceId === workspaceId || isSubmitting) {
      setIsOpen(false);
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await apiRequest('/workspaces/switch', {
        method: 'POST',
        body: { workspaceId: nextWorkspaceId },
      });

      const currentWorkspacePath = pathname.match(/^\/workspaces\/[^/]+(.*)$/);

      const remainingPath = currentWorkspacePath?.[1] || '/dashboard';

      setIsOpen(false);
      onNavigate?.();

      router.push(`/workspaces/${nextWorkspaceId}${remainingPath}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch workspace.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function createWorkspace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = workspaceName.trim();

    if (!name || isSubmitting) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const result = await apiRequest<CreateWorkspaceResponse>('/workspaces', {
        method: 'POST',
        body: { name },
      });

      await apiRequest('/workspaces/switch', {
        method: 'POST',
        body: { workspaceId: result.workspace.id },
      });

      setWorkspaces((current) => [
        ...current,
        {
          role: 'OWNER',
          workspace: result.workspace,
        },
      ]);

      setWorkspaceName('');
      setShowCreateForm(false);
      setIsOpen(false);
      onNavigate?.();

      router.push(`/workspaces/${result.workspace.id}/dashboard`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const workspaceInitial = currentWorkspace?.name.trim().charAt(0).toUpperCase() || 'W';

  return (
    <div className="relative border-b border-gray-100 p-3">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={() => {
          setIsOpen((current) => !current);
          setError(null);
          setShowCreateForm(false);
        }}
        className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition hover:bg-gray-50"
      >
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-semibold text-emerald-700">
          {workspaceInitial}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">
            {isLoading ? 'Loading workspaces...' : currentWorkspace?.name || 'Workspace'}
          </p>

          <p className="text-xs text-gray-500">
            {currentMembership?.role
              ? currentMembership.role.charAt(0) + currentMembership.role.slice(1).toLowerCase()
              : 'Workspace'}
          </p>
        </div>

        <ChevronDown className={`size-4 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute top-[calc(100%-4px)] right-3 left-3 z-50 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <p className="px-2 py-2 text-[11px] font-semibold tracking-wider text-gray-400">YOUR WORKSPACES</p>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-gray-500">
              <Loader2 className="size-4 animate-spin" />
              Loading workspaces...
            </div>
          ) : workspaces.length === 0 ? (
            <p className="px-3 py-3 text-xs text-gray-500">No workspaces found.</p>
          ) : (
            <div className="space-y-1">
              {workspaces.map((membership) => {
                const isCurrent = membership.workspace.id === workspaceId;

                return (
                  <button
                    key={membership.workspace.id}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void switchWorkspace(membership.workspace.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition ${
                      isCurrent ? 'bg-emerald-50 text-emerald-800' : 'text-gray-700 hover:bg-gray-50'
                    } disabled:opacity-50`}
                  >
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-gray-100 text-xs font-semibold text-gray-600">
                      {membership.workspace.name.trim().charAt(0).toUpperCase()}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{membership.workspace.name}</p>
                      <p className="text-xs text-gray-500">
                        {membership.role.charAt(0) + membership.role.slice(1).toLowerCase()}
                      </p>
                    </div>

                    {isCurrent && <Check className="size-4 shrink-0 text-emerald-600" />}
                  </button>
                );
              })}
            </div>
          )}

          {isOwner && (
            <>
              <div className="my-2 border-t border-gray-100" />

              {!showCreateForm ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(true);
                    setError(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
                >
                  <Plus className="size-4" />
                  Create workspace
                </button>
              ) : (
                <form onSubmit={createWorkspace} className="space-y-3 p-2">
                  <label htmlFor="new-workspace-name" className="block text-xs font-medium text-gray-700">
                    Workspace name
                  </label>

                  <input
                    id="new-workspace-name"
                    type="text"
                    required
                    autoFocus
                    maxLength={100}
                    value={workspaceName}
                    onChange={(event) => setWorkspaceName(event.target.value)}
                    placeholder="Enter workspace name"
                    className="h-9 w-full rounded-md border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        setShowCreateForm(false);
                        setWorkspaceName('');
                        setError(null);
                      }}
                      className="rounded-md px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={isSubmitting || !workspaceName.trim()}
                      className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSubmitting && <Loader2 className="size-3.5 animate-spin" />}
                      Create
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {error && (
            <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
