'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { unsubscribeThisDevice } from '@/lib/push';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  /** Email a sign-in link and code. Creates the account the first time. */
  sendSignInEmail: (email: string) => Promise<void>;
  /** Finish signing in with the code from that email. */
  verifyCode: (email: string, code: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  /** Why the link that brought them here did not work, if it did not. */
  linkError: string | null;
  signOut: () => Promise<void>;
  /** Save profile fields onto the Supabase user's metadata. */
  updateProfile: (patch: Record<string, unknown>) => Promise<void>;
  /** Change the account password. Supabase requires an active session. */
  updatePassword: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    // A dead link comes back as #error=…&error_code=otp_expired.
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    if (hash.get('error') || query.get('error')) {
      const code = hash.get('error_code') ?? query.get('error_code');
      setLinkError(
        code === 'otp_expired'
          ? 'That link has expired or was already used. Get a new one below.'
          : 'That sign-in did not go through. Try again below.',
      );
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    const supabase = getSupabase();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const sendSignInEmail = useCallback(async (email: string) => {
    const { error } = await getSupabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }, []);

  const verifyCode = useCallback(async (email: string, token: string) => {
    const { error } = await getSupabase().auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  }, []);

  const updateProfile = useCallback(async (patch: Record<string, unknown>) => {
    const { data, error } = await getSupabase().auth.updateUser({ data: patch });
    if (error) throw error;
    // updateUser does not always emit an auth event, so fold the fresh user in
    // by hand or the UI keeps showing the old name.
    if (data.user) {
      setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
    }
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await getSupabase().auth.updateUser({ password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    // Stop this device getting the last person's reminders.
    await unsubscribeThisDevice().catch(() => {});
    // 'local' signs out here only, not on their other devices.
    const { error } = await getSupabase().auth.signOut({ scope: 'local' });
    if (error) throw error;
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      signInWithPassword,
      sendSignInEmail,
      verifyCode,
      signInWithGoogle,
      linkError,
      signOut,
      updateProfile,
      updatePassword,
    }),
    [
      session,
      loading,
      signInWithPassword,
      sendSignInEmail,
      verifyCode,
      signInWithGoogle,
      linkError,
      signOut,
      updateProfile,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
