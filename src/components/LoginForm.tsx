'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { isGoogleEnabled } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { ErrorNote } from './ui/Controls';
import { GoogleIcon, LogoMark } from './icons';

type Step = 'email' | 'sent' | 'password';

export function LoginForm() {
  const { sendSignInEmail, verifyCode, signInWithGoogle, signInWithPassword, linkError } = useAuth();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    void isGoogleEnabled().then(setGoogle);
  }, []);
  useEffect(() => {
    if (linkError) setError(linkError);
  }, [linkError]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const go = (next: Step) => {
    setStep(next);
    setError(null);
    setCode('');
  };

  const sendEmail = (event?: FormEvent) => {
    event?.preventDefault();
    void run(async () => {
      await sendSignInEmail(email.trim());
      setStep('sent');
      setCode('');
    });
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[25rem] flex-col px-5 py-8">
      <main className="flex flex-1 flex-col justify-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-[17px] bg-accent text-accent-fg">
          <LogoMark className="h-8 w-8" />
        </span>

        {step === 'sent' ? (
          <>
            <h1 className="page-title mt-5">Check your email</h1>
            <p className="mt-2 text-[16px] leading-relaxed text-muted">
              We sent a sign-in link to <span className="font-medium text-ink">{email.trim()}</span>. Tap it, or
              type the code from the same email here.
            </p>
            <form
              className="mt-6 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => verifyCode(email.trim(), code));
              }}
            >
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-medium text-ink">Code</span>
                <input
                  className="input text-center text-2xl font-semibold tabular-nums tracking-[0.3em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  minLength={6}
                />
              </label>
              <ErrorNote>{error}</ErrorNote>
              <button type="submit" className="btn-primary w-full" disabled={busy || code.length < 6}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <div className="mt-2 flex justify-between">
              <button type="button" className="btn-ghost -ml-4" onClick={() => go('email')}>
                Change email
              </button>
              <button type="button" className="btn-ghost -mr-4" disabled={busy} onClick={() => sendEmail()}>
                Send it again
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="page-title mt-5">My First Physio</h1>
            <p className="mt-2 text-[16px] leading-relaxed text-muted">
              Turn your physio&rsquo;s exercise sheet into a daily checklist, get reminded, and send them your
              progress.
            </p>

            {google && step === 'email' && (
              <>
                <button
                  type="button"
                  className="btn-secondary mt-7 w-full"
                  disabled={busy}
                  onClick={() => void run(signInWithGoogle)}
                >
                  <GoogleIcon className="h-[18px] w-[18px]" />
                  Continue with Google
                </button>
                <div className="mt-5 flex items-center gap-3 text-[13px] text-muted" aria-hidden="true">
                  <span className="h-px flex-1 bg-line" />
                  or
                  <span className="h-px flex-1 bg-line" />
                </div>
              </>
            )}

            <form
              className={`space-y-3 ${google && step === 'email' ? 'mt-4' : 'mt-7'}`}
              onSubmit={(e) => {
                if (step === 'email') return sendEmail(e);
                e.preventDefault();
                void run(() => signInWithPassword(email.trim(), password));
              }}
            >
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-medium text-ink">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  className="input"
                  value={email}
                  placeholder="you@example.com"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {step === 'password' && (
                <label className="block">
                  <span className="mb-1.5 block text-[15px] font-medium text-ink">Password</span>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    className="input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}
              <ErrorNote>{error}</ErrorNote>
              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy ? 'One moment…' : step === 'email' ? 'Email me a sign-in link' : 'Sign in'}
              </button>
            </form>
            <p className="mt-3 text-[14px] text-muted">
              {step === 'email' ? 'New here? The same link makes your account.' : 'Forgot it? Use the email link.'}
            </p>
            <button
              type="button"
              className="btn-ghost -ml-4 mt-1 self-start"
              onClick={() => go(step === 'email' ? 'password' : 'email')}
            >
              {step === 'email' ? 'I have a password' : 'Use an email link instead'}
            </button>
          </>
        )}
      </main>
      <footer className="pt-6 text-[13px] text-muted">
        Only you can see what you log.{' '}
        <Link href="/privacy/" className="font-medium text-ink underline underline-offset-2">
          Privacy
        </Link>
      </footer>
    </div>
  );
}
