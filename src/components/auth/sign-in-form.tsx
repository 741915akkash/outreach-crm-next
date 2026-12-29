'use client';

import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';

import { authClient } from '@/lib/auth-client';
import { apiRequest } from '@/lib/api-client';

type WorkspaceMembership = {
  workspace: {
    id: string;
    name: string;
  };
};

type WorkspacesResponse = {
  workspaces: WorkspaceMembership[];
};

type AcceptInvitationResponse = {
  membership: {
    workspaceId: string;
  };
};

export function SignInForm() {
  const searchParams = useSearchParams();
  const invitationToken = searchParams.get('invitationToken');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsLoading(true);

    try {
      const result = await authClient.signIn.email({
        email,
        password,
      });

      if (result.error) {
        throw new Error(result.error.message || 'Unable to sign in.');
      }

      let workspaceId: string;

      if (invitationToken) {
        const response = await apiRequest<AcceptInvitationResponse>('/invitations/accept', {
          method: 'POST',
          body: { token: invitationToken },
        });

        workspaceId = response.membership.workspaceId;
      } else {
        const response = await apiRequest<WorkspacesResponse>('/workspaces');

        const membership = response.workspaces[0];

        if (!membership) {
          setError(
            'You are signed in, but do not belong to a workspace yet. Ask your workspace administrator for an invitation.',
          );
          return;
        }

        workspaceId = membership.workspace.id;
      }

      await apiRequest('/workspaces/switch', {
        method: 'POST',
        body: { workspaceId },
      });

      window.location.assign(`/workspaces/${workspaceId}/dashboard`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {invitationToken && (
        <div className="border-primary/20 bg-primary/5 rounded-lg border p-3 text-sm">
          Sign in with the email address associated with your workspace invitation.
        </div>
      )}

      <div>
        <label htmlFor="email" className="text-foreground mb-1.5 block text-sm font-medium">
          Email address
        </label>

        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="border-input bg-surface focus:border-ring focus:ring-ring/20 h-11 w-full rounded-lg border px-3 text-sm transition outline-none focus:ring-2"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="password" className="text-foreground block text-sm font-medium">
            Password
          </label>
        </div>

        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          className="border-input bg-surface focus:border-ring focus:ring-ring/20 h-11 w-full rounded-lg border px-3 text-sm transition outline-none focus:ring-2"
        />
      </div>

      {error && (
        <div role="alert" className="border-danger/20 bg-danger/5 text-danger rounded-lg border px-3 py-2.5 text-sm">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isLoading}
        className="bg-primary text-primary-foreground hover:bg-primary-hover flex h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isLoading ? 'Signing in...' : 'Sign in'}
      </button>
    </form>
  );
}
