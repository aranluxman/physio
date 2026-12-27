const { owedToday, messagesDue } = require('../.test-build/supabase/functions/physio-push/reminders');
const { buildDailyPlan } = require('../.test-build/src/lib/schedule');
const { addDays } = require('../.test-build/src/lib/date');
const { eq, ok, done } = require('./helpers');

const base = { user_id: 'u', category: 'c', kind: 'workout', description: null, frequency: 'daily', sessions_per_day: 1,
  interval_days: null, weekly_target_min: null, weekly_target_max: null, days_of_week: null, reminder_times: [],
  target_sets: null, target_reps: null, hold_seconds: null, load_lbs: null, is_active: true, paused_on: null,
  archived_at: null, display_order: 0 };
const MON = '2026-08-17', FRI = '2026-08-21';
const none = new Map();
const due = (routines, over = {}) => messagesDue({ routines, logs: none, hidden: new Set(), today: MON, now: '07:30', dailyAt: '19:00', ...over });

console.log('\nreminder times');
const a = { ...base, id: 'a', name: 'Bridge', reminder_times: ['07:30:00'] };
const b = { ...base, id: 'b', name: 'Hip CAR', reminder_times: ['07:30:00'] };
eq(due([a]).map((m) => m.title), ['Time for Bridge'], 'fires on the minute');
eq(due([a], { now: '07:29' }), [], 'not a minute early');
eq(due([a], { now: '07:59' }).length, 1, 'still fires if the job ran late');
eq(due([a], { now: '08:00' }), [], 'but not half an hour late');
eq(due([a, b]).map((m) => [m.title, m.body]), [['Time for 2 routines', 'Bridge, Hip CAR']], 'two at the same time make one buzz');
eq(due([a], { logs: new Map([['a', [MON]]]) }), [], 'quiet once it is done');
eq(due([a], { hidden: new Set(['a']) }), [], 'quiet when hidden for today');
eq(due([{ ...a, is_active: false }]), [], 'quiet when paused');
eq(due([{ ...a, archived_at: 'x' }]), [], 'quiet when deleted');
eq(due([{ ...a, days_of_week: [2] }]), [], 'quiet on a day it is not planned');

console.log('\nseveral sessions a day');
const three = { ...base, id: 't', name: 'Band', frequency: 'times_per_day', sessions_per_day: 3, reminder_times: ['08:00:00', '12:00:00', '18:00:00'] };
const did = (n) => new Map([['t', Array(n).fill(MON)]]);
eq(due([three], { now: '12:00', logs: did(1) })[0].body, 'Session 2 of 3 today.', 'names the next session');
eq(due([three], { now: '12:00', logs: did(2) }), [], 'quiet when ahead of schedule');
eq(due([three], { now: '18:00', logs: did(1) }).length, 1, 'the last one speaks up for what is left');

console.log('\nevening nudge');
const plain = { ...base, id: 'p', name: 'Walk' };
const weekly = { ...base, id: 'w', name: 'RDL', frequency: 'times_per_week', weekly_target_min: 2, weekly_target_max: 2 };
eq(due([plain], { now: '19:00' }).map((m) => [m.title, m.body]), [['1 session left today', 'Walk']], 'says what is left');
eq(due([plain], { now: '19:00', dailyAt: null }), [], 'can be turned off');
const at7 = { ...base, id: 's', name: 'Evening stretch', reminder_times: ['19:00:00'] };
eq(due([plain, at7], { now: '19:00' }).map((m) => [m.title, m.body]),
  [['Time for Evening stretch', 'Tap to tick it off.'], ['1 session left today', plain.name]],
  'a routine reminder at the same time does not swallow the rest');
eq(due([at7], { now: '19:00' }).length, 1, 'and nothing is said twice');
eq(due([weekly], { now: '19:00' }), [], 'no nagging about a weekly routine on Monday');
eq(due([weekly], { now: '19:00', today: FRI }).length, 1, 'but Friday mentions it');
eq(due([], { now: '19:00' }), [], 'nothing owed, nothing sent');

console.log('\nsame answers as the app, on 20,000 random cases');
let seed = 42;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
let mismatches = 0, first = null, owedCases = 0;
for (let i = 0; i < 20000; i++) {
  const today = addDays(MON, rnd(40));
  const kind = ['daily', 'times_per_day', 'every_n_days', 'times_per_week', 'as_needed'][rnd(5)];
  const e = { ...base, id: 'x', name: 'X', frequency: kind,
    sessions_per_day: kind === 'times_per_day' || kind === 'times_per_week' ? 1 + rnd(3) : 1,
    interval_days: kind === 'every_n_days' ? 1 + rnd(5) : null,
    weekly_target_min: kind === 'times_per_week' ? 1 + rnd(5) : null,
    days_of_week: rnd(2) && kind.includes('da') && kind !== 'every_n_days' ? [1, 2, 3, 4, 5, 6, 7].filter(() => rnd(2)) : null,
    is_active: rnd(8) > 0 };
  if (kind === 'times_per_week') e.weekly_target_max = Math.min(7, e.weekly_target_min + rnd(3));
  const dates = [];
  for (let d = 0; d < 12; d++) for (let n = rnd(4) - 1; n > 0; n--) dates.push(addDays(today, -d));
  const hidden = rnd(6) === 0;
  const plan = buildDailyPlan([e], dates.map((on, k) => ({ id: String(k), exercise_id: 'x', completed_on: on, session_index: k })), today,
    hidden ? [{ exercise_id: 'x', skipped_on: today }] : []);
  const app = Math.max(0, plan.totalRequired - plan.totalCompleted);
  const server = owedToday([e], new Map([['x', dates]]), today, new Set(hidden ? ['x'] : [])).reduce((s, o) => s + o.required - o.done, 0);
  if (app > 0) owedCases++;
  if (app !== server) { mismatches++; first = first ?? { e, today, dates, app, server }; }
}
if (first) console.log(JSON.stringify(first));
eq(mismatches, 0, 'reminders and the Today page never disagree');
ok(owedCases > 4000, `the cases were worth checking (${owedCases} had something owed)`);
done();
