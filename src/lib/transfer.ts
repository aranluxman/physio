/**
 * Export and import. The file is plain JSON so nobody's history is trapped in
 * the app. Importing only ever adds: nothing already here is changed.
 */
import type { Appointment, Exercise, LogEntry, Profile, Skip, TherapistNote } from './types';
import { cleanDraft, draftToFields, exerciseToDraft, type RoutineFields } from './routine';

const APP = 'my-first-physio';
const VERSION = 1;
const MAX_ROUTINES = 300;
const MAX_LOGS = 50_000;
const MAX_NOTES = 2_000;

export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ExportSource {
  profile: Profile | null;
  exercises: Exercise[];
  logs: LogEntry[];
  skips: Skip[];
  notes: TherapistNote[];
  appointments: Appointment[];
}

export function buildExport(source: ExportSource, exportedAt: string) {
  const p = source.profile;
  return {
    app: APP,
    version: VERSION,
    exported_at: exportedAt,
    profile: p && {
      sex: p.sex,
      injured_areas: p.injured_areas,
      injury_detail: p.injury_detail,
      goals: p.goals,
      purpose: p.purpose,
      physio_name: p.physio_name,
      physio_email: p.physio_email,
    },
    routines: source.exercises.map((e) => ({
      ref: e.id,
      ...exerciseToDraft(e),
      paused: !e.is_active,
      deleted: e.archived_at !== null,
    })),
    sessions: source.logs.map((l) => ({
      routine: l.exercise_id,
      date: l.completed_on,
      at: l.completed_at,
      session: l.session_index,
      pain: l.pain_level,
      notes: l.notes,
    })),
    hidden_days: source.skips.map((s) => ({ routine: s.exercise_id, date: s.skipped_on })),
    physio_notes: source.notes.map((n) => ({
      body: n.body,
      category: n.category,
      pinned: n.is_pinned,
      date: n.noted_on,
    })),
    appointments: source.appointments.map((a) => ({
      title: a.title,
      at: a.scheduled_at,
      timezone: a.timezone,
      location: a.location,
      notes: a.notes,
    })),
  };
}

export interface ImportPlan {
  routines: { ref: string; fields: RoutineFields; paused: boolean; deleted: boolean }[];
  sessions: {
    ref: string;
    completed_on: string;
    completed_at: string;
    session_index: number;
    pain_level: number | null;
    notes: string | null;
  }[];
  hiddenDays: { ref: string; skipped_on: string }[];
  notes: { body: string; category: string; is_pinned: boolean; noted_on: string | null }[];
  appointments: {
    title: string;
    scheduled_at: string;
    timezone: string;
    location: string | null;
    notes: string | null;
  }[];
  /** Rows that made no sense and were left out. */
  ignored: number;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

const list = (v: unknown, max: number): Record<string, unknown>[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, max)
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}));

/** A real calendar day: "2026-02-31" matches the pattern but Postgres refuses it. */
function realDate(value: unknown): string | null {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : null;
}

function realInstant(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function realTimeZone(value: unknown): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(value) });
    return String(value);
  } catch {
    return 'America/Toronto';
  }
}

/** Read an export file. Throws a sentence a person can act on. */
export function parseImport(content: string): ImportPlan {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new Error('That file is not a My First Physio export. Pick the .json file you exported.');
  }
  if (!raw || typeof raw !== 'object' || raw.app !== APP) {
    throw new Error('That file is not a My First Physio export. Pick the .json file you exported.');
  }
  if (Number(raw.version) > VERSION) {
    throw new Error('That export is from a newer version of the app. Refresh this page and try again.');
  }

  const plan: ImportPlan = {
    routines: [], sessions: [], hiddenDays: [], notes: [], appointments: [], ignored: 0,
  };
  const refs = new Set<string>();
  const liveNames = new Set<string>();

  for (const r of list(raw.routines, MAX_ROUTINES)) {
    const draft = cleanDraft(r);
    const ref = str(r.ref, 100);
    const deleted = r.deleted === true;
    if (!draft || !ref || refs.has(ref) || (!deleted && liveNames.has(draft.name))) {
      plan.ignored++;
      continue;
    }
    refs.add(ref);
    if (!deleted) liveNames.add(draft.name);
    plan.routines.push({ ref, fields: draftToFields(draft), paused: r.paused === true, deleted });
  }

  const seen = new Set<string>();
  for (const s of list(raw.sessions, MAX_LOGS)) {
    const ref = String(s.routine);
    const date = realDate(s.date);
    const index = Number(s.session ?? 0);
    const key = `${ref}|${date}|${index}`;
    if (!refs.has(ref) || !date || !Number.isInteger(index) || index < 0 || index > 11 || seen.has(key)) {
      plan.ignored++;
      continue;
    }
    seen.add(key);
    const pain = s.pain === null || s.pain === undefined ? null : Number(s.pain);
    plan.sessions.push({
      ref,
      completed_on: date,
      completed_at: realInstant(s.at) ?? `${date}T12:00:00.000Z`,
      session_index: index,
      pain_level: pain !== null && Number.isInteger(pain) && pain >= 0 && pain <= 10 ? pain : null,
      notes: str(s.notes, 2000),
    });
  }

  for (const h of list(raw.hidden_days, MAX_LOGS)) {
    const date = realDate(h.date);
    if (!refs.has(String(h.routine)) || !date) plan.ignored++;
    else plan.hiddenDays.push({ ref: String(h.routine), skipped_on: date });
  }
  for (const n of list(raw.physio_notes, MAX_NOTES)) {
    const body = str(n.body, 4000);
    if (!body) plan.ignored++;
    else
      plan.notes.push({
        body,
        category: str(n.category, 40) ?? 'General',
        is_pinned: n.pinned === true,
        noted_on: realDate(n.date),
      });
  }
  for (const a of list(raw.appointments, MAX_NOTES)) {
    const at = realInstant(a.at);
    if (!at) plan.ignored++;
    else
      plan.appointments.push({
        title: str(a.title, 200) ?? 'Physiotherapy appointment',
        scheduled_at: at,
        timezone: realTimeZone(a.timezone),
        location: str(a.location, 300),
        notes: str(a.notes, 2000),
      });
  }

  if (!plan.routines.length && !plan.notes.length && !plan.appointments.length) {
    throw new Error('There is nothing to import in that file.');
  }
  return plan;
}
