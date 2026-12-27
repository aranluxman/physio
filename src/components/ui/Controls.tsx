'use client';

import type { ReactNode } from 'react';

/** Pick exactly one. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-ink/[0.06] p-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`focus-ring min-h-[40px] rounded-xl px-1 text-[14px] font-semibold transition duration-100 active:scale-[0.97] ${
            value === o.value ? 'bg-surface text-ink shadow-card dark:bg-ink/[0.16]' : 'text-muted hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A small number with minus and plus, sized for thumbs. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  const button =
    'focus-ring flex h-11 w-11 items-center justify-center rounded-xl text-xl font-medium text-ink transition active:scale-90 disabled:text-faint/60';
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[15px] font-medium text-ink">{label}</span>
      <div className="flex items-center rounded-2xl bg-surface ring-1 ring-line" role="group" aria-label={label}>
        <button type="button" className={button} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label}: fewer`}>
          −
        </button>
        <span className="min-w-[3.25rem] text-center text-[15px] font-semibold tabular-nums text-ink" aria-live="polite">
          {value}
          {suffix}
        </span>
        <button type="button" className={button} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label}: more`}>
          +
        </button>
      </div>
    </div>
  );
}

/** An on/off row. */
export function Switch({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="focus-ring -mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-xl px-2 py-1.5 text-left disabled:opacity-60"
    >
      <span>
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${checked ? 'bg-accent' : 'bg-ink/20'}`}
      >
        <span
          className={`absolute left-[2px] top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-raised transition-transform duration-200 ${checked ? 'translate-x-5' : ''}`}
        />
      </span>
    </button>
  );
}

/** Tells the person what went wrong, next to where it did. */
export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger-soft-fg">
      {children}
    </p>
  );
}
