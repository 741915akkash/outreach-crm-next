'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';

import { apiRequest } from '@/lib/api-client';

type Invitation = {
  email: string;
  role: 'ADMIN' | 'MEMBER';
  expiresAt: string;
  workspace: {
    id: string;
    name: string;
  };
};

type InvitationResponse = {
  invitation: Invitation;
};

type InvitationLandingProps = {
  token: string;
};

export function InvitationLanding({ token }: InvitationLandingProps) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadInvitation() {
      try {
        const response = await apiRequest<InvitationResponse>(`/invitations/${encodeURIComponent(token)}`);

        if (!cancelled) {
          setInvitation(response.invitation);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'This invitation is invalid or expired.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadInvitation();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const invitationQuery = `?invitationToken=${encodeURIComponent(token)}`;

  return (
    <div className="space-y-5 text-center">
      {isLoading && (
        <>
          <LoaderCircle className="text-primary mx-auto size-10 animate-spin" />
          <h2 className="text-foreground text-lg font-semibold">Checking your invitation</h2>
          <p className="text-muted-foreground text-sm">Please wait while we verify your invitation.</p>
        </>
      )}

      {!isLoading && error && (
        <>
          <AlertCircle className="text-danger mx-auto size-12" />

          <h2 className="text-foreground text-lg font-semibold">Invitation unavailable</h2>

          <p className="text-muted-foreground text-sm">{error}</p>

          <Link
            href="/sign-in"
            className="border-border text-foreground hover:bg-surface-muted inline-flex h-10 items-center justify-center rounded-lg border px-5 text-sm font-medium"
          >
            Go to sign in
          </Link>
        </>
      )}

      {!isLoading && invitation && (
        <>
          <CheckCircle2 className="text-primary mx-auto size-12" />

          <div>
            <h2 className="text-foreground text-lg font-semibold">You're invited!</h2>

            <p className="text-muted-foreground mt-2 text-sm">You've been invited to join</p>

            <p className="text-foreground mt-1 text-xl font-semibold">{invitation.workspace.name}</p>
          </div>

          <div className="border-border bg-background rounded-lg border p-4 text-left">
            <p className="text-muted-foreground text-xs">Invited email</p>
            <p className="text-foreground mt-1 text-sm font-medium">{invitation.email}</p>

            <p className="text-muted-foreground mt-3 text-xs">Workspace role</p>
            <p className="text-foreground mt-1 text-sm font-medium">
              {invitation.role === 'ADMIN' ? 'Admin' : 'Member'}
            </p>

            <p className="text-muted-foreground mt-3 text-xs">Invitation expires</p>
            <p className="text-foreground mt-1 text-sm font-medium">
              {new Date(invitation.expiresAt).toLocaleDateString()}
            </p>
          </div>

          <div className="space-y-3">
            <Link
              href={`/sign-up${invitationQuery}`}
              className="bg-primary text-primary-foreground hover:bg-primary-hover flex h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-medium transition"
            >
              Create an account
            </Link>

            <Link
              href={`/sign-in${invitationQuery}`}
              className="border-border text-foreground hover:bg-surface-muted flex h-11 w-full items-center justify-center rounded-lg border px-4 text-sm font-medium transition"
            >
              Already have an account? Sign in
            </Link>
          </div>

          <p className="text-muted-foreground text-xs">
            You must use the invited email address to join this workspace.
          </p>
        </>
      )}
    </div>
  );
}
