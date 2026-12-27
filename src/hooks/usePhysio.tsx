'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { addDays, todayISO } from '@/lib/date';
import { buildDailyPlan } from '@/lib/schedule';
import { draftToFields, type RoutineDraft } from '@/lib/routine';
import { buildExport, type ImportPlan } from '@/lib/transfer';
import type { Appointment, Exercise, LogEntry, Profile, Skip, TherapistNote } from '@/lib/types';
import { useAuth } from './useAuth';

/** How much history to pull down. Plenty for streaks and "every N days" maths. */
const HISTORY_DAYS = 120;

/**
 * PostgREST caps a response at the project's max-rows setting (1000 by
 * default) and, without an ORDER BY, which rows you get is undefined. At ~16
 * sessions a day that cap arrives in about two months and the history would
 * silently start using an arbitrary subset. Page through it instead.
 */
const PAGE_SIZE = 1000;

async function fetchAll<T>(
  table: 'physio_logs' | 'physio_skips',
  dayColumn: string,
  /** Leave out for the whole history. */
  since = '1900-01-01',
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = getSupabase()
      .from(table)
      .select('*')
      .gte(dayColumn, since)
      .order(dayColumn, { ascending: false })
      .order('exercise_id', { ascending: true });
    if (table === 'physio_logs') query = query.order('session_index', { ascending: true });
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    all.push(...page);
    if (page.length < PAGE_SIZE) return all;
  }
}

const fetchLogs = (since?: string) => fetchAll<LogEntry>('physio_logs', 'completed_on', since);
const fetchSkips = (since?: string) => fetchAll<Skip>('physio_skips', 'skipped_on', since);

interface PhysioState {
  profile: Profile | null;
  /** Everything ever added, deleted ones included, so history can name them. */
  exercises: Exercise[];
  logs: LogEntry[];
  skips: Skip[];
  appointments: Appointment[];
  notes: TherapistNote[];
}

export interface NoteInput {
  id?: string;
  body: string;
  category: string;
  is_pinned: boolean;
}

export interface AppointmentInput {
  id?: string;
  /** Absolute instant, ISO 8601. */
  scheduled_at: string;
  /** IANA zone the time was entered in, used to display it. */
  timezone: string;
  location: string | null;
}

const EMPTY: PhysioState = {
  profile: null,
  exercises: [],
  logs: [],
  skips: [],
  appointments: [],
  notes: [],
};

export type ProfilePatch = Partial<Omit<Profile, 'user_id'>>;

export interface ImportResult {
  routines: number;
  sessions: number;
  notes: number;
  appointments: number;
}

/** Postgres refuses a duplicate name with this code. */
const isDuplicate = (err: unknown) => (err as { code?: string })?.code === '23505';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Split big inserts so one request never gets too large. */
async function inChunks<T>(rows: T[], write: (chunk: T[]) => PromiseLike<{ error: unknown }>) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await write(rows.slice(i, i + 500));
    if (error) throw error;
  }
}

function usePhysioData() {
  const { user } = useAuth();
  const [data, setData] = useState<PhysioState>(EMPTY);
  const [loading, setLoading] = useState(true);
  /** Whose data is on screen, so nobody ever sees the last person's list. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [today, setToday] = useState(todayISO());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Roll the checklist over at midnight without needing a page refresh.
  useEffect(() => {
    const timer = setInterval(() => {
      const current = todayISO();
      setToday((prev) => (prev === current ? prev : current));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  // Supabase hands out a new user object every time the token refreshes. Key
  // on the id, or the whole app would reload its data every hour.
  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) {
      setData(EMPTY);
      setLoadedFor(null);
      setLoading(false);
      return;
    }
    const supabase = getSupabase();
    setError(null);
    try {
      const since = addDays(todayISO(), -HISTORY_DAYS);
      const [profileRes, skips, exercisesRes, logs, appointmentsRes, notesRes] = await Promise.all([
        supabase.from('physio_profiles').select('*').maybeSingle(),
        fetchSkips(since),
        supabase.from('physio_exercises').select('*').order('display_order', { ascending: true }),
        fetchLogs(since),
        supabase.from('physio_appointments').select('*').order('scheduled_at', { ascending: true }),
        supabase
          .from('physio_therapist_notes')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('display_order', { ascending: true }),
      ]);

      const firstError =
        profileRes.error ||
        exercisesRes.error ||
        appointmentsRes.error ||
        notesRes.error;
      if (firstError) throw firstError;
      if (!mounted.current) return;

      setData({
        profile: (profileRes.data ?? null) as Profile | null,
        skips,
        exercises: (exercisesRes.data ?? []) as Exercise[],
        logs,
        appointments: (appointmentsRes.data ?? []) as Appointment[],
        notes: (notesRes.data ?? []) as TherapistNote[],
      });
      setLoadedFor(userId);
    } catch (err) {
      if (mounted.current) setError(errorMessage(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  const setBusy = useCallback((key: string, value: boolean) => {
    setBusyKeys((prev) => {
      const next = new Set(prev);
      if (value) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  /** Mark one session of an exercise complete for a given day. */
  const logSession = useCallback(
    async (
      exerciseId: string,
      sessionIndex: number,
      extra?: { painLevel?: number | null; notes?: string | null; onDate?: string },
    ) => {
      if (!user) return;
      const completedOn = extra?.onDate ?? todayISO();
      const key = `${exerciseId}:${completedOn}:${sessionIndex}`;
      setBusy(key, true);
      setError(null);

      // Optimistic: show the tick immediately, roll back if the write fails.
      const optimistic: LogEntry = {
        id: `optimistic-${key}`,
        user_id: user.id,
        exercise_id: exerciseId,
        completed_on: completedOn,
        completed_at: new Date().toISOString(),
        session_index: sessionIndex,
        pain_level: extra?.painLevel ?? null,
        notes: extra?.notes ?? null,
      };
      setData((prev) => ({ ...prev, logs: [...prev.logs, optimistic] }));

      try {
        const { data: inserted, error: insertError } = await getSupabase()
          .from('physio_logs')
          .upsert(
            {
              user_id: user.id,
              exercise_id: exerciseId,
              completed_on: completedOn,
              session_index: sessionIndex,
              pain_level: extra?.painLevel ?? null,
              notes: extra?.notes ?? null,
            },
            { onConflict: 'exercise_id,completed_on,session_index' },
          )
          .select()
          .single();
        if (insertError) throw insertError;
        if (!mounted.current) return;
        setData((prev) => ({
          ...prev,
          logs: prev.logs.map((l) => (l.id === optimistic.id ? (inserted as LogEntry) : l)),
        }));
      } catch (err) {
        if (!mounted.current) return;
        setData((prev) => ({ ...prev, logs: prev.logs.filter((l) => l.id !== optimistic.id) }));
        setError(errorMessage(err));
      } finally {
        if (mounted.current) setBusy(key, false);
      }
    },
    [user, setBusy],
  );

  /** Undo one logged session. */
  const unlogSession = useCallback(
    async (exerciseId: string, sessionIndex: number, onDate?: string) => {
      if (!user) return;
      const completedOn = onDate ?? todayISO();
      const key = `${exerciseId}:${completedOn}:${sessionIndex}`;
      setBusy(key, true);
      setError(null);

      const removed = data.logs.filter(
        (l) =>
          l.exercise_id === exerciseId &&
          l.completed_on === completedOn &&
          l.session_index === sessionIndex,
      );
      setData((prev) => ({
        ...prev,
        logs: prev.logs.filter((l) => !removed.some((r) => r.id === l.id)),
      }));

      try {
        const { error: deleteError } = await getSupabase()
          .from('physio_logs')
          .delete()
          .eq('exercise_id', exerciseId)
          .eq('completed_on', completedOn)
          .eq('session_index', sessionIndex);
        if (deleteError) throw deleteError;
      } catch (err) {
        if (!mounted.current) return;
        setData((prev) => ({ ...prev, logs: [...prev.logs, ...removed] }));
        setError(errorMessage(err));
      } finally {
        if (mounted.current) setBusy(key, false);
      }
    },
    [user, data.logs, setBusy],
  );

  /** Attach a pain level / note to today's most recent session of an exercise. */
  const annotateToday = useCallback(
    async (exerciseId: string, painLevel: number | null, note: string | null) => {
      if (!user) return;
      const completedOn = todayISO();
      const sessions = data.logs
        .filter((l) => l.exercise_id === exerciseId && l.completed_on === completedOn)
        .sort((a, b) => b.session_index - a.session_index);
      const target = sessions[0];
      if (!target || target.id.startsWith('optimistic-')) return;

      setData((prev) => ({
        ...prev,
        logs: prev.logs.map((l) =>
          l.id === target.id ? { ...l, pain_level: painLevel, notes: note } : l,
        ),
      }));

      const { error: updateError } = await getSupabase()
        .from('physio_logs')
        .update({ pain_level: painLevel, notes: note })
        .eq('id', target.id);
      if (updateError && mounted.current) {
        setError(errorMessage(updateError));
        void refresh();
      }
    },
    [user, data.logs, refresh],
  );

  /* ---------------------------------------------------------------- routines */

  const patchExercise = useCallback(
    async (id: string, patch: Partial<Exercise>) => {
      const { data: row, error: e } = await getSupabase()
        .from('physio_exercises')
        .update(patch)
        .eq('id', id)
        .select()
        .single();
      if (e) {
        throw isDuplicate(e)
          ? new Error('You already have a routine with that name. Rename one of them first.')
          : e;
      }
      if (mounted.current) {
        setData((prev) => ({
          ...prev,
          exercises: prev.exercises.map((x) => (x.id === id ? (row as Exercise) : x)),
        }));
      }
    },
    [],
  );

  const saveRoutine = useCallback(
    async (id: string, draft: RoutineDraft) => {
      await patchExercise(id, draftToFields(draft, data.exercises.find((e) => e.id === id)));
    },
    [patchExercise, data.exercises],
  );

  /**
   * Add routines from the form, a photo or the coach. One that is already on
   * the list under the same name is updated instead: when a physio changes
   * "Bridge" to 3 sets, nobody wants a second Bridge.
   */
  const addRoutines = useCallback(
    async (drafts: RoutineDraft[]) => {
      if (!userId || drafts.length === 0) return;
      const supabase = getSupabase();
      const live = data.exercises.filter((e) => !e.archived_at);
      let order = live.reduce((max, e) => Math.max(max, e.display_order), 0);
      const taken = new Set<string>();
      const inserts: Record<string, unknown>[] = [];

      for (const draft of drafts) {
        const key = draft.name.trim().toLowerCase();
        const match = live.find((e) => sameName(e.name, draft.name));
        if (match && !taken.has(key)) {
          taken.add(key);
          const fields = draftToFields(draft, match);
          const { error: e } = await supabase
            .from('physio_exercises')
            .update({
              ...fields,
              name: match.name,
              // A sheet rarely repeats the instructions or your reminder times.
              description: fields.description ?? match.description,
              reminder_times: fields.reminder_times.length ? fields.reminder_times : match.reminder_times,
            })
            .eq('id', match.id);
          if (e) throw e;
          continue;
        }
        // The same name twice on one sheet: keep both, numbered.
        let name = draft.name.trim();
        for (let n = 2; taken.has(name.toLowerCase()) || live.some((e) => sameName(e.name, name)); n++) {
          name = `${draft.name.trim().slice(0, 74)} (${n})`;
        }
        taken.add(name.toLowerCase());
        order = Math.min(32_000, order + 10);
        inserts.push({ ...draftToFields({ ...draft, name }), user_id: userId, display_order: order });
      }
      if (inserts.length) {
        const { error: e } = await supabase.from('physio_exercises').insert(inserts);
        if (e) throw e;
      }
      await refresh();
    },
    [userId, data.exercises, refresh],
  );

  /** Take it off the list. The row stays, so past sessions keep their name. */
  const deleteRoutine = useCallback(
    (id: string) => patchExercise(id, { archived_at: new Date().toISOString() }),
    [patchExercise],
  );

  const restoreRoutine = useCallback(
    (id: string) => patchExercise(id, { archived_at: null }),
    [patchExercise],
  );

  /** Gone for good, with every session logged against it. */
  const deleteForever = useCallback(async (id: string) => {
    const { error: e } = await getSupabase().from('physio_exercises').delete().eq('id', id);
    if (e) throw e;
    setData((prev) => ({
      ...prev,
      exercises: prev.exercises.filter((x) => x.id !== id),
      logs: prev.logs.filter((l) => l.exercise_id !== id),
      skips: prev.skips.filter((s) => s.exercise_id !== id),
    }));
  }, []);

  const setPaused = useCallback(
    async (id: string, paused: boolean) => {
      if (!userId) return;
      if (paused) {
        await patchExercise(id, { is_active: false, paused_on: todayISO() });
        return;
      }
      // Mark the paused days as hidden, so coming back does not turn a planned
      // break into a row of missed days.
      const from = data.exercises.find((e) => e.id === id)?.paused_on;
      const missed: Skip[] = [];
      const today = todayISO();
      for (let day = from; day && day < today && missed.length < 400; day = addDays(day, 1)) {
        missed.push({ user_id: userId, exercise_id: id, skipped_on: day });
      }
      if (missed.length) {
        const { error: e } = await getSupabase()
          .from('physio_skips')
          .upsert(missed, { onConflict: 'exercise_id,skipped_on', ignoreDuplicates: true });
        if (e) throw e;
        setData((prev) => ({ ...prev, skips: [...prev.skips, ...missed] }));
      }
      await patchExercise(id, { is_active: true, paused_on: null });
    },
    [userId, data.exercises, patchExercise],
  );

  /** Hide for today only. It comes back tomorrow and does not break a streak. */
  const setHidden = useCallback(
    async (id: string, hidden: boolean) => {
      if (!userId) return;
      const skipped_on = todayISO();
      const skip: Skip = { user_id: userId, exercise_id: id, skipped_on };
      const without = (list: Skip[]) =>
        list.filter((s) => !(s.exercise_id === id && s.skipped_on === skipped_on));
      setData((prev) => ({
        ...prev,
        skips: hidden ? [...without(prev.skips), skip] : without(prev.skips),
      }));
      const table = getSupabase().from('physio_skips');
      const { error: e } = hidden
        ? await table.upsert(skip, { onConflict: 'exercise_id,skipped_on', ignoreDuplicates: true })
        : await table.delete().eq('exercise_id', id).eq('skipped_on', skipped_on);
      if (e && mounted.current) {
        setData((prev) => ({
          ...prev,
          skips: hidden ? without(prev.skips) : [...without(prev.skips), skip],
        }));
        setError(errorMessage(e));
      }
    },
    [userId],
  );

  /* ----------------------------------------------------------------- profile */

  const saveProfile = useCallback(
    async (patch: ProfilePatch) => {
      if (!userId) return;
      const { data: row, error: e } = await getSupabase()
        .from('physio_profiles')
        .upsert({ ...patch, user_id: userId }, { onConflict: 'user_id' })
        .select()
        .single();
      if (e) throw e;
      if (mounted.current) setData((prev) => ({ ...prev, profile: row as Profile }));
    },
    [userId],
  );

  /* -------------------------------------------------------- export and import */

  /** The whole history, not just the recent part the app keeps loaded. */
  const exportData = useCallback(async () => {
    const [logs, skips] = await Promise.all([fetchLogs(), fetchSkips()]);
    return buildExport({ ...data, logs, skips }, new Date().toISOString());
  }, [data]);

  /** Add what is in an export file. Never changes or removes anything here. */
  const importData = useCallback(
    async (plan: ImportPlan): Promise<ImportResult> => {
      if (!userId) throw new Error('Sign in first.');
      const supabase = getSupabase();
      const ids = new Map<string, string>();
      let order = data.exercises.reduce((max, e) => Math.max(max, e.display_order), 0);
      const fresh: { ref: string; row: Record<string, unknown> }[] = [];

      for (const r of plan.routines) {
        // Same name, same state: that is the same routine, so add to it.
        const match = data.exercises.find(
          (e) => sameName(e.name, r.fields.name) && Boolean(e.archived_at) === r.deleted,
        );
        if (match) {
          ids.set(r.ref, match.id);
          continue;
        }
        const id = crypto.randomUUID();
        ids.set(r.ref, id);
        order = Math.min(32_000, order + 10);
        fresh.push({
          ref: r.ref,
          row: {
            ...r.fields,
            id,
            user_id: userId,
            display_order: order,
            is_active: !r.paused,
            paused_on: r.paused ? todayISO() : null,
            archived_at: r.deleted ? new Date().toISOString() : null,
          },
        });
      }
      await inChunks(fresh.map((f) => f.row), (c) => supabase.from('physio_exercises').insert(c));

      await inChunks(
        plan.sessions.map(({ ref, ...s }) => ({ ...s, user_id: userId, exercise_id: ids.get(ref) })),
        (c) =>
          supabase.from('physio_logs').upsert(c, {
            onConflict: 'exercise_id,completed_on,session_index',
            ignoreDuplicates: true,
          }),
      );
      await inChunks(
        plan.hiddenDays.map(({ ref, skipped_on }) => ({
          skipped_on,
          user_id: userId,
          exercise_id: ids.get(ref),
        })),
        (c) =>
          supabase.from('physio_skips').upsert(c, {
            onConflict: 'exercise_id,skipped_on',
            ignoreDuplicates: true,
          }),
      );

      const notes = plan.notes.filter((n) => !data.notes.some((have) => have.body === n.body));
      let noteOrder = data.notes.reduce((max, n) => Math.max(max, n.display_order), 0);
      await inChunks(
        notes.map((n) => ({
          ...n,
          noted_on: n.noted_on ?? todayISO(),
          user_id: userId,
          display_order: (noteOrder = Math.min(32_000, noteOrder + 10)),
        })),
        (c) => supabase.from('physio_therapist_notes').insert(c),
      );
      const appointments = plan.appointments.filter(
        (a) =>
          !data.appointments.some(
            (have) => new Date(have.scheduled_at).getTime() === new Date(a.scheduled_at).getTime(),
          ),
      );
      await inChunks(
        appointments.map((a) => ({ ...a, user_id: userId })),
        (c) => supabase.from('physio_appointments').insert(c),
      );

      await refresh();
      return {
        routines: fresh.length,
        sessions: plan.sessions.length,
        notes: notes.length,
        appointments: appointments.length,
      };
    },
    [userId, data, refresh],
  );

  /**
   * Notes and appointments are low-traffic, so their writes are not optimistic:
   * write, then refetch so ordering (pinned first, soonest appointment) stays
   * right. They throw on failure so the form that called them can show the
   * error next to the fields instead of at the top of the page.
   */
  const saveNote = useCallback(
    async (note: NoteInput) => {
      if (!user) return;
      const supabase = getSupabase();
      const fields = { body: note.body, category: note.category, is_pinned: note.is_pinned };
      if (note.id) {
        const { error: e } = await supabase.from('physio_therapist_notes').update(fields).eq('id', note.id);
        if (e) throw e;
      } else {
        const lastOrder = data.notes.reduce((max, n) => Math.max(max, n.display_order), 0);
        const { error: e } = await supabase
          .from('physio_therapist_notes')
          .insert({
            ...fields,
            user_id: user.id,
            noted_on: todayISO(),
            display_order: lastOrder + 10,
          });
        if (e) throw e;
      }
      await refresh();
    },
    [user, data.notes, refresh],
  );

  const deleteNote = useCallback(
    async (id: string) => {
      const { error: e } = await getSupabase().from('physio_therapist_notes').delete().eq('id', id);
      if (e) throw e;
      await refresh();
    },
    [refresh],
  );

  /** Several at once, for a visit the coach has written up. */
  const addNotes = useCallback(
    async (notes: Omit<NoteInput, 'id'>[]) => {
      if (!userId || notes.length === 0) return;
      const lastOrder = data.notes.reduce((max, n) => Math.max(max, n.display_order), 0);
      const { error: e } = await getSupabase()
        .from('physio_therapist_notes')
        .insert(
          notes.map((n, i) => ({
            ...n,
            user_id: userId,
            noted_on: todayISO(),
            display_order: lastOrder + 10 * (i + 1),
          })),
        );
      if (e) throw e;
      await refresh();
    },
    [userId, data.notes, refresh],
  );

  const saveAppointment = useCallback(
    async (appt: AppointmentInput) => {
      if (!user) return;
      const supabase = getSupabase();
      const fields = {
        scheduled_at: appt.scheduled_at,
        timezone: appt.timezone,
        location: appt.location,
      };
      if (appt.id) {
        const { error: e } = await supabase.from('physio_appointments').update(fields).eq('id', appt.id);
        if (e) throw e;
      } else {
        const { error: e } = await supabase
          .from('physio_appointments')
          .insert({ ...fields, user_id: user.id });
        if (e) throw e;
      }
      await refresh();
    },
    [user, refresh],
  );

  const deleteAppointment = useCallback(
    async (id: string) => {
      const { error: e } = await getSupabase().from('physio_appointments').delete().eq('id', id);
      if (e) throw e;
      await refresh();
    },
    [refresh],
  );

  const plan = useMemo(
    () => buildDailyPlan(data.exercises, data.logs, today, data.skips),
    [data.exercises, data.logs, data.skips, today],
  );

  const nextAppointment = useMemo(() => {
    const now = Date.now();
    const upcoming = data.appointments
      .filter((a) => new Date(a.scheduled_at).getTime() >= now)
      .sort(
        (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
      );
    return upcoming[0] ?? data.appointments[data.appointments.length - 1] ?? null;
  }, [data.appointments]);

  return {
    ...data,
    plan,
    nextAppointment,
    today,
    // True until the signed-in person's own data has arrived.
    loading: loading || (userId !== null && loadedFor !== userId && !error),
    ready: loadedFor !== null && loadedFor === userId,
    error,
    busyKeys,
    refresh,
    logSession,
    unlogSession,
    annotateToday,
    saveRoutine,
    addRoutines,
    deleteRoutine,
    restoreRoutine,
    deleteForever,
    setPaused,
    setHidden,
    saveProfile,
    exportData,
    importData,
    addNotes,
    saveNote,
    deleteNote,
    saveAppointment,
    deleteAppointment,
    clearError: () => setError(null),
  };
}

const PhysioContext = createContext<ReturnType<typeof usePhysioData> | null>(null);

/** One copy of the data for the whole app, so switching tabs is instant. */
export function PhysioProvider({ children }: { children: ReactNode }) {
  const value = usePhysioData();
  return <PhysioContext.Provider value={value}>{children}</PhysioContext.Provider>;
}

export function usePhysio() {
  const ctx = useContext(PhysioContext);
  if (!ctx) throw new Error('usePhysio must be used inside <PhysioProvider>');
  return ctx;
}
