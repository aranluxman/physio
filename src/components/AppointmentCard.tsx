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
        <h2 className="section-title">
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

  if (!appointment || isPast) {
    return (
      <section className="card flex flex-wrap items-center justify-between gap-x-3 gap-y-2 p-4 pl-5">
        <div>
          <h2 className="section-title">Next appointment</h2>
          <p className="text-[14px] text-muted">
            {appointment
              ? `Last one was ${formatDateTime(appointment.scheduled_at, appointment.timezone)}.`
              : 'Not booked yet.'}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
          <CalendarIcon className="h-[18px] w-[18px]" />
          Add it
        </button>
      </section>
    );
  }

  return (
    <section className="card flex items-start justify-between gap-3 p-5 pr-3">
      <div className="min-w-0">
        <h2 className="section-title">
          {countdown ? `Next appointment ${inWords(countdown)}` : 'Next appointment'}
        </h2>
        <p className="mt-1 text-[15px] text-ink">
          {formatDateTime(appointment.scheduled_at, appointment.timezone)}
        </p>
        {appointment.location && <p className="text-[15px] text-muted">{appointment.location}</p>}
        {appointment.notes && <p className="mt-2 text-[15px] text-muted">{appointment.notes}</p>}
      </div>
      <button
        type="button"
        className="btn-ghost -mt-2 !w-11 shrink-0 !px-0"
        onClick={() => setEditing(true)}
        aria-label="Edit appointment"
      >
        <PencilIcon className="h-[18px] w-[18px]" />
      </button>
    </section>
  );
}

function inWords({ days, hours, minutes }: { days: number; hours: number; minutes: number }) {
  if (days > 0) return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  if (hours > 0) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `in ${minutes} min`;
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
        <span className="mb-1.5 block text-[15px] font-medium text-ink">Date and time</span>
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
        <span className="mb-1.5 block text-[15px] font-medium text-ink">
          Location <span className="font-normal text-muted">(optional)</span>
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
