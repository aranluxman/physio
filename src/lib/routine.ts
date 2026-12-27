/**
 * Routine drafts: the one shape shared by the edit form, the photo reader, the
 * coach and the importer. `cleanDraft` is the only way in, so whatever an AI
 * or a hand-edited file sends, what comes out fits the database rules.
 */
import type { Exercise, FrequencyType, RoutineKind } from './types';

export type HowOften = 'daily' | 'days' | 'weekly' | 'interval' | 'as_needed';

export interface RoutineDraft {
  name: string;
  kind: RoutineKind;
  description: string;
  howOften: HowOften;
  /** ISO weekdays, used when howOften is 'days'. */
  days: number[];
  /** Used when howOften is 'weekly'. */
  timesPerWeek: number;
  /** Upper end of "2-3 times a week". Same as timesPerWeek when there is none. */
  timesPerWeekMax: number;
  /** Used when howOften is 'interval': once every N days. */
  everyDays: number;
  /** Used by daily, days and weekly. */
  timesPerDay: number;
  sets: number | null;
  reps: number | null;
  holdSeconds: number | null;
  loadLbs: number | null;
  /** "HH:MM", local. */
  reminders: string[];
}

export const MAX_REMINDERS = 6;
export const MAX_NAME = 80;

export const EMPTY_DRAFT: RoutineDraft = {
  name: '',
  kind: 'workout',
  description: '',
  howOften: 'daily',
  days: [1, 3, 5],
  timesPerWeek: 2,
  timesPerWeekMax: 2,
  everyDays: 2,
  timesPerDay: 1,
  sets: null,
  reps: null,
  holdSeconds: null,
  loadLbs: null,
  reminders: [],
};

const KINDS: RoutineKind[] = ['workout', 'stretch', 'activity'];
const HOW_OFTEN: HowOften[] = ['daily', 'days', 'weekly', 'interval', 'as_needed'];

function int(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** A dose that was not given stays blank. Zero means "not given" too. */
function dose(value: unknown, max: number): number | null {
  const n = Math.round(Number(value));
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n <= 0) return null;
  return Math.min(max, n);
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return Array.from(value.trim()).slice(0, max).join('');
}

/** "7:5", "07:30:00" -> "07:30"; anything that is not a time -> null. */
export function cleanTime(value: unknown): string | null {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?/.exec(String(value ?? '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Turn anything into a valid draft, or null when it has no name. */
export function cleanDraft(raw: unknown): RoutineDraft | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = text(r.name, MAX_NAME);
  if (!name) return null;

  const days = Array.from(
    new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((d) => d >= 1 && d <= 7 && d % 1 === 0)),
  ).sort((a, b) => a - b);

  let howOften = HOW_OFTEN.includes(r.howOften as HowOften) ? (r.howOften as HowOften) : 'daily';
  // "Certain days" with no days chosen, or all seven, is just every day.
  if (howOften === 'days' && (days.length === 0 || days.length === 7)) howOften = 'daily';

  const timesPerWeek = int(r.timesPerWeek, 1, 7, EMPTY_DRAFT.timesPerWeek);
  const load = Number(r.loadLbs);

  return {
    name,
    kind: KINDS.includes(r.kind as RoutineKind) ? (r.kind as RoutineKind) : 'workout',
    description: text(r.description, 1000),
    howOften,
    days: days.length ? days : EMPTY_DRAFT.days,
    timesPerWeek,
    timesPerWeekMax: Math.max(timesPerWeek, int(r.timesPerWeekMax, 1, 7, timesPerWeek)),
    everyDays: int(r.everyDays, 1, 30, EMPTY_DRAFT.everyDays),
    timesPerDay: int(r.timesPerDay, 1, 12, 1),
    sets: dose(r.sets, 50),
    reps: dose(r.reps, 500),
    holdSeconds: dose(r.holdSeconds, 3600),
    loadLbs: r.loadLbs != null && load > 0 ? Math.min(2000, Math.round(load * 10) / 10) : null,
    reminders: Array.from(
      new Set((Array.isArray(r.reminders) ? r.reminders : []).map(cleanTime).filter((t): t is string => !!t)),
    )
      .sort()
      .slice(0, MAX_REMINDERS),
  };
}

const CATEGORY: Record<RoutineKind, string> = {
  workout: 'Strength',
  stretch: 'Stretch',
  activity: 'Activity',
};

export interface RoutineFields {
  name: string;
  kind: RoutineKind;
  category: string;
  description: string | null;
  frequency: FrequencyType;
  sessions_per_day: number;
  interval_days: number | null;
  weekly_target_min: number | null;
  weekly_target_max: number | null;
  days_of_week: number[] | null;
  reminder_times: string[];
  target_sets: number | null;
  target_reps: number | null;
  hold_seconds: number | null;
  load_lbs: number | null;
}

/** Draft -> the columns to write. `previous` keeps a category we did not change. */
export function draftToFields(draft: RoutineDraft, previous?: Exercise): RoutineFields {
  const d = cleanDraft(draft);
  if (!d) throw new Error('Give it a name first.');
  const repeats = d.howOften === 'daily' || d.howOften === 'days';
  const frequency: FrequencyType =
    d.howOften === 'weekly'
      ? 'times_per_week'
      : d.howOften === 'interval'
        ? 'every_n_days'
        : d.howOften === 'as_needed'
          ? 'as_needed'
          : d.timesPerDay > 1
            ? 'times_per_day'
            : 'daily';
  return {
    name: d.name,
    kind: d.kind,
    category: previous && previous.kind === d.kind ? previous.category : CATEGORY[d.kind],
    description: d.description || null,
    frequency,
    sessions_per_day: repeats || d.howOften === 'weekly' ? d.timesPerDay : 1,
    interval_days: d.howOften === 'interval' ? d.everyDays : null,
    weekly_target_min: d.howOften === 'weekly' ? d.timesPerWeek : null,
    weekly_target_max: d.howOften === 'weekly' ? d.timesPerWeekMax : null,
    days_of_week: d.howOften === 'days' ? d.days : null,
    reminder_times: d.reminders,
    target_sets: d.sets,
    target_reps: d.reps,
    hold_seconds: d.holdSeconds,
    load_lbs: d.loadLbs,
  };
}

export function exerciseToDraft(e: Exercise): RoutineDraft {
  const howOften: HowOften =
    e.frequency === 'times_per_week'
      ? 'weekly'
      : e.frequency === 'every_n_days'
        ? 'interval'
        : e.frequency === 'as_needed'
          ? 'as_needed'
          : e.days_of_week?.length
            ? 'days'
            : 'daily';
  const min = e.weekly_target_min ?? EMPTY_DRAFT.timesPerWeek;
  return {
    name: e.name,
    kind: e.kind,
    description: e.description ?? '',
    howOften,
    days: e.days_of_week?.length ? e.days_of_week : EMPTY_DRAFT.days,
    timesPerWeek: min,
    timesPerWeekMax: e.weekly_target_max ?? min,
    everyDays: e.interval_days ?? EMPTY_DRAFT.everyDays,
    timesPerDay: e.sessions_per_day,
    sets: e.target_sets,
    reps: e.target_reps,
    holdSeconds: e.hold_seconds,
    loadLbs: e.load_lbs === null ? null : Number(e.load_lbs),
    reminders: (e.reminder_times ?? []).map(cleanTime).filter((t): t is string => !!t),
  };
}

/** A draft shown before it is saved needs the same labels as a saved routine. */
export function draftToPreview(draft: RoutineDraft): Exercise {
  return {
    ...draftToFields(draft),
    id: 'preview',
    user_id: '',
    is_active: true,
    paused_on: null,
    archived_at: null,
    display_order: 0,
  };
}
