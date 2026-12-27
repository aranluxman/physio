'use client';

import { useMemo, useState } from 'react';
import { usePhysio } from '@/hooks/usePhysio';
import { Heatmap, type HeatmapDay } from '@/components/Heatmap';
import { StatTile } from '@/components/StatTile';
import { PainChart, type PainPoint } from '@/components/PainChart';
import { ReportSheet } from '@/components/ReportSheet';
import { DataCard } from '@/components/DataCard';
import { ShareIcon } from '@/components/icons';
import { addDays, daysBetween, formatShortDate } from '@/lib/date';
import { dayCompletion } from '@/lib/schedule';
import { profileStats } from '@/lib/stats';

const MAX_WINDOW_DAYS = 84; // twelve weeks reads well as a grid
const MIN_WINDOW_DAYS = 21; // ...but twelve weeks of blanks reads as broken

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export default function HistoryPage() {
  const { exercises, logs, skips, today } = usePhysio();
  const [reporting, setReporting] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // Scale the window to how long there has been something to show, or a new
  // account gets twelve weeks of empty squares.
  const windowDays = useMemo(() => {
    const earliest = logs.reduce<string>((min, l) => (l.completed_on < min ? l.completed_on : min), today);
    return Math.max(MIN_WINDOW_DAYS, Math.min(MAX_WINDOW_DAYS, daysBetween(earliest, today) + 7));
  }, [logs, today]);
  const from = addDays(today, -(windowDays - 1));

  const grid = useMemo<HeatmapDay[]>(
    () =>
      Array.from({ length: windowDays }, (_, i) => {
        const iso = addDays(from, i);
        return { iso, ...dayCompletion(exercises, logs, iso, skips) };
      }),
    [exercises, logs, skips, from, windowDays],
  );
  const stats = useMemo(() => profileStats(exercises, logs, today, skips), [exercises, logs, today, skips]);

  const pain = useMemo<PainPoint[]>(() => {
    const byDay = new Map<string, number[]>();
    for (const l of logs) {
      if (l.pain_level === null || l.completed_on < from) continue;
      byDay.set(l.completed_on, [...(byDay.get(l.completed_on) ?? []), l.pain_level]);
    }
    return Array.from(byDay, ([iso, v]) => ({ iso, value: v.reduce((a, b) => a + b, 0) / v.length })).sort(
      (a, b) => (a.iso < b.iso ? -1 : 1),
    );
  }, [logs, from]);

  const notes = useMemo(
    () => logs.filter((l) => l.notes?.trim()).sort((a, b) => (a.completed_on < b.completed_on ? 1 : -1)),
    [logs],
  );
  const nameOf = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  const scheduled = grid.filter((d) => d.required > 0 && (d.iso !== today || d.completed >= d.required));
  const full = scheduled.filter((d) => d.completed >= d.required).length;

  if (logs.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="page-title">History</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          Nothing logged yet. Tick something off on Today and your progress shows up here, ready to send to your
          physio.
        </p>
        <DataCard />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">History</h1>
        <button type="button" className="btn-primary" onClick={() => setReporting(true)}>
          <ShareIcon className="h-[18px] w-[18px]" />
          Send to my physio
        </button>
      </header>

      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        <StatTile label="Streak" value={days(stats.currentStreak)} hint={`Best: ${days(stats.longestStreak)}`} />
        <StatTile label="Full days" value={scheduled.length ? `${full} of ${scheduled.length}` : '–'} hint={`Last ${windowDays} days`} />
        <StatTile label="Sessions" value={stats.totalSessions} hint="Last 4 months" />
        <StatTile
          label="Average pain"
          value={stats.averagePain === null ? '–' : `${stats.averagePain}/10`}
          hint={stats.averagePain === null ? 'None logged' : 'Last 4 months'}
        />
      </div>

      <section className="card p-5">
        <h2 className="section-title mb-3">What you got done</h2>
        <Heatmap days={grid} today={today} />
      </section>

      <section className="card p-5">
        <h2 className="section-title mb-3">Average pain by day</h2>
        {pain.length > 1 ? (
          <PainChart points={pain} from={from} to={today} />
        ) : (
          <p className="text-[15px] text-muted">
            Log pain on at least two days and the trend shows up here. After you tick something off on Today, tap its
            name to add a number.
          </p>
        )}
      </section>

      {notes.length > 0 && (
        <section className="card p-5">
          <h2 className="section-title mb-1">How it felt</h2>
          <ul className="divide-y divide-line">
            {notes.slice(0, showAll ? 60 : 6).map((l) => (
              <li key={l.id} className="py-3">
                <p className="text-[15px] leading-relaxed text-ink">{l.notes}</p>
                <p className="mt-0.5 text-[13px] text-muted">
                  {formatShortDate(l.completed_on)} · {nameOf.get(l.exercise_id) ?? 'Routine'}
                  {l.pain_level !== null && ` · pain ${l.pain_level}/10`}
                </p>
              </li>
            ))}
          </ul>
          {notes.length > 6 && !showAll && (
            <button type="button" className="btn-ghost -mb-2 -ml-4 !text-accent" onClick={() => setShowAll(true)}>
              Show more
            </button>
          )}
        </section>
      )}

      <DataCard />

      {reporting && <ReportSheet onClose={() => setReporting(false)} />}
    </div>
  );
}
