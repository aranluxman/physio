'use client';

import { useEffect, useRef, useState } from 'react';
import { usePhysio } from '@/hooks/usePhysio';
import type { Exercise, RoutineKind } from '@/lib/types';
import { dosageLabel, scheduleLabel } from '@/lib/schedule';
import { formatShortDate, formatTime, toISODate } from '@/lib/date';
import { errorMessage } from '@/lib/errors';
import { CategoryIcon } from '@/components/CategoryIcon';
import { RoutineSheet } from '@/components/RoutineSheet';
import { UploadSheet } from '@/components/UploadSheet';
import { Segmented } from '@/components/ui/Controls';
import { useToast } from '@/components/ui/Toast';
import {
  BellIcon, ChevronDownIcon, EyeIcon, EyeOffIcon, MoreIcon, PauseIcon, PencilIcon, PlayIcon, PlusIcon, TrashIcon,
} from '@/components/icons';

type Filter = 'all' | RoutineKind;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'workout', label: 'Workouts' },
  { value: 'stretch', label: 'Stretches' },
  { value: 'activity', label: 'Activities' },
];

export default function WorkoutsPage() {
  const { exercises, skips, today, restoreRoutine, deleteForever, deleteRoutine, setHidden, setPaused } = usePhysio();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [sheet, setSheet] = useState<'upload' | 'manual' | Exercise | null>(null);

  const matches = (e: Exercise) => filter === 'all' || e.kind === filter;
  const live = exercises.filter((e) => !e.archived_at);
  const running = live.filter((e) => e.is_active && matches(e));
  const paused = live.filter((e) => !e.is_active && matches(e));
  const deleted = exercises
    .filter((e) => e.archived_at)
    .sort((a, b) => (a.archived_at! < b.archived_at! ? 1 : -1));
  const hiddenToday = new Set(skips.filter((s) => s.skipped_on === today).map((s) => s.exercise_id));

  /** Run a change, and say so if it did not work. */
  const attempt = async (action: () => Promise<void>, after?: () => void) => {
    try {
      await action();
      after?.();
    } catch (err) {
      toast(errorMessage(err), { tone: 'error' });
    }
  };

  const row = (e: Exercise) => (
    <RoutineRow
      key={e.id}
      exercise={e}
      hidden={hiddenToday.has(e.id)}
      onEdit={() => setSheet(e)}
      onHide={(hide) => void attempt(() => setHidden(e.id, hide), () => toast(hide ? `${e.name} is hidden until tomorrow` : `${e.name} is back on today`))}
      onPause={(pause) => void attempt(() => setPaused(e.id, pause), () => toast(pause ? `${e.name} is paused` : `${e.name} is back on`))}
      onDelete={() =>
        void attempt(
          () => deleteRoutine(e.id),
          () =>
            toast(`${e.name} deleted`, {
              action: { label: 'Undo', run: () => void attempt(() => restoreRoutine(e.id)) },
            }),
        )
      }
    />
  );

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="page-title">Workouts</h1>
        {live.length > 0 && (
          <button type="button" className="btn-ghost -mr-3 !px-3 !text-accent" onClick={() => setSheet('manual')}>
            <PencilIcon className="h-[18px] w-[18px]" />
            Add by hand
          </button>
        )}
      </header>

      <button type="button" className="btn-primary !min-h-[52px] w-full" onClick={() => setSheet('upload')}>
        <PlusIcon className="h-5 w-5" />
        Upload your routine
      </button>

      {live.length === 0 ? (
        <p className="text-center text-[15px] leading-relaxed text-muted">
          Nothing here yet. Take a photo of your exercise sheet, or{' '}
          <button type="button" className="font-medium text-accent underline underline-offset-2" onClick={() => setSheet('manual')}>
            add one by hand
          </button>
          .
        </p>
      ) : (
        <>
          <Segmented label="Show" value={filter} options={FILTERS} onChange={setFilter} />

          {running.length > 0 && <ul className="card divide-y divide-line">{running.map(row)}</ul>}
          {running.length === 0 && paused.length === 0 && (
            <p className="py-6 text-center text-[15px] text-muted">
              No {FILTERS.find((f) => f.value === filter)!.label.toLowerCase()} on your list.
            </p>
          )}
          {paused.length > 0 && (
            <section>
              <h2 className="section-title mb-2.5">Paused</h2>
              <ul className="card divide-y divide-line">{paused.map(row)}</ul>
            </section>
          )}
        </>
      )}

      {deleted.length > 0 && (
        <details className="group">
          <summary className="focus-ring flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded-xl [&::-webkit-details-marker]:hidden">
            <span className="section-title">Deleted</span>
            <span className="text-[15px] tabular-nums text-muted">{deleted.length}</span>
            <ChevronDownIcon className="h-4 w-4 text-muted transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="mb-2.5 text-[14px] text-muted">
            Kept so your history still shows what you did. Deleting one for good also deletes its history.
          </p>
          <ul className="card divide-y divide-line">
            {deleted.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-1 py-2 pl-4 pr-2">
                <span className="min-w-[8rem] flex-1">
                  <span className="block text-[15px] text-ink">{e.name}</span>
                  <span className="block text-[13px] text-muted">
                    Deleted {formatShortDate(toISODate(new Date(e.archived_at!)))}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn-ghost !px-3 !text-accent"
                  onClick={() => void attempt(() => restoreRoutine(e.id), () => toast(`${e.name} is back`))}
                >
                  Restore
                </button>
                <button
                  type="button"
                  className="btn-ghost !px-3 !text-danger"
                  aria-label={`Delete ${e.name} for good`}
                  onClick={() => {
                    if (window.confirm(`Delete ${e.name} and everything you logged for it? This can't be undone.`)) {
                      void attempt(() => deleteForever(e.id));
                    }
                  }}
                >
                  <TrashIcon className="h-[18px] w-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {sheet === 'upload' && <UploadSheet onClose={() => setSheet(null)} onManual={() => setSheet('manual')} />}
      {sheet === 'manual' && (
        <RoutineSheet start={filter === 'all' ? undefined : { kind: filter }} onClose={() => setSheet(null)} />
      )}
      {sheet && typeof sheet === 'object' && <RoutineSheet exercise={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

function RoutineRow({
  exercise: e,
  hidden,
  onEdit,
  onHide,
  onPause,
  onDelete,
}: {
  exercise: Exercise;
  hidden: boolean;
  onEdit: () => void;
  onHide: (hide: boolean) => void;
  onPause: (pause: boolean) => void;
  onDelete: () => void;
}) {
  const reminders = e.reminder_times ?? [];
  return (
    <li className="flex items-center gap-1 pr-1.5">
      <button
        type="button"
        onClick={onEdit}
        className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3.5 pl-4 text-left"
      >
        <CategoryIcon category={e.category} size="md" className={e.is_active ? '' : 'opacity-50'} />
        <span className="min-w-0 flex-1">
          <span className={`block text-[16px] font-semibold leading-snug ${e.is_active ? 'text-ink' : 'text-muted'}`}>{e.name}</span>
          <span className="block text-[14px] text-muted">
            {scheduleLabel(e)} · {dosageLabel(e)}
          </span>
          {e.is_active && (hidden || reminders.length > 0) && (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-faint">
              {hidden ? (
                <>
                  <EyeOffIcon className="h-3.5 w-3.5" /> Hidden for today
                </>
              ) : (
                <>
                  <BellIcon className="h-3.5 w-3.5" /> {reminders.map(formatTime).join(', ')}
                </>
              )}
            </span>
          )}
        </span>
      </button>
      <RowMenu name={e.name}>
        {(close) => {
          const item = (label: string, Icon: typeof EyeIcon, run: () => void, danger = false) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className={`focus-ring flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium hover:bg-ink/[0.05] ${danger ? 'text-danger' : 'text-ink'}`}
              onClick={() => {
                close();
                run();
              }}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </button>
          );
          return (
            <>
              {item('Edit', PencilIcon, onEdit)}
              {e.is_active && (hidden ? item('Show today', EyeIcon, () => onHide(false)) : item('Hide for today', EyeOffIcon, () => onHide(true)))}
              {e.is_active ? item('Pause', PauseIcon, () => onPause(true)) : item('Start again', PlayIcon, () => onPause(false))}
              {item('Delete', TrashIcon, onDelete, true)}
            </>
          );
        }}
      </RowMenu>
    </li>
  );
}

/** The "…" menu. Opens from its button and closes on a tap anywhere else. */
function RowMenu({ name, children }: { name: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const items = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []);
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Options for ${name}`}
        className="focus-ring flex h-11 w-11 items-center justify-center rounded-full text-muted transition active:scale-90"
        onClick={() => {
          // Near the bottom of the screen, open upwards, clear of the tab bar.
          const rect = button.current?.getBoundingClientRect();
          setUp(!!rect && rect.bottom + 290 > window.innerHeight);
          setOpen((v) => !v);
        }}
      >
        <MoreIcon className="h-5 w-5" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Options for ${name}`}
          className={`glass absolute right-0 z-20 w-52 rounded-2xl p-1.5 ${up ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right'}`}
          style={{ animation: 'pop-in 160ms cubic-bezier(0.32, 0.72, 0, 1)' }}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
