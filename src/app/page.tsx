'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePhysio } from '@/hooks/usePhysio';
import { useAuth } from '@/hooks/useAuth';
import { ProgressBar } from '@/components/ProgressBar';
import { ExerciseCard } from '@/components/ExerciseCard';
import { AppointmentCard } from '@/components/AppointmentCard';
import { DayComplete } from '@/components/DayComplete';
import { PushPrompt } from '@/components/PushCard';
import { RoutineSheet } from '@/components/RoutineSheet';
import { UploadSheet } from '@/components/UploadSheet';
import { ErrorNote } from '@/components/ui/Controls';
import { useToast } from '@/components/ui/Toast';
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, PlusIcon } from '@/components/icons';
import { fromISODate } from '@/lib/date';
import { displayName } from '@/lib/user';
import type { Exercise, LogEntry, PlanItem } from '@/lib/types';

export default function TodayPage() {
  const {
    profile, exercises, logs, notes, plan, today, error, busyKeys,
    logSession, unlogSession, annotateToday, setHidden,
    nextAppointment, saveAppointment, deleteAppointment,
  } = usePhysio();
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [adding, setAdding] = useState<'upload' | 'manual' | null>(null);

  const todaysLogs = useMemo(() => {
    const map = new Map<string, LogEntry[]>();
    for (const log of logs) {
      if (log.completed_on !== today) continue;
      map.set(log.exercise_id, [...(map.get(log.exercise_id) ?? []), log]);
    }
    return map;
  }, [logs, today]);

  const by = (...statuses: PlanItem['status'][]) => plan.items.filter((i) => statuses.includes(i.status));
  const due = by('due');
  const optional = by('optional');
  const done = by('done');
  const resting = by('resting');
  const hidden = by('hidden');
  const allDone = plan.totalRequired > 0 && plan.totalCompleted >= plan.totalRequired;
  const hasRoutines = exercises.some((e) => !e.archived_at);
  const pinned = notes.filter((n) => n.is_pinned).slice(0, 2);
  const firstName = displayName(user).split(' ')[0];

  const cards = (items: PlanItem[]) => (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <ExerciseCard
          key={item.exercise.id}
          item={item}
          today={today}
          todaysLogs={todaysLogs.get(item.exercise.id) ?? []}
          busyKeys={busyKeys}
          onToggleSession={(id, index, checked) =>
            void (checked ? unlogSession(id, index) : logSession(id, index))
          }
          onAnnotate={annotateToday}
          onEdit={() => setEditing(item.exercise)}
          onHide={() => {
            const { id, name } = item.exercise;
            void setHidden(id, true);
            toast(`${name} is hidden until tomorrow`, {
              action: { label: 'Undo', run: () => void setHidden(id, false) },
            });
          }}
        />
      ))}
    </ul>
  );

  return (
    <div className="space-y-7">
      <header>
        <p className="text-[15px] text-muted">
          {fromISODate(today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
        <h1 className="page-title mt-0.5">Hi {firstName}</h1>
        {profile?.purpose && (
          <p className="mt-1 text-[15px] text-muted">
            You&rsquo;re doing this so you can {profile.purpose.replace(/[.!]+$/, '')}.
          </p>
        )}
      </header>

      <ErrorNote>{error}</ErrorNote>

      {!hasRoutines ? (
        <section className="card p-6 text-center">
          <h2 className="text-xl font-bold tracking-[-0.018em] text-ink">Add your routine</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-[15px] leading-relaxed text-muted">
            Take a photo of the exercise sheet from your physio and it becomes your daily checklist.
          </p>
          <div className="mx-auto mt-5 max-w-xs space-y-2">
            <button type="button" className="btn-primary w-full" onClick={() => setAdding('upload')}>
              <PlusIcon className="h-5 w-5" />
              Upload your routine
            </button>
            <button type="button" className="btn-ghost w-full" onClick={() => setAdding('manual')}>
              Add one by hand
            </button>
          </div>
        </section>
      ) : allDone ? (
        <DayComplete sessions={plan.totalRequired} />
      ) : (
        <section className="card p-5">
          <ProgressBar percent={plan.percent} completed={plan.totalCompleted} required={plan.totalRequired} />
        </section>
      )}

      {hasRoutines && <PushPrompt />}

      {due.length > 0 && <Section title="To do">{cards(due)}</Section>}
      {optional.length > 0 && <Section title="If you want to">{cards(optional)}</Section>}
      {done.length > 0 && <Section title="Done">{cards(done)}</Section>}

      {(resting.length > 0 || hidden.length > 0) && (
        <details className="group">
          <summary className="focus-ring flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded-xl [&::-webkit-details-marker]:hidden">
            <span className="section-title">Not today</span>
            <span className="text-[15px] tabular-nums text-muted">{resting.length + hidden.length}</span>
            <ChevronDownIcon className="h-4 w-4 text-muted transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="mt-2 space-y-2.5">
            {hidden.length > 0 && (
              <ul className="card divide-y divide-line">
                {hidden.map(({ exercise }) => (
                  <li key={exercise.id} className="flex items-center justify-between gap-3 py-1.5 pl-4 pr-2">
                    <span className="text-[15px] text-muted">{exercise.name}</span>
                    <button type="button" className="btn-ghost !px-3" onClick={() => void setHidden(exercise.id, false)}>
                      <EyeIcon className="h-[18px] w-[18px]" />
                      Show
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {resting.length > 0 && cards(resting)}
          </div>
        </details>
      )}

      {pinned.length > 0 && (
        <Section title="From your physio">
          <Link href="/coach/?tab=notes" className="card focus-ring flex items-center gap-3 p-4">
            <ul className="min-w-0 flex-1 space-y-2">
              {pinned.map((n) => (
                <li key={n.id} className="text-[15px] leading-relaxed text-ink">{n.body}</li>
              ))}
            </ul>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
            <span className="sr-only">See all notes</span>
          </Link>
        </Section>
      )}

      <AppointmentCard appointment={nextAppointment} onSave={saveAppointment} onDelete={deleteAppointment} />

      {editing && <RoutineSheet exercise={editing} onClose={() => setEditing(null)} />}
      {adding === 'upload' && <UploadSheet onClose={() => setAdding(null)} onManual={() => setAdding('manual')} />}
      {adding === 'manual' && <RoutineSheet onClose={() => setAdding(null)} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="section-title mb-2.5">{title}</h2>
      {children}
    </section>
  );
}
