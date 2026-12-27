/**
 * The scheduling engine: given the prescribed exercises and everything logged
 * so far, work out what is actually due today.
 *
 * Pure functions only — no Supabase, no React — so the rules stay easy to
 * reason about and to test.
 */
import type { DailyPlan, Exercise, LogEntry, PlanItem, PlanStatus, Skip } from './types';
import {
  addDays,
  daysBetween,
  daysLeftInWeek,
  formatShortDate,
  isoWeekday,
  startOfWeek,
  toISODate,
} from './date';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** [1,3,5] -> "Mon, Wed, Fri"; [1,2,3,4,5] -> "Weekdays". */
export function daysLabel(days: number[]): string {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  const key = sorted.join('');
  if (key === '1234567') return 'Every day';
  if (key === '12345') return 'Weekdays';
  if (key === '67') return 'Weekends';
  return sorted.map((d) => DAY_NAMES[d - 1]).join(', ');
}

/** Human-readable dosage, e.g. "3 sets x 8 reps" or "30s hold". */
export function dosageLabel(exercise: Exercise): string {
  const parts: string[] = [];
  if (exercise.target_sets && exercise.target_sets > 1) parts.push(`${exercise.target_sets} sets`);
  if (exercise.target_reps) parts.push(`${exercise.target_reps} reps`);
  if (exercise.hold_seconds) parts.push(`${exercise.hold_seconds}s hold`);
  if (exercise.load_lbs) parts.push(`${Number(exercise.load_lbs)} lbs`);
  return parts.join(' · ') || 'As prescribed';
}

/** Human-readable schedule rule, e.g. "3x per day" or "Mon, Wed, Fri". */
export function scheduleLabel(exercise: Exercise): string {
  const perDay = exercise.sessions_per_day;
  const days = exercise.days_of_week;
  switch (exercise.frequency) {
    case 'daily':
    case 'times_per_day': {
      const times = exercise.frequency === 'times_per_day' && perDay > 1 ? `${perDay}x` : null;
      if (days && days.length > 0 && days.length < 7) {
        return times ? `${daysLabel(days)} · ${times} a day` : daysLabel(days);
      }
      return times ? `${times} per day` : 'Daily';
    }
    case 'every_n_days':
      return exercise.interval_days === 1 ? 'Daily' : `Every ${exercise.interval_days} days`;
    case 'times_per_week': {
      const min = exercise.weekly_target_min ?? 1;
      const max = exercise.weekly_target_max ?? min;
      const label = max > min ? `${min}-${max}x per week` : `${min}x per week`;
      return perDay > 1 ? `${label} · ${perDay}x a day` : label;
    }
    case 'as_needed':
      return 'As needed';
    default:
      // A frequency added to the database but not yet to the app. Say so
      // rather than rendering "undefined".
      return 'Unscheduled';
  }
}

function countOn(logs: LogEntry[], exerciseId: string, iso: string): number {
  return logs.filter((l) => l.exercise_id === exerciseId && l.completed_on === iso).length;
}

/** Most recent day this exercise was logged, on or before `iso`. */
function lastCompletedOnOrBefore(
  logs: LogEntry[],
  exerciseId: string,
  iso: string,
): string | null {
  let latest: string | null = null;
  for (const log of logs) {
    if (log.exercise_id !== exerciseId) continue;
    if (log.completed_on > iso) continue;
    if (latest === null || log.completed_on > latest) latest = log.completed_on;
  }
  return latest;
}

/** Days this week the exercise was done in full, however often it was ticked. */
function countInWeek(logs: LogEntry[], exercise: Exercise, iso: string): number {
  const weekStart = startOfWeek(iso);
  const perDay = new Map<string, number>();
  for (const log of logs) {
    if (log.exercise_id !== exercise.id) continue;
    if (log.completed_on >= weekStart && log.completed_on <= iso) {
      perDay.set(log.completed_on, (perDay.get(log.completed_on) ?? 0) + 1);
    }
  }
  let days = 0;
  perDay.forEach((n) => {
    if (n >= exercise.sessions_per_day) days += 1;
  });
  return days;
}

/** The next chosen weekday strictly after `iso`. */
function nextChosenDay(days: number[], iso: string): string {
  for (let i = 1; i <= 7; i++) {
    const candidate = addDays(iso, i);
    if (days.includes(isoWeekday(candidate))) return candidate;
  }
  return iso;
}

function planForExercise(exercise: Exercise, logs: LogEntry[], today: string): PlanItem {
  const doneToday = countOn(logs, exercise.id, today);
  const base = {
    exercise,
    completedSessions: doneToday,
    scheduleLabel: scheduleLabel(exercise),
    urgent: false,
  };

  switch (exercise.frequency) {
    case 'daily':
    case 'times_per_day': {
      const required = exercise.frequency === 'daily' ? 1 : exercise.sessions_per_day;
      const days = exercise.days_of_week;
      if (days && days.length > 0 && !days.includes(isoWeekday(today))) {
        return {
          ...base,
          requiredSessions: 0,
          status: doneToday > 0 ? 'done' : 'resting',
          statusLabel:
            doneToday > 0
              ? 'Extra session logged'
              : `Rest day · next ${formatShortDate(nextChosenDay(days, today))}`,
        };
      }
      const status: PlanStatus = doneToday >= required ? 'done' : 'due';
      const statusLabel =
        required === 1
          ? doneToday >= 1
            ? 'Done today'
            : 'Due today'
          : `${Math.min(doneToday, required)} of ${required} sessions done today`;
      return { ...base, requiredSessions: required, status, statusLabel };
    }

    case 'every_n_days': {
      const interval = exercise.interval_days ?? 1;
      if (doneToday > 0) {
        return {
          ...base,
          requiredSessions: 1,
          status: 'done',
          statusLabel: `Done today · next due ${formatShortDate(addDays(today, interval))}`,
        };
      }
      const last = lastCompletedOnOrBefore(logs, exercise.id, today);
      if (last === null) {
        return {
          ...base,
          requiredSessions: 1,
          status: 'due',
          statusLabel: 'Due today · not logged yet',
        };
      }
      const elapsed = daysBetween(last, today);
      if (elapsed >= interval) {
        const overdue = elapsed - interval;
        return {
          ...base,
          requiredSessions: 1,
          status: 'due',
          urgent: overdue > 0,
          statusLabel:
            overdue > 0
              ? `Overdue by ${overdue} day${overdue === 1 ? '' : 's'} · last done ${formatShortDate(last)}`
              : `Due today · last done ${formatShortDate(last)}`,
        };
      }
      return {
        ...base,
        requiredSessions: 0,
        status: 'resting',
        statusLabel: `Rest day · next due ${formatShortDate(addDays(last, interval))}`,
      };
    }

    case 'times_per_week': {
      const min = exercise.weekly_target_min ?? 1;
      const max = exercise.weekly_target_max ?? min;
      const doneThisWeek = countInWeek(logs, exercise, today);
      const daysLeft = daysLeftInWeek(today);
      const weekly = { done: doneThisWeek, min, max, daysLeftInWeek: daysLeft };

      const perDay = exercise.sessions_per_day;
      if (doneToday >= perDay) {
        return {
          ...base,
          requiredSessions: perDay,
          status: 'done',
          statusLabel: `Done today · ${doneThisWeek} of ${min} this week`,
          weekly,
        };
      }
      if (doneToday > 0) {
        // Started today, so finish it, whatever the week's count says.
        return {
          ...base,
          requiredSessions: perDay,
          status: 'due',
          statusLabel: `${doneToday} of ${perDay} sessions done today`,
          weekly,
        };
      }
      if (doneThisWeek >= max) {
        return {
          ...base,
          requiredSessions: 0,
          status: 'resting',
          statusLabel: `Weekly target met (${doneThisWeek}/${max}) · resumes Monday`,
          weekly,
        };
      }
      if (doneThisWeek >= min) {
        return {
          ...base,
          requiredSessions: 0,
          status: 'optional',
          statusLabel: `Minimum met (${doneThisWeek}/${min}) · optional bonus session`,
          weekly,
        };
      }
      // Below the minimum: if the sessions still owed match the days left,
      // today is no longer skippable.
      const owed = min - doneThisWeek;
      const urgent = owed >= daysLeft;
      return {
        ...base,
        requiredSessions: perDay,
        status: 'due',
        urgent,
        statusLabel: urgent
          ? `Due today · ${owed} left with ${daysLeft} day${daysLeft === 1 ? '' : 's'} in the week`
          : `Due this week · ${doneThisWeek} of ${min} done`,
        weekly,
      };
    }

    case 'as_needed':
      // Never owed, never overdue — it just sits there ready to be logged.
      return {
        ...base,
        requiredSessions: 0,
        status: doneToday > 0 ? 'done' : 'optional',
        statusLabel:
          doneToday > 0
            ? `Done ${doneToday}${doneToday === 1 ? ' time' : ' times'} today`
            : 'Whenever you need it',
      };

    default:
      // An unknown frequency must not take the whole page down with it.
      return {
        ...base,
        requiredSessions: 0,
        status: 'optional',
        statusLabel: 'No schedule set',
      };
  }
}

const STATUS_RANK: Record<PlanStatus, number> = {
  due: 0,
  optional: 1,
  done: 2,
  resting: 3,
  hidden: 4,
};

/** The local calendar day an instant falls on. */
const dayOf = (timestamp: string) => toISODate(new Date(timestamp));

/**
 * Was this routine on the list on `iso`? A routine added on Friday was not
 * missed on Monday, and one deleted today still counted yesterday. The first
 * log wins over created_at, because imported history predates its row.
 */
function wasOnList(exercise: Exercise, firstLog: string | undefined, iso: string): boolean {
  if (exercise.archived_at && iso >= dayOf(exercise.archived_at)) return false;
  if (!exercise.is_active && !(exercise.paused_on && iso < exercise.paused_on)) return false;
  if (!exercise.created_at) return true;
  const created = dayOf(exercise.created_at);
  const start = firstLog && firstLog < created ? firstLog : created;
  return iso >= start;
}

/** Build today's checklist, ordered: due first, then optional, done, resting. */
export function buildDailyPlan(
  exercises: Exercise[],
  logs: LogEntry[],
  today: string,
  skips: Skip[] = [],
): DailyPlan {
  const firstLog = new Map<string, string>();
  for (const log of logs) {
    const seen = firstLog.get(log.exercise_id);
    if (!seen || log.completed_on < seen) firstLog.set(log.exercise_id, log.completed_on);
  }
  const skipped = new Set(
    skips.filter((s) => s.skipped_on === today).map((s) => s.exercise_id),
  );

  const items = exercises
    .filter((e) => wasOnList(e, firstLog.get(e.id), today))
    .map((e) => {
      const item = planForExercise(e, logs, today);
      // Hiding excuses what is left. Sessions already done still show as done.
      if (!skipped.has(e.id) || item.status === 'done') return item;
      return {
        ...item,
        status: 'hidden' as const,
        requiredSessions: 0,
        urgent: false,
        statusLabel: 'Hidden for today',
      };
    })
    .sort((a, b) => {
      const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (byStatus !== 0) return byStatus;
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      return a.exercise.display_order - b.exercise.display_order;
    });

  let totalRequired = 0;
  let totalCompleted = 0;
  for (const item of items) {
    totalRequired += item.requiredSessions;
    totalCompleted += Math.min(item.completedSessions, item.requiredSessions);
  }

  return {
    items,
    totalRequired,
    totalCompleted,
    percent: totalRequired === 0 ? 100 : Math.round((totalCompleted / totalRequired) * 100),
  };
}

/** Completion percentage for a single past day — used by the history strip. */
export function dayCompletion(
  exercises: Exercise[],
  logs: LogEntry[],
  iso: string,
  skips: Skip[] = [],
): { percent: number; required: number; completed: number } {
  const plan = buildDailyPlan(exercises, logs, iso, skips);
  return {
    percent: plan.percent,
    required: plan.totalRequired,
    completed: plan.totalCompleted,
  };
}
