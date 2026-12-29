'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { authClient } from '@/lib/auth-client';
import { apiRequest } from '@/lib/api-client';

type InvitationResponse = {
  invitation: {
    email: string;
    role: 'ADMIN' | 'MEMBER';
    workspace: {
      id: string;
      name: string;
    };
  };
};

type EmailAvailabilityResponse = {
  available: boolean;
};

export function SignUpForm() {
  const searchParams = useSearchParams();
  const invitationToken = searchParams.get('invitationToken');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingInvitation, setIsCheckingInvitation] = useState(Boolean(invitationToken));
  const [verificationSent, setVerificationSent] = useState(false);
  const [isDuplicateEmail, setIsDuplicateEmail] = useState(false);

  useEffect(() => {
    if (!invitationToken) {
      setIsCheckingInvitation(false);
      return;
    }

    let cancelled = false;

    async function loadInvitation() {
      try {
        const response = await apiRequest<InvitationResponse>(`/invitations/${encodeURIComponent(invitationToken!)}`);

        if (!cancelled) {
          setEmail(response.invitation.email);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'This invitation is invalid or expired.');
        }
      } finally {
        if (!cancelled) {
          setIsCheckingInvitation(false);
        }
      }
    }

    void loadInvitation();

    return () => {
      cancelled = true;
    };
  }, [invitationToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsDuplicateEmail(false);
    setIsLoading(true);

    try {
      // Check whether the email is already registered before signup.
      const availabilityResponse = await fetch('/api/v1/auth/check-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim() }),
      });

      if (!availabilityResponse.ok) {
        throw new Error('Unable to verify email availability. Please try again.');
      }

      const availability = (await availabilityResponse.json()) as EmailAvailabilityResponse;

      if (!availability.available) {
        setIsDuplicateEmail(true);
        setError('An account with this email is already registered.');
        return;
      }

      // Continue with Better Auth only when the email is available.
      const callbackURL = invitationToken
        ? `/verify-email?invitationToken=${encodeURIComponent(invitationToken)}`
        : '/verify-email';

      const result = await authClient.signUp.email({
        name,
        email: email.trim(),
        password,
        callbackURL,
      });

      if (result.error) {
        throw new Error(result.error.message || 'Unable to create account.');
      }

      setVerificationSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setIsLoading(false);
    }
  }

  if (verificationSent) {
    const signInUrl = invitationToken ? `/sign-in?invitationToken=${encodeURIComponent(invitationToken)}` : '/sign-in';

    return (
      <div className="space-y-4 text-center">
        <div className="bg-primary-subtle text-primary mx-auto flex h-12 w-12 items-center justify-center rounded-full">
          <span className="text-xl">✓</span>
        </div>

        <h2 className="text-foreground text-lg font-semibold">Check your email</h2>

        <p className="text-muted-foreground text-sm leading-6">
          We've sent a verification link to <span className="text-foreground font-medium">{email}</span>. Open the email
          and follow the link to verify your account.
        </p>

        <p className="text-muted-foreground text-xs">The verification link expires in one hour.</p>

        <Link href={signInUrl} className="text-primary hover:text-primary-hover inline-block text-sm font-medium">
          Back to sign in
        </Link>
      </div>
    );
  }

  const signInUrl = invitationToken ? `/sign-in?invitationToken=${encodeURIComponent(invitationToken)}` : '/sign-in';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {invitationToken && (
        <div className="border-primary/20 bg-primary/5 rounded-lg border p-3 text-sm">
          You've been invited to join a workspace. Use the invited email address to create your account.
        </div>
      )}

      <div>
        <label htmlFor="name" className="text-foreground mb-1.5 block text-sm font-medium">
          Full name
        </label>

        <input
          id="name"
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Your name"
          className="border-input bg-surface focus:border-ring focus:ring-ring/20 h-11 w-full rounded-lg border px-3 text-sm transition outline-none focus:ring-2"
        />
      </div>

      <div>
        <label htmlFor="email" className="text-foreground mb-1.5 block text-sm font-medium">
          Email address
        </label>

        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          readOnly={Boolean(invitationToken)}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="border-input bg-surface focus:border-ring focus:ring-ring/20 h-11 w-full rounded-lg border px-3 text-sm transition outline-none read-only:opacity-70 focus:ring-2"
        />

        {invitationToken && (
          <p className="text-muted-foreground mt-1 text-xs">This email must match your workspace invitation.</p>
        )}
      </div>

      <div>
        <label htmlFor="password" className="text-foreground mb-1.5 block text-sm font-medium">
          Password
        </label>

        <input
          id="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="At least 8 characters"
          className="border-input bg-surface focus:border-ring focus:ring-ring/20 h-11 w-full rounded-lg border px-3 text-sm transition outline-none focus:ring-2"
        />
      </div>

      {error && (
        <div role="alert" className="border-danger/20 bg-danger/5 text-danger rounded-lg border px-3 py-2.5 text-sm">
          <p>{error}</p>

          {isDuplicateEmail && (
            <Link href={signInUrl} className="mt-2 inline-block font-semibold underline">
              Sign in to your existing account
            </Link>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isLoading || isCheckingInvitation || Boolean(invitationToken && !email)}
        className="bg-primary text-primary-foreground hover:bg-primary-hover flex h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isCheckingInvitation ? 'Checking invitation...' : isLoading ? 'Creating account...' : 'Create account'}
      </button>
    </form>
  );
}
