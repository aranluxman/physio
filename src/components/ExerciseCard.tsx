'use client';

import { useEffect, useState } from 'react';
import type { LogEntry, PlanItem } from '@/lib/types';
import { dosageLabel } from '@/lib/schedule';
import { SessionToggle } from './SessionToggle';
import { CategoryIcon } from './CategoryIcon';
import { ChevronDownIcon, EyeOffIcon, PencilIcon } from './icons';

interface Props {
  item: PlanItem;
  todaysLogs: LogEntry[];
  busyKeys: Set<string>;
  today: string;
  onToggleSession: (exerciseId: string, sessionIndex: number, checked: boolean) => void;
  onAnnotate: (exerciseId: string, painLevel: number | null, note: string | null) => void;
  onHide: () => void;
  onEdit: () => void;
}

/** Only worth a line of its own when it says more than the tick box does. */
const OBVIOUS = new Set(['Due today', 'Done today', 'Due today · not logged yet', 'Hidden for today']);

export function ExerciseCard({ item, todaysLogs, busyKeys, today, onToggleSession, onAnnotate, onHide, onEdit }: Props) {
  const { exercise, status } = item;
  const [expanded, setExpanded] = useState(false);

  // Rest-day and weekly-target-met exercises still get one tick box, so an
  // extra session can always be logged if you feel good.
  const doneIndexes = new Set(todaysLogs.map((l) => l.session_index));
  const slots = Math.max(item.requiredSessions, 1, ...Array.from(doneIndexes, (i) => i + 1));
  const latest = [...todaysLogs].sort((a, b) => b.session_index - a.session_index)[0];

  const [pain, setPain] = useState<number | null>(latest?.pain_level ?? null);
  const [note, setNote] = useState(latest?.notes ?? '');

  const latestId = latest?.id ?? null;
  useEffect(() => {
    setPain(latest?.pain_level ?? null);
    setNote(latest?.notes ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestId]);

  const complete = status === 'done';
  const wide = slots > 1;

  const toggles = (
    <div className={`flex flex-wrap gap-2 ${wide ? 'mt-3 pl-11' : ''}`}>
      {Array.from({ length: slots }, (_, i) => (
        <SessionToggle
          key={i}
          index={i}
          total={slots}
          checked={doneIndexes.has(i)}
          busy={busyKeys.has(`${exercise.id}:${today}:${i}`)}
          exerciseName={exercise.name}
          onToggle={() => onToggleSession(exercise.id, i, doneIndexes.has(i))}
        />
      ))}
    </div>
  );

  return (
    <li className="card p-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={`details-${exercise.id}`}
          className="focus-ring -m-1.5 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1.5 text-left"
        >
          <CategoryIcon category={exercise.category} size="sm" className="self-start" />
          <span className="min-w-0 flex-1">
            <span className={`block text-[16px] font-semibold leading-snug ${complete ? 'text-muted' : 'text-ink'}`}>
              {exercise.name}
              <ChevronDownIcon
                className={`ml-1 inline h-3.5 w-3.5 text-faint transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
              />
            </span>
            <span className="block text-[14px] text-muted">{dosageLabel(exercise)}</span>
            {!OBVIOUS.has(item.statusLabel) && (
              <span className={`mt-0.5 block text-[13px] ${item.urgent && status === 'due' ? 'font-medium text-warn' : 'text-faint'}`}>
                {item.statusLabel}
              </span>
            )}
            {latest?.pain_level != null && (
              <span className="mt-0.5 block text-[13px] text-faint">Pain {latest.pain_level}/10</span>
            )}
          </span>
        </button>
        {!wide && toggles}
      </div>
      {wide && toggles}

      {expanded && (
        <div id={`details-${exercise.id}`} className="animate-rise-in mt-4 space-y-5 border-t border-line pt-4">
          {exercise.description && (
            <p className="text-[15px] leading-relaxed text-muted">{exercise.description}</p>
          )}

          {todaysLogs.length > 0 ? (
            <div className="space-y-4">
              <fieldset>
                <legend className="text-[15px] font-medium text-ink">Any pain?</legend>
                <div className="mt-2 grid grid-cols-6 gap-1.5 sm:grid-cols-11">
                  {Array.from({ length: 11 }, (_, level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setPain(pain === level ? null : level)}
                      aria-pressed={pain === level}
                      aria-label={`Pain level ${level} out of 10`}
                      className={`focus-ring h-11 rounded-xl text-[15px] font-semibold tabular-nums transition duration-100 active:scale-90 ${
                        pain === level ? 'bg-ink text-canvas' : 'bg-panel text-muted hover:text-ink'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[13px] text-muted">0 is none, 10 is the worst.</p>
              </fieldset>
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor={`note-${exercise.id}`}>
                  How did it feel?
                </label>
                <textarea
                  id={`note-${exercise.id}`}
                  value={note}
                  maxLength={2000}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Easier than last week."
                  className="input mt-1.5 resize-y"
                />
              </div>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  onAnnotate(exercise.id, pain, note.trim() || null);
                  setExpanded(false);
                }}
              >
                Save
              </button>
            </div>
          ) : (
            <p className="text-[14px] text-muted">Tick it off first, then you can log pain and how it felt.</p>
          )}

          <div className="-mb-2 -ml-3 flex flex-wrap gap-1">
            {status !== 'done' && status !== 'hidden' && (
              <button type="button" className="btn-ghost !px-3" onClick={onHide}>
                <EyeOffIcon className="h-[18px] w-[18px]" />
                Hide for today
              </button>
            )}
            <button type="button" className="btn-ghost !px-3" onClick={onEdit}>
              <PencilIcon className="h-[18px] w-[18px]" />
              Edit
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
