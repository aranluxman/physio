'use client';

import { useEffect, useState } from 'react';
import { usePush } from '@/hooks/usePush';
import { usePhysio } from '@/hooks/usePhysio';
import { errorMessage } from '@/lib/errors';
import { cleanTime } from '@/lib/routine';
import { useToast } from './ui/Toast';
import { ErrorNote, Switch } from './ui/Controls';
import { BellIcon, CloseIcon } from './icons';

/** iPhones only allow notifications from the Home Screen. */
export function InstallHint() {
  return (
    <div className="mt-1 text-[15px] leading-relaxed text-muted">
      <p>iPhones need one extra step before they allow reminders:</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>In Safari, tap the Share button.</li>
        <li>Choose <span className="font-medium text-ink">Add to Home Screen</span>.</li>
        <li>Open My First Physio from your Home Screen, sign in with the code from your email, and turn on reminders.</li>
      </ol>
    </div>
  );
}

/** Everything about reminders, for Settings. */
export function PushCard() {
  const { state, busy, error, enable, disable, test } = usePush();
  const { profile, saveProfile } = usePhysio();
  const toast = useToast();
  const [testing, setTesting] = useState(false);
  const daily = cleanTime(profile?.daily_reminder);

  const setDaily = (time: string | null) =>
    void saveProfile({ daily_reminder: time }).catch((err) => toast(errorMessage(err), { tone: 'error' }));

  const sendTest = async () => {
    setTesting(true);
    try {
      const sent = await test();
      toast(sent ? 'Sent. It should pop up in a few seconds.' : 'It did not reach this device. Turn reminders off and on again.', {
        tone: sent ? 'plain' : 'error',
      });
    } catch (err) {
      toast(errorMessage(err), { tone: 'error' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="card p-5" aria-labelledby="reminders">
      <h2 id="reminders" className="section-title mb-2">Reminders</h2>
      {state === 'needs-install' && <InstallHint />}
      {state === 'unsupported' && (
        <p className="text-[15px] text-muted">This browser can&rsquo;t show notifications. Try Chrome, Edge or Safari.</p>
      )}
      {state === 'blocked' && (
        <p className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-[14px] text-warn-soft-fg">
          Notifications are blocked for this site. Allow them in your browser&rsquo;s site settings, then reload.
        </p>
      )}
      {(state === 'off' || state === 'on' || state === 'checking') && (
        <Switch
          label="Reminders on this device"
          hint="Turn them on separately on each phone or laptop."
          checked={state === 'on'}
          disabled={busy || state === 'checking'}
          onChange={(on) => void (on ? enable() : disable())}
        />
      )}
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-3 border-t border-line pt-3">
        <Switch
          label="Evening nudge"
          hint="Once a day, only if something is left."
          checked={daily !== null}
          onChange={(on) => setDaily(on ? '19:00' : null)}
        />
        {daily !== null && (
          <label className="mt-2 flex items-center justify-between gap-3 text-[15px] text-ink">
            Time
            <input
              type="time"
              className="input !w-auto"
              value={daily}
              onChange={(e) => e.target.value && setDaily(e.target.value)}
            />
          </label>
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        To be reminded about one routine at its own time, open it in Workouts.
      </p>
      {state === 'on' && (
        <button type="button" className="btn-secondary mt-4" disabled={testing} onClick={() => void sendTest()}>
          {testing ? 'Sending…' : 'Send a test'}
        </button>
      )}
    </section>
  );
}

const DISMISSED = 'physio-reminder-prompt-dismissed';

/** A one-time offer on Today, for people who skipped it during setup. */
export function PushPrompt() {
  const { state, busy, error, enable } = usePush();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => setDismissed(localStorage.getItem(DISMISSED) === '1'), []);

  if (dismissed || (state !== 'off' && state !== 'needs-install')) return null;
  return (
    <section className="card relative p-4 pr-12" aria-label="Reminders">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <BellIcon className="h-5 w-5 text-accent" />
        Want a reminder when it&rsquo;s time?
      </p>
      {state === 'needs-install' ? (
        <InstallHint />
      ) : (
        <button type="button" className="btn-primary mt-3" disabled={busy} onClick={() => void enable()}>
          {busy ? 'Turning on…' : 'Turn on reminders'}
        </button>
      )}
      {error && <p className="mt-2 text-[14px] text-danger">{error}</p>}
      <button
        type="button"
        aria-label="No thanks"
        className="focus-ring absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-muted active:scale-90"
        onClick={() => {
          localStorage.setItem(DISMISSED, '1');
          setDismissed(true);
        }}
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </section>
  );
}
