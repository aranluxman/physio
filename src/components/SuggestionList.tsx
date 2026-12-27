'use client';

import { useState } from 'react';
import type { SuggestedRoutine } from '@/lib/ai';
import { draftToPreview, type RoutineDraft } from '@/lib/routine';
import { dosageLabel, scheduleLabel } from '@/lib/schedule';
import { usePhysio } from '@/hooks/usePhysio';
import { CategoryIcon } from './CategoryIcon';
import { RoutineForm } from './RoutineForm';
import { CheckIcon, ChevronDownIcon } from './icons';

export interface Pick extends SuggestedRoutine {
  on: boolean;
}

export const toPicks = (list: SuggestedRoutine[]): Pick[] => list.map((s) => ({ ...s, on: true }));
export const picked = (picks: Pick[]): RoutineDraft[] => picks.filter((p) => p.on).map((p) => p.draft);

/** What the AI read, each one checkable and fixable before anything is saved. */
export function SuggestionList({ picks, onChange }: { picks: Pick[]; onChange: (picks: Pick[]) => void }) {
  const { exercises } = usePhysio();
  const [open, setOpen] = useState<number | null>(null);
  const update = (i: number, patch: Partial<Pick>) =>
    onChange(picks.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  return (
    <ul className="space-y-2.5">
      {picks.map((pick, i) => {
        const { draft } = pick;
        const named = draft.name.trim() !== '';
        const preview = draftToPreview(named ? draft : { ...draft, name: 'Untitled' });
        const existing = exercises.some(
          (e) => !e.archived_at && e.name.trim().toLowerCase() === draft.name.trim().toLowerCase(),
        );
        return (
          <li key={i} className="card overflow-hidden">
            <div className="flex items-center gap-3 p-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={pick.on}
                aria-label={`Include ${draft.name}`}
                onClick={() => update(i, { on: !pick.on })}
                className="focus-ring -m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${
                    pick.on ? 'border-accent bg-accent text-accent-fg' : 'border-faint/50'
                  }`}
                >
                  {pick.on && <CheckIcon className="h-3.5 w-3.5" />}
                </span>
              </button>
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? null : i)}
                className={`focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition ${pick.on ? '' : 'opacity-50'}`}
              >
                <CategoryIcon category={preview.category} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{draft.name || 'Needs a name'}</span>
                  <span className="block text-[13px] text-muted">
                    {dosageLabel(preview)} · {scheduleLabel(preview)}
                  </span>
                  {existing && (
                    <span className="mt-0.5 block text-[13px] text-info">Updates the one you already have</span>
                  )}
                  {pick.scheduleGuessed && (
                    <span className="mt-0.5 block text-[13px] text-warn">It didn&rsquo;t say how often. Check this.</span>
                  )}
                </span>
                <ChevronDownIcon
                  className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open === i ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
            {open === i && (
              <div className="border-t border-line p-4">
                <RoutineForm
                  draft={draft}
                  onChange={(next) => update(i, { draft: next, scheduleGuessed: pick.scheduleGuessed && next.howOften === draft.howOften && next.timesPerDay === draft.timesPerDay })}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
