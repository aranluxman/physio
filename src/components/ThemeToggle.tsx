'use client';

import { useTheme, type ThemePreference } from '@/hooks/useTheme';
import { MonitorIcon, MoonIcon, SunIcon } from './icons';

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof SunIcon }[] = [
  { value: 'light', label: 'Light', Icon: SunIcon },
  { value: 'dark', label: 'Dark', Icon: MoonIcon },
  { value: 'system', label: 'System', Icon: MonitorIcon },
];

/** Three-way segmented control, for Settings. */
export function ThemeSegmented({ className = '' }: { className?: string }) {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className={`grid grid-cols-3 gap-1 rounded-2xl bg-ink/[0.06] p-1 ${className}`}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(value)}
            className={`focus-ring flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-2
              text-[14px] font-semibold transition ${
                active
                  ? 'bg-surface text-ink shadow-card dark:bg-ink/[0.16]'
                  : 'text-muted hover:text-ink'
              }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
