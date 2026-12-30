'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronUp, Loader2, LogOut } from 'lucide-react';

import { authClient } from '@/lib/auth-client';

export function UserMenu() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

  const [isOpen, setIsOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const user = session?.user;
  const name = user?.name || 'Account';
  const email = user?.email || '';
  const initials =
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'U';

  async function handleSignOut() {
    if (isSigningOut) return;

    setError(null);
    setIsSigningOut(true);

    try {
      await authClient.signOut();
      router.replace('/sign-in');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign out.');
      setIsSigningOut(false);
    }
  }

  return (
    <div className="relative border-t border-gray-100 p-3">
      {isOpen && (
        <div className="absolute right-3 bottom-[calc(100%-4px)] left-3 z-50 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => void handleSignOut()}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {isSigningOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
            {isSigningOut ? 'Signing out...' : 'Sign out'}
          </button>

          {error && (
            <p role="alert" className="px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={() => setIsOpen((current) => !current)}
        className="flex w-full items-center gap-3 rounded-lg bg-gray-50 p-3 text-left transition hover:bg-gray-100"
      >
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
          {isPending ? '...' : initials}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">{isPending ? 'Loading account...' : name}</p>
          <p className="truncate text-xs text-gray-500">{email || 'Account'}</p>
        </div>

        <ChevronUp className={`size-4 shrink-0 text-gray-400 transition-transform ${isOpen ? '' : 'rotate-180'}`} />
      </button>
    </div>
  );
}
