'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { PhysioProvider, usePhysio } from '@/hooks/usePhysio';
import { LoginForm } from './LoginForm';
import { NavBar } from './NavBar';
import { Onboarding } from './Onboarding';
import { ToastProvider } from './ui/Toast';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  // Anyone may read this, signed in or not.
  if (pathname.replace(/\/$/, '') === '/privacy') return <>{children}</>;
  if (loading) return <Splash />;
  if (!user) return <LoginForm />;

  return (
    // Keyed, so nothing of one person's data survives into the next sign-in.
    <PhysioProvider key={user.id}>
      <ToastProvider>
        <SignedIn>{children}</SignedIn>
      </ToastProvider>
    </PhysioProvider>
  );
}

function SignedIn({ children }: { children: ReactNode }) {
  const { profile, ready, error, refresh } = usePhysio();
  const { signOut } = useAuth();

  if (!ready) {
    if (!error) return <Splash />;
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 text-center">
        <h1 className="text-xl font-bold text-ink">We couldn&rsquo;t load your plan</h1>
        <p className="mt-2 text-[15px] text-muted">{error}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => void refresh()}>
            Try again
          </button>
          <button type="button" className="btn-ghost" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (!profile?.onboarded_at) return <Onboarding />;

  return (
    <div className="min-h-dvh">
      <NavBar />
      <main className="mx-auto max-w-3xl px-4 pb-32 pt-5 sm:pb-16 sm:pt-8">{children}</main>
    </div>
  );
}

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent"
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}
