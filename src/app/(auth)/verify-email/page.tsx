'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { apiRequest } from '@/lib/api-client';

type VerificationStatus = 'processing' | 'success' | 'error';

type AcceptInvitationResponse = {
  membership: {
    workspaceId: string;
  };
};

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const invitationToken = searchParams.get('invitationToken');

  const [status, setStatus] = useState<VerificationStatus>(invitationToken ? 'processing' : 'success');
  const [message, setMessage] = useState(
    invitationToken
      ? 'Your email has been verified. We are joining your workspace...'
      : 'Your email address has been verified.',
  );

  useEffect(() => {
    if (!invitationToken) {
      return;
    }

    let cancelled = false;

    async function acceptInvitation() {
      try {
        const response = await apiRequest<AcceptInvitationResponse>('/invitations/accept', {
          method: 'POST',
          body: { token: invitationToken },
        });

        if (cancelled) return;

        const workspaceId = response.membership.workspaceId;

        await apiRequest('/workspaces/switch', {
          method: 'POST',
          body: { workspaceId },
        });

        if (cancelled) return;

        window.location.assign(`/workspaces/${workspaceId}/dashboard`);
      } catch (error) {
        if (cancelled) return;

        setStatus('error');
        setMessage(error instanceof Error ? error.message : 'Unable to accept your workspace invitation.');
      }
    }

    void acceptInvitation();

    return () => {
      cancelled = true;
    };
  }, [invitationToken]);

  return (
    <div className="space-y-4 text-center">
      {status === 'processing' && (
        <>
          <div className="border-primary/20 border-t-primary mx-auto h-10 w-10 animate-spin rounded-full border-4" />

          <h2 className="text-lg font-semibold">Joining your workspace</h2>

          <p className="text-muted-foreground text-sm">{message}</p>
        </>
      )}

      {status === 'success' && (
        <>
          <div className="bg-primary-subtle text-primary mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl">
            ✓
          </div>

          <h2 className="text-lg font-semibold">Email verified</h2>

          <p className="text-muted-foreground text-sm">{message}</p>

          <Link
            href="/sign-in"
            className="bg-primary text-primary-foreground hover:bg-primary-hover inline-flex h-10 items-center justify-center rounded-lg px-5 text-sm font-medium"
          >
            Continue to sign in
          </Link>
        </>
      )}

      {status === 'error' && (
        <>
          <div className="bg-danger/5 text-danger mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl">
            !
          </div>

          <h2 className="text-lg font-semibold">Unable to join workspace</h2>

          <p className="text-muted-foreground text-sm">{message}</p>

          <Link
            href="/sign-in"
            className="border-border hover:bg-surface-muted inline-flex h-10 items-center justify-center rounded-lg border px-5 text-sm font-medium"
          >
            Go to sign in
          </Link>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="text-muted-foreground text-center text-sm">Loading...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
