'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { usePhysio } from '@/hooks/usePhysio';
import { usePush } from '@/hooks/usePush';
import { errorMessage } from '@/lib/errors';
import { BODY_AREAS, GOALS, MIN_AGE, ageBand } from '@/lib/onboarding';
import type { Profile } from '@/lib/types';
import { ErrorNote, Segmented } from './ui/Controls';
import { DeleteAccount } from './DeleteAccount';
import { InstallHint } from './PushCard';
import { RoutineSheet } from './RoutineSheet';
import { UploadSheet } from './UploadSheet';
import { BellIcon, CheckIcon, ChevronLeftIcon, PencilIcon, PlusIcon } from './icons';

const STEPS = ['about', 'injury', 'goals', 'purpose', 'physio', 'routine'] as const;
type Step = (typeof STEPS)[number];

/**
 * A few questions, one per screen. Runs once for a new account; pass `onClose`
 * to reuse it from Settings for changing the answers later.
 */
export function Onboarding({ onClose }: { onClose?: () => void }) {
  const { user, updateProfile, signOut } = useAuth();
  const { profile, exercises, saveProfile } = usePhysio();
  const push = usePush();
  const editing = Boolean(onClose);

  const [step, setStep] = useState<Step>('about');
  const [name, setName] = useState((user?.user_metadata?.display_name ?? user?.user_metadata?.full_name ?? '') as string);
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<NonNullable<Profile['sex']> | null>(profile?.sex ?? null);
  const [areas, setAreas] = useState<string[]>(profile?.injured_areas ?? []);
  const [detail, setDetail] = useState(profile?.injury_detail ?? '');
  const [goals, setGoals] = useState<string[]>(profile?.goals ?? []);
  const [purpose, setPurpose] = useState(profile?.purpose ?? '');
  const [physioName, setPhysioName] = useState(profile?.physio_name ?? '');
  const [physioEmail, setPhysioEmail] = useState(profile?.physio_email ?? '');
  const [tooYoung, setTooYoung] = useState(false);
  const [sheet, setSheet] = useState<'upload' | 'manual' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const live = exercises.filter((e) => !e.archived_at);
  // The last step is only for people with nothing on their list yet.
  const [steps] = useState<readonly Step[]>(() =>
    editing || live.length > 0 ? STEPS.filter((s) => s !== 'routine') : STEPS,
  );
  const index = steps.indexOf(step);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // A new question: read it out, and start from the top.
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  const save = async (finished: boolean) => {
    await updateProfile({ display_name: name.trim() || null });
    await saveProfile({
      sex,
      ...(age ? { age_band: ageBand(Number(age)) } : {}),
      injured_areas: areas,
      injury_detail: detail.trim() || null,
      goals,
      purpose: purpose.trim() || null,
      physio_name: physioName.trim() || null,
      physio_email: physioEmail.trim() || null,
      ...(finished && !profile?.onboarded_at ? { onboarded_at: new Date().toISOString() } : {}),
    });
  };

  const next = async () => {
    setError(null);
    if (step === 'about') {
      if (!name.trim()) return setError('What should we call you?');
      if (!editing || age) {
        const n = Number(age);
        if (!age || !Number.isInteger(n) || n < 1 || n > 120) return setError('Type your age as a number.');
        if (n < MIN_AGE) return setTooYoung(true);
      }
    }
    if (step === 'physio' && physioEmail.trim() && !/^\S+@\S+\.\S+$/.test(physioEmail.trim())) {
      return setError('That email looks off. Check it, or leave it blank.');
    }
    const last = index === steps.length - 1;
    if (!last && step !== 'physio') return setStep(steps[index + 1]);

    setBusy(true);
    try {
      await save(last);
      if (!last) setStep(steps[index + 1]);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (tooYoung) {
    return (
      <Frame>
        <h1 className="page-title">You need to be {MIN_AGE} or older</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-muted">
          My First Physio isn&rsquo;t for people under {MIN_AGE} yet. We haven&rsquo;t saved your answers. A parent or
          your physio can help you keep track for now.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => void signOut()}>
            Sign out
          </button>
          <DeleteAccount />
        </div>
      </Frame>
    );
  }

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const title = (text: string, hint?: string) => (
    <div className="mb-6">
      <h1 ref={heading} tabIndex={-1} className="page-title outline-none">
        {text}
      </h1>
      {hint && <p className="mt-2 text-[16px] leading-relaxed text-muted">{hint}</p>}
    </div>
  );

  return (
    <Frame
      top={
        <div className="flex h-11 items-center gap-3">
          {index > 0 ? (
            <button
              type="button"
              aria-label="Back"
              className="focus-ring -ml-3 flex h-11 w-11 items-center justify-center rounded-full text-ink active:scale-95"
              onClick={() => {
                setError(null);
                setStep(steps[index - 1]);
              }}
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </button>
          ) : null}
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={index + 1}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
          <button
            type="button"
            className="btn-ghost -mr-3 !px-3 !text-[14px]"
            onClick={() => (onClose ? onClose() : void signOut())}
          >
            {onClose ? 'Cancel' : 'Sign out'}
          </button>
        </div>
      }
      footer={
        <div className="space-y-3">
          <ErrorNote>{error}</ErrorNote>
          {step !== 'routine' ? (
            <button type="submit" form="onboarding" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Saving…' : index === steps.length - 1 ? (editing ? 'Save' : 'Finish') : 'Continue'}
            </button>
          ) : (
            <button
              type="submit"
              form="onboarding"
              className={live.length ? 'btn-primary w-full' : 'btn-ghost w-full'}
              disabled={busy}
            >
              {busy ? 'Saving…' : live.length ? 'Go to my plan' : 'Skip for now'}
            </button>
          )}
        </div>
      }
    >
      <form
        id="onboarding"
        noValidate
        key={step}
        className="animate-rise-in"
        onSubmit={(e) => {
          e.preventDefault();
          void next();
        }}
      >
        {step === 'about' && (
          <>
            {title(editing ? 'About you' : 'Let’s set this up for you', editing ? undefined : 'About a minute. You can change any of it later.')}
            <div className="space-y-5">
              <Field label="First name">
                <input className="input" value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label={editing ? 'Age (only if it changed)' : 'Age'}>
                <input
                  className="input max-w-[7rem] tabular-nums"
                  inputMode="numeric"
                  maxLength={3}
                  value={age}
                  onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              <div>
                <p className="mb-1.5 text-[15px] font-medium text-ink">Are you male or female?</p>
                <Segmented
                  label="Male or female"
                  value={sex ?? ('' as 'male')}
                  options={[
                    { value: 'male', label: 'Male' },
                    { value: 'female', label: 'Female' },
                    { value: 'unspecified', label: 'Rather not say' },
                  ]}
                  onChange={setSex}
                />
              </div>
            </div>
            {!editing && (
              <p className="mt-6 text-[13px] leading-relaxed text-muted">
                By continuing you agree to how we handle your information in the{' '}
                <Link href="/privacy/" className="font-medium text-ink underline underline-offset-2">
                  privacy page
                </Link>
                . This app helps you follow your physio&rsquo;s plan. It doesn&rsquo;t replace them.
              </p>
            )}
          </>
        )}

        {step === 'injury' && (
          <>
            {title('What’s injured?', 'Pick as many as you like, or none.')}
            <Choices options={BODY_AREAS} chosen={areas} onToggle={(v) => toggle(areas, setAreas, v)} label="Injured areas" />
            <div className="mt-6">
              <Field label="What happened?" optional>
                <textarea
                  className="input min-h-[96px] resize-y"
                  value={detail}
                  maxLength={1000}
                  placeholder="Pinching at the front of my hip since track season."
                  onChange={(e) => setDetail(e.target.value)}
                />
              </Field>
            </div>
          </>
        )}

        {step === 'goals' && (
          <>
            {title('What are your goals?', 'Pick the ones that matter to you.')}
            <Choices options={GOALS} chosen={goals} onToggle={(v) => toggle(goals, setGoals, v)} label="Goals" />
          </>
        )}

        {step === 'purpose' && (
          <>
            {title('What’s the\u00a0point of all this?', 'Finish the sentence. We’ll show it on the days you don’t feel like it.')}
            <Field label="I’m doing this so I can…">
              <input
                className="input"
                value={purpose}
                maxLength={120}
                placeholder="run the 400m again by spring"
                onChange={(e) => setPurpose(e.target.value)}
              />
            </Field>
          </>
        )}

        {step === 'physio' && (
          <>
            {title('Who’s your physio?', 'We use this when you send them a report. Leave it blank if you don’t have one.')}
            <div className="space-y-5">
              <Field label="Name" optional>
                <input className="input" value={physioName} maxLength={120} onChange={(e) => setPhysioName(e.target.value)} />
              </Field>
              <Field label="Email" optional>
                <input
                  className="input"
                  type="email"
                  inputMode="email"
                  value={physioEmail}
                  maxLength={254}
                  onChange={(e) => setPhysioEmail(e.target.value)}
                />
              </Field>
            </div>
          </>
        )}

        {step === 'routine' && (
          <>
            {title(
              live.length ? 'Nice. Your plan is in.' : 'Now add your routine',
              live.length ? undefined : 'Take a photo of the sheet your physio gave you, and we’ll turn it into a checklist.',
            )}
            {live.length > 0 ? (
              <>
                <ul className="card divide-y divide-line">
                  {live.slice(0, 8).map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-[15px] font-medium text-ink">
                      <CheckIcon className="h-4 w-4 shrink-0 text-ok" />
                      {e.name}
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn-ghost mt-2 w-full" onClick={() => setSheet('upload')}>
                  <PlusIcon className="h-4 w-4" />
                  Add more
                </button>
                <div className="card mt-6 p-4">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    <BellIcon className="h-5 w-5 text-accent" />
                    Want a reminder?
                  </p>
                  {push.state === 'needs-install' ? (
                    <InstallHint />
                  ) : push.state === 'on' ? (
                    <p className="mt-1 text-[15px] text-muted">You&rsquo;re set. We&rsquo;ll nudge you at 7 PM if something is left.</p>
                  ) : push.state === 'blocked' || push.state === 'unsupported' ? (
                    <p className="mt-1 text-[15px] text-muted">
                      {push.state === 'blocked'
                        ? 'Notifications are blocked for this site. You can allow them in your browser settings.'
                        : 'This browser can’t show notifications. Try Chrome, Edge, or Safari.'}
                    </p>
                  ) : (
                    <>
                      <p className="mt-1 text-[15px] text-muted">One nudge at 7 PM, only if something is left. Change the time in Settings.</p>
                      <button type="button" className="btn-secondary mt-3" disabled={push.busy} onClick={() => void push.enable()}>
                        {push.busy ? 'Turning on…' : 'Turn on reminders'}
                      </button>
                      {push.error && <p className="mt-2 text-[14px] text-danger">{push.error}</p>}
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-2.5">
                <button type="button" className="btn-primary !min-h-[56px] w-full !text-[17px]" onClick={() => setSheet('upload')}>
                  <PlusIcon className="h-5 w-5" />
                  Upload your routine
                </button>
                <button type="button" className="btn-secondary w-full" onClick={() => setSheet('manual')}>
                  <PencilIcon className="h-[18px] w-[18px]" />
                  Add one by hand
                </button>
              </div>
            )}
          </>
        )}
      </form>
      {sheet === 'upload' && <UploadSheet onClose={() => setSheet(null)} onManual={() => setSheet('manual')} />}
      {sheet === 'manual' && <RoutineSheet onClose={() => setSheet(null)} />}
    </Frame>
  );
}

function Frame({ top, footer, children }: { top?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-[max(1rem,env(safe-area-inset-top,0px))]">
      {top}
      <main className="flex-1 py-8">{children}</main>
      {footer && (
        <div className="sticky bottom-0 bg-gradient-to-t from-canvas via-canvas to-canvas/0 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] pt-6">
          {footer}
        </div>
      )}
    </div>
  );
}

function Field({ label, optional, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-medium text-ink">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </span>
      {children}
    </label>
  );
}

function Choices({
  options,
  chosen,
  onToggle,
  label,
}: {
  options: string[];
  chosen: string[];
  onToggle: (value: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={chosen.includes(o)} className="choice" onClick={() => onToggle(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}
