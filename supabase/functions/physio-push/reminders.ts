/**
 * What is owed and who should hear about it. Pure and dependency-free, so
 * tests/reminders.test.js can run it in Node and hold `owedToday` to the same
 * answers as the app's own engine (src/lib/schedule.ts).
 *
 * Dates here are YYYY-MM-DD in the person's own timezone.
 */
export interface Routine {
  id: string;
  name: string;
  frequency: string;
  sessions_per_day: number;
  interval_days: number | null;
  weekly_target_min: number | null;
  weekly_target_max: number | null;
  days_of_week: number[] | null;
  reminder_times: string[] | null;
  is_active: boolean;
  archived_at: string | null;
}

export interface Owed {
  id: string;
  name: string;
  done: number;
  required: number;
  /** A weekly routine that can still wait for another day. */
  flexible: boolean;
}

export interface Message {
  /** Unique per person per day, so nothing is sent twice. */
  slot: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** How late a reminder may still go out, if the job missed its minute. */
export const GRACE_MINUTES = 30;

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const weekday = (iso: string) => ((new Date(at(iso)).getUTCDay() + 6) % 7) + 1;

export function weekStart(iso: string): string {
  return new Date(at(iso) - (weekday(iso) - 1) * DAY).toISOString().slice(0, 10);
}

/** Days this week a routine was done in full. */
function daysDone(r: Routine, dates: string[], today: string): number {
  const from = weekStart(today);
  const perDay = new Map<string, number>();
  for (const d of dates) if (d >= from && d <= today) perDay.set(d, (perDay.get(d) ?? 0) + 1);
  return [...perDay.values()].filter((n) => n >= r.sessions_per_day).length;
}

/** Everything still owed today, given each routine's logged days. */
export function owedToday(
  routines: Routine[],
  logs: Map<string, string[]>,
  today: string,
  hidden: Set<string>,
): Owed[] {
  const owed: Owed[] = [];
  for (const r of routines) {
    if (!r.is_active || r.archived_at || hidden.has(r.id)) continue;
    const dates = logs.get(r.id) ?? [];
    const done = dates.filter((d) => d === today).length;
    let required = 0;
    let flexible = false;

    switch (r.frequency) {
      case 'daily':
      case 'times_per_day':
        if (!r.days_of_week?.length || r.days_of_week.includes(weekday(today))) {
          required = r.frequency === 'daily' ? 1 : r.sessions_per_day;
        }
        break;
      case 'every_n_days': {
        const last = dates.filter((d) => d <= today).sort().pop();
        if (!last || at(today) - at(last) >= (r.interval_days ?? 1) * DAY) required = 1;
        break;
      }
      case 'times_per_week': {
        const min = r.weekly_target_min ?? 1;
        const short = min - daysDone(r, dates, today);
        if (done > 0 || short > 0) required = r.sessions_per_day;
        flexible = done === 0 && short < 8 - weekday(today);
        break;
      }
      // 'as_needed' is never owed.
    }
    if (done < required) owed.push({ id: r.id, name: r.name, done, required, flexible });
  }
  return owed;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function names(list: string[]): string {
  if (list.length <= 3) return list.join(', ');
  return `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
}

/**
 * The messages due at `now` ("HH:MM", local). Reminder times the person set on
 * a routine come first, grouped so three routines at 7:00 make one buzz.
 */
export function messagesDue(input: {
  routines: Routine[];
  logs: Map<string, string[]>;
  hidden: Set<string>;
  today: string;
  now: string;
  /** "HH:MM", or null when the daily nudge is off. */
  dailyAt: string | null;
}): Message[] {
  const { routines, logs, hidden, today, now, dailyAt } = input;
  const isDue = (time: string) => {
    const late = minutes(now) - minutes(time);
    return late >= 0 && late < GRACE_MINUTES;
  };

  const owed = new Map(owedToday(routines, logs, today, hidden).map((o) => [o.id, o]));
  const out: Message[] = [];

  const byTime = new Map<string, Owed[]>();
  for (const r of routines) {
    const o = owed.get(r.id);
    if (!o) continue;
    const times = [...(r.reminder_times ?? [])].map((t) => t.slice(0, 5)).sort();
    times.forEach((time, i) => {
      if (!isDue(time)) return;
      // Reminder 1 of 3 is about session 1. If that is already done, stay
      // quiet. The last reminder of the day speaks up for anything left.
      const target = i === times.length - 1 ? o.required : Math.min(i + 1, o.required);
      if (o.done >= target) return;
      byTime.set(time, [...(byTime.get(time) ?? []), o]);
    });
  }
  for (const [time, list] of byTime) {
    out.push({
      slot: time,
      title: list.length === 1 ? `Time for ${list[0].name}` : `Time for ${list.length} routines`,
      body:
        list.length > 1
          ? names(list.map((o) => o.name))
          : list[0].required > 1
            ? `Session ${list[0].done + 1} of ${list[0].required} today.`
            : 'Tap to tick it off.',
      url: '/',
      tag: `physio-${time}`,
    });
  }

  // The evening nudge skips weekly routines that can still wait, so a "twice a
  // week" stretch is not a nightly telling-off. Friday names them anyway,
  // while there is still a weekend to catch up in. Anything that just had its
  // own reminder is left out, so nothing is said twice in half an hour.
  if (dailyAt && isDue(dailyAt)) {
    const justNamed = new Set([...byTime.values()].flat().map((o) => o.id));
    const left = [...owed.values()].filter(
      (o) => !justNamed.has(o.id) && (!o.flexible || weekday(today) === 5),
    );
    if (left.length) {
      const sessions = left.reduce((sum, o) => sum + o.required - o.done, 0);
      out.push({
        slot: 'daily',
        title: sessions === 1 ? '1 session left today' : `${sessions} sessions left today`,
        body: names(left.map((o) => o.name)),
        url: '/',
        tag: 'physio-daily',
      });
    }
  }
  return out;
}
