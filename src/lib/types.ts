/** How often an exercise is prescribed. Mirrors the `frequency_type` enum in Postgres. */
export type FrequencyType =
  | 'daily'
  | 'times_per_day'
  | 'every_n_days'
  | 'times_per_week'
  /** No schedule — done when it's wanted (e.g. stretches after a track session). */
  | 'as_needed';

/** What a routine is. Drives the filters on the Workouts page. */
export type RoutineKind = 'workout' | 'stretch' | 'activity';

export interface Exercise {
  id: string;
  user_id: string;
  name: string;
  kind: RoutineKind;
  category: string;
  description: string | null;
  frequency: FrequencyType;
  sessions_per_day: number;
  interval_days: number | null;
  weekly_target_min: number | null;
  weekly_target_max: number | null;
  /** ISO weekdays (1 = Monday … 7 = Sunday) it is limited to. Null = every day. */
  days_of_week: number[] | null;
  /** Local times to be reminded at, as Postgres `time`: "07:30:00". */
  reminder_times: string[];
  target_sets: number | null;
  target_reps: number | null;
  hold_seconds: number | null;
  load_lbs: number | null;
  /** False while paused. */
  is_active: boolean;
  /** First day of the pause. Null when running, or paused before this existed. */
  paused_on: string | null;
  /** When it was deleted from the list. The row stays so history keeps its name. */
  archived_at: string | null;
  display_order: number;
  created_at?: string;
}

/** A day a routine was hidden: it was not owed, so it cannot break a streak. */
export interface Skip {
  user_id: string;
  exercise_id: string;
  skipped_on: string;
}

/** The onboarding answers. */
export interface Profile {
  user_id: string;
  sex: 'male' | 'female' | 'unspecified' | null;
  age_band: '13_17' | '18_plus' | null;
  injured_areas: string[];
  injury_detail: string | null;
  goals: string[];
  /** In their own words, what they want to get back to. */
  purpose: string | null;
  physio_name: string | null;
  physio_email: string | null;
  daily_reminder: string | null;
  ai_consent_at: string | null;
  onboarded_at: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  body: string;
  created_at: string;
}

export interface LogEntry {
  id: string;
  user_id: string;
  exercise_id: string;
  /** Local calendar day the session belongs to, as YYYY-MM-DD. */
  completed_on: string;
  completed_at: string;
  session_index: number;
  pain_level: number | null;
  notes: string | null;
}

export interface Appointment {
  id: string;
  user_id: string;
  title: string;
  scheduled_at: string;
  /** IANA zone the appointment is booked in, e.g. "America/Toronto". */
  timezone: string;
  location: string | null;
  notes: string | null;
}

export interface TherapistNote {
  id: string;
  user_id: string;
  body: string;
  category: string;
  is_pinned: boolean;
  noted_on: string;
  display_order: number;
}

/** Why an exercise is (or is not) on today's list. */
export type PlanStatus =
  | 'due'       // still owed today
  | 'done'      // every session for today is logged
  | 'optional'  // weekly minimum met, extra sessions still allowed
  | 'resting'   // not scheduled today
  | 'hidden';   // skipped for today by the person

export interface PlanItem {
  exercise: Exercise;
  /** Sessions expected today. 0 for optional/resting items. */
  requiredSessions: number;
  /** Sessions already logged today. */
  completedSessions: number;
  status: PlanStatus;
  /** Plain-English explanation of the schedule rule, e.g. "3x per day". */
  scheduleLabel: string;
  /** Plain-English state, e.g. "1 of 3 done today" or "Next due Sat 23 Aug". */
  statusLabel: string;
  /** Weekly progress, for `times_per_week` exercises only. */
  weekly?: { done: number; min: number; max: number; daysLeftInWeek: number };
  /** True when a weekly exercise can no longer afford a skipped day. */
  urgent: boolean;
}

export interface DailyPlan {
  items: PlanItem[];
  totalRequired: number;
  totalCompleted: number;
  /** 0-100. 100 when nothing is scheduled today. */
  percent: number;
}
