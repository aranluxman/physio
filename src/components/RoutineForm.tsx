'use client';

import { useId, type ReactNode } from 'react';
import { MAX_NAME, MAX_REMINDERS, type HowOften, type RoutineDraft } from '@/lib/routine';
import type { RoutineKind } from '@/lib/types';
import { Segmented, Stepper } from './ui/Controls';
import { CloseIcon, PlusIcon } from './icons';

export const KIND_OPTIONS: { value: RoutineKind; label: string }[] = [
  { value: 'workout', label: 'Workout' },
  { value: 'stretch', label: 'Stretch' },
  { value: 'activity', label: 'Activity' },
];

const HOW_OFTEN: { value: HowOften; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'days', label: 'Certain days' },
  { value: 'weekly', label: 'Times a week' },
  { value: 'interval', label: 'Every few days' },
  { value: 'as_needed', label: 'When I need it' },
];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Every field of a routine. Used to add, to edit, and to fix what AI read. */
export function RoutineForm({
  draft,
  onChange,
  autoFocus = false,
}: {
  draft: RoutineDraft;
  onChange: (draft: RoutineDraft) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const set = <K extends keyof RoutineDraft>(key: K, value: RoutineDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const addReminder = () => {
    const last = draft.reminders[draft.reminders.length - 1];
    const next = last ? `${String((Number(last.slice(0, 2)) + 4) % 24).padStart(2, '0')}${last.slice(2)}` : '08:00';
    if (!draft.reminders.includes(next)) set('reminders', [...draft.reminders, next]);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <label htmlFor={`${id}-name`} className="mb-1.5 block text-[15px] font-medium text-ink">
            Name
          </label>
          <input
            id={`${id}-name`}
            className="input"
            value={draft.name}
            maxLength={MAX_NAME}
            placeholder="Glute bridge"
            autoFocus={autoFocus}
            onChange={(e) => set('name', e.target.value)}
          />
        </div>
        <Segmented label="Type" value={draft.kind} options={KIND_OPTIONS} onChange={(k) => set('kind', k)} />
      </div>

      <Group title="How often">
        <div role="radiogroup" aria-label="How often" className="flex flex-wrap gap-2">
          {HOW_OFTEN.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={draft.howOften === o.value}
              className="choice"
              onClick={() => set('howOften', o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>

        {draft.howOften === 'days' && (
          <div role="group" aria-label="Days" className="grid grid-cols-7 gap-1.5">
            {DAYS.map((day, i) => {
              const n = i + 1;
              const on = draft.days.includes(n);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  aria-label={day}
                  className="choice !px-0"
                  onClick={() => {
                    const next = on ? draft.days.filter((d) => d !== n) : [...draft.days, n].sort();
                    // The last day stays on: "certain days" needs at least one.
                    if (next.length) set('days', next);
                  }}
                >
                  {day.slice(0, 1)}
                </button>
              );
            })}
          </div>
        )}
        {draft.howOften === 'weekly' && (
          <Stepper
            label="Times a week"
            value={draft.timesPerWeek}
            min={1}
            max={7}
            onChange={(n) => onChange({ ...draft, timesPerWeek: n, timesPerWeekMax: Math.max(n, n + draft.timesPerWeekMax - draft.timesPerWeek > 7 ? 7 : n + draft.timesPerWeekMax - draft.timesPerWeek) })}
          />
        )}
        {draft.howOften === 'interval' && (
          <Stepper label="Days between" value={draft.everyDays} min={1} max={30} onChange={(n) => set('everyDays', n)} />
        )}
        {(draft.howOften === 'daily' || draft.howOften === 'days' || draft.howOften === 'weekly') && (
          <Stepper label="Times a day" value={draft.timesPerDay} min={1} max={12} onChange={(n) => set('timesPerDay', n)} />
        )}
      </Group>

      <Group title="How much" hint="Leave blank if your physio didn't say.">
        <div className="grid grid-cols-2 gap-3 min-[400px]:grid-cols-4">
          <NumberField label="Sets" value={draft.sets} onChange={(n) => set('sets', n)} />
          <NumberField label="Reps" value={draft.reps} onChange={(n) => set('reps', n)} />
          <NumberField label="Hold (sec)" value={draft.holdSeconds} onChange={(n) => set('holdSeconds', n)} />
          <NumberField label="Weight (lb)" decimal value={draft.loadLbs} onChange={(n) => set('loadLbs', n)} />
        </div>
      </Group>

      {draft.howOften !== 'as_needed' && (
        <Group title="Reminders" hint="We'll buzz you at these times, only if it isn't done yet.">
          <div className="flex flex-wrap gap-2">
            {draft.reminders.map((time, i) => (
              <span key={i} className="flex items-center rounded-xl bg-surface ring-1 ring-line">
                <input
                  type="time"
                  aria-label={`Reminder ${i + 1}`}
                  className="min-h-[44px] rounded-l-xl bg-transparent pl-3 text-base text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  value={time}
                  onChange={(e) =>
                    e.target.value && set('reminders', draft.reminders.map((t, j) => (j === i ? e.target.value : t)))
                  }
                />
                <button
                  type="button"
                  aria-label={`Remove reminder ${i + 1}`}
                  className="focus-ring flex h-11 w-10 items-center justify-center rounded-r-xl text-muted active:scale-90"
                  onClick={() => set('reminders', draft.reminders.filter((_, j) => j !== i))}
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </span>
            ))}
            {draft.reminders.length < MAX_REMINDERS && (
              <button type="button" className="choice" onClick={addReminder}>
                <PlusIcon className="h-4 w-4" />
                Add a time
              </button>
            )}
          </div>
        </Group>
      )}

      <div>
        <label htmlFor={`${id}-how`} className="mb-1.5 block text-[15px] font-medium text-ink">
          How to do it <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id={`${id}-how`}
          className="input min-h-[88px] resize-y"
          value={draft.description}
          maxLength={1000}
          placeholder="Feet flat, squeeze at the top, lower slowly."
          onChange={(e) => set('description', e.target.value)}
        />
      </div>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-[15px] font-medium text-ink">{title}</legend>
      {hint && <p className="!mt-0 text-[13px] text-muted">{hint}</p>}
      {children}
    </fieldset>
  );
}

function NumberField({
  label,
  value,
  decimal = false,
  onChange,
}: {
  label: string;
  value: number | null;
  decimal?: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-muted">{label}</span>
      <input
        type="number"
        inputMode={decimal ? 'decimal' : 'numeric'}
        min={0}
        step={decimal ? 0.5 : 1}
        className="input tabular-nums"
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => onChange(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))}
      />
    </label>
  );
}
