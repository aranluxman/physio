'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { usePhysio } from '@/hooks/usePhysio';
import { displayName } from '@/lib/user';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/components/Avatar';
import { DeleteAccount } from '@/components/DeleteAccount';
import { Onboarding } from '@/components/Onboarding';
import { PushCard } from '@/components/PushCard';
import { ThemeSegmented } from '@/components/ThemeToggle';
import { ErrorNote, Switch } from '@/components/ui/Controls';
import { useToast } from '@/components/ui/Toast';
import { LogOutIcon } from '@/components/icons';

const SEX = { male: 'Male', female: 'Female', unspecified: 'Rather not say' } as const;

export default function SettingsPage() {
  const { user, signOut, updatePassword } = useAuth();
  const { profile, saveProfile } = usePhysio();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const name = displayName(user);

  if (editing) {
    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-canvas">
        <Onboarding onClose={() => setEditing(false)} />
      </div>
    );
  }

  const facts: [string, string | null | undefined][] = [
    ['Male or female', profile?.sex && SEX[profile.sex]],
    ['Injured', profile?.injured_areas.join(', ')],
    ['Goals', profile?.goals.join(', ')],
    ['The point', profile?.purpose],
    ['Physio', [profile?.physio_name, profile?.physio_email].filter(Boolean).join(', ')],
  ];

  const failed = (err: unknown) => toast(errorMessage(err), { tone: 'error' });

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-4">
        <Avatar name={name} seed={user?.id} size="lg" className="!h-16 !w-16 !text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="page-title truncate">{name}</h1>
          <p className="truncate text-[15px] text-muted">{user?.email}</p>
        </div>
      </header>

      <section className="card p-5" aria-labelledby="about-you">
        <div className="flex items-center justify-between gap-3">
          <h2 id="about-you" className="section-title">About you</h2>
          <button type="button" className="btn-ghost -my-2 -mr-3 !px-3 !text-accent" onClick={() => setEditing(true)}>
            Change
          </button>
        </div>
        <dl className="mt-2 divide-y divide-line">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 py-2.5 text-[15px]">
              <dt className="shrink-0 text-muted">{label}</dt>
              <dd className="min-w-0 break-words text-right text-ink">{value || 'Not set'}</dd>
            </div>
          ))}
        </dl>
      </section>

      <PushCard />

      <section className="card p-5" aria-labelledby="ai">
        <h2 id="ai" className="section-title mb-2">AI</h2>
        <Switch
          label="Use AI features"
          hint="Reads your photos, runs the coach and writes report summaries. Sends that information to OpenAI."
          checked={Boolean(profile?.ai_consent_at)}
          onChange={(on) => void saveProfile({ ai_consent_at: on ? new Date().toISOString() : null }).catch(failed)}
        />
      </section>

      <section className="card p-5" aria-labelledby="look">
        <h2 id="look" className="section-title mb-3">Appearance</h2>
        <ThemeSegmented />
      </section>

      <section className="card p-5" aria-labelledby="account">
        <h2 id="account" className="section-title">Account</h2>
        <PasswordForm onSave={updatePassword} />
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button
            type="button"
            className="btn-secondary"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOut().catch((err) => {
                setLeaving(false);
                failed(err);
              });
            }}
          >
            <LogOutIcon className="h-[18px] w-[18px]" />
            {leaving ? 'Signing out…' : 'Sign out'}
          </button>
          <DeleteAccount />
        </div>
      </section>

      <p className="text-center text-[14px] text-muted">
        <Link href="/privacy/" className="font-medium text-ink underline underline-offset-2">
          Privacy
        </Link>
      </p>
    </div>
  );
}

/** Optional: the email link always works, a password is only a shortcut. */
function PasswordForm({ onSave }: { onSave: (password: string) => Promise<void> }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(password);
      setPassword('');
      toast('Password saved');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details>
      <summary className="focus-ring inline-flex min-h-[44px] cursor-pointer list-none items-center rounded-lg text-[15px] font-medium text-accent [&::-webkit-details-marker]:hidden">
        Set a password
      </summary>
      <form onSubmit={(e) => void submit(e)} className="space-y-3 pb-1">
        <label className="block">
          <span className="mb-1.5 block text-[14px] text-muted">
            At least 8 characters. You can still sign in with an email link.
          </span>
          <input
            type="password"
            className="input"
            aria-label="New password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" className="btn-secondary" disabled={busy || password.length < 8}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
      </form>
    </details>
  );
}
