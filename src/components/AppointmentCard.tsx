'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Appointment } from '@/lib/types';
import type { AppointmentInput } from '@/hooks/usePhysio';
import { countdownTo, deviceTimeZone, formatDateTime, toDateTimeLocalValue } from '@/lib/date';
import { errorMessage } from '@/lib/errors';
import { CalendarIcon, PencilIcon } from './icons';

interface Props {
  appointment: Appointment | null;
  onSave: (appt: AppointmentInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function AppointmentCard({ appointment, onSave, onDelete }: Props) {
  // Tick once a minute so the countdown stays honest on a page left open.
  const [now, setNow] = useState<Date | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // `now` is null on the very first render so the server-rendered HTML and the
  // first client render match; the countdown fills in a tick later.
  const countdown = appointment && now ? countdownTo(appointment.scheduled_at, now) : null;
  const isPast = countdown?.isPast ?? false;
  // A past appointment is history: booking the next one adds a row instead of
  // overwriting it. An upcoming one is edited in place.
  const editable = appointment && !isPast ? appointment : null;

  if (editing) {
    return (
      <section className="card p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-faint">
          {editable ? 'Edit appointment' : 'Next appointment'}
        </h2>
        <AppointmentForm
          initial={editable}
          onCancel={() => setEditing(false)}
          onSave={async (input) => {
            await onSave({ ...input, id: editable?.id });
            setEditing(false);
          }}
          onDelete={
            editable
              ? async () => {
                  await onDelete(editable.id);
                  setEditing(false);
                }
              : undefined
          }
        />
      </section>
    );
  }

  if (!appointment) {
    return (
      <section className="card p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-faint">
          Next appointment
        </h2>
        <p className="mt-2 text-sm text-muted">No appointment scheduled.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => setEditing(true)}>
          <CalendarIcon className="h-4 w-4" />
          Add appointment
        </button>
      </section>
    );
  }

  const soon = countdown ? !isPast && countdown.days <= 7 : false;

  return (
    <section
      className={`card overflow-hidden ${soon ? 'border-accent/40 ring-1 ring-accent/20' : ''}`}
    >
      <div className="flex items-start justify-between gap-3 bg-accent px-5 py-3.5 text-accent-fg dark:bg-accent-soft dark:text-accent-soft-fg">
        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-accent-fg/75 dark:text-accent-soft-fg/75">
            {isPast ? 'Last appointment' : 'Next appointment'}
          </h2>
          <p className="mt-1 text-lg font-semibold">{appointment.title}</p>
        </div>
        {!isPast && (
          <button
            type="button"
            className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
            onClick={() => setEditing(true)}
            aria-label="Edit appointment"
          >
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-5 py-4">
        <p className="text-base font-semibold text-ink">
          {formatDateTime(appointment.scheduled_at, appointment.timezone)}
        </p>
        {appointment.location && (
          <p className="mt-1 text-sm text-muted">{appointment.location}</p>
        )}

        {countdown && (
          <div className="mt-4">
            {isPast ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-muted">
                  This appointment has passed. Book the next one?
                </p>
                <button type="button" className="btn-primary" onClick={() => setEditing(true)}>
                  <CalendarIcon className="h-4 w-4" />
                  Set next appointment
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <CountUnit value={countdown.days} label={countdown.days === 1 ? 'day' : 'days'} />
                <CountUnit value={countdown.hours} label="hrs" />
                <CountUnit value={countdown.minutes} label="min" />
              </div>
            )}
          </div>
        )}

        {appointment.notes && (
          <p className="mt-4 border-t border-line pt-3.5 text-sm text-muted">
            {appointment.notes}
          </p>
        )}
      </div>
    </section>
  );
}

function AppointmentForm({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Appointment | null;
  onSave: (appt: AppointmentInput) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [when, setWhen] = useState(initial ? toDateTimeLocalValue(initial.scheduled_at) : '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // datetime-local is wall-clock time on this device; Date() reads it as local.
    const date = when ? new Date(when) : null;
    if (!date || Number.isNaN(date.getTime())) {
      setError('Pick a date and time.');
      return;
    }
    void run(() =>
      onSave({
        scheduled_at: date.toISOString(),
        timezone: deviceTimeZone(),
        location: location.trim() || null,
      }),
    );
  };

  return (
    <form onSubmit={submit} className="mt-3.5 space-y-3">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">Date and time</span>
        <input
          type="datetime-local"
          className="input"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          required
          autoFocus
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">
          Location <span className="font-normal text-faint">(optional)</span>
        </span>
        <input
          type="text"
          className="input"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Clinic name or address"
        />
      </label>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {onDelete && (
          <button
            type="button"
            className="btn-ghost ml-auto text-danger hover:text-danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Remove this appointment?')) void run(onDelete);
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

function CountUnit({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex-1 rounded-xl bg-panel px-3 py-2.5 text-center">
      <div className="text-2xl font-bold tabular-nums text-ink">{value}</div>
      <div className="text-[11px] font-medium uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}
