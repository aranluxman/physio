'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { LoginForm } from './LoginForm';
import { NavBar } from './NavBar';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (!isSupabaseConfigured) return <ConfigNotice />;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent"
          role="status"
          aria-label="Loading"
        />
      </div>
    );
  }

  if (!user) return <LoginForm />;

  return (
    <div className="min-h-screen">
      <NavBar />
      <main className="mx-auto max-w-4xl px-4 pb-28 pt-6 sm:pb-12">{children}</main>
    </div>
  );
}

function ConfigNotice() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5">
      <div className="card p-6">
        <h1 className="text-lg font-bold text-ink">Supabase is not configured</h1>
        <p className="mt-2 text-sm text-muted">
          Set <code className="rounded bg-panel px-1">SUPABASE_URL</code> and{' '}
          <code className="rounded bg-panel px-1">SUPABASE_ANON_KEY</code> in{' '}
          <code className="rounded bg-panel px-1">src/lib/supabase.ts</code>, then rebuild.
        </p>
      </div>
    </div>
  );
}
