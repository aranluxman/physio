const { buildDailyPlan, scheduleLabel, dayCompletion } = require('../.test-build/src/lib/schedule');
const { currentStreak } = require('../.test-build/src/lib/stats');
const { cleanDraft, draftToFields, exerciseToDraft, cleanTime, EMPTY_DRAFT } = require('../.test-build/src/lib/routine');
const { buildExport, parseImport } = require('../.test-build/src/lib/transfer');
const { eq, ok, throws, done } = require('./helpers');

const base = { user_id: 'u', category: 'c', kind: 'workout', description: null, frequency: 'daily',
  sessions_per_day: 1, interval_days: null, weekly_target_min: null, weekly_target_max: null,
  days_of_week: null, reminder_times: [], target_sets: null, target_reps: null, hold_seconds: null,
  load_lbs: null, is_active: true, paused_on: null, archived_at: null, display_order: 0 };
const log = (id, on, idx = 0, extra = {}) => ({ id: `${id}-${on}-${idx}`, user_id: 'u', exercise_id: id,
  completed_on: on, completed_at: `${on}T12:00:00.000Z`, session_index: idx, pain_level: null, notes: null, ...extra });
const only = (ex, logs, day, skips) => buildDailyPlan([ex], logs, day, skips).items[0];

// 2026-08-17 is a Monday.
const MON = '2026-08-17', TUE = '2026-08-18', WED = '2026-08-19', SUN = '2026-08-23';

console.log('\nchosen weekdays');
const mwf = { ...base, id: 'a', name: 'A', days_of_week: [1, 3, 5] };
eq(only(mwf, [], MON).status, 'due', 'due on a chosen day');
eq(only(mwf, [], TUE).status, 'resting', 'resting on another day');
eq(buildDailyPlan([mwf], [], TUE).percent, 100, 'a rest day owes nothing');
ok(only(mwf, [], SUN).statusLabel.includes('24'), 'Sunday points at the next Monday');
eq(only(mwf, [log('a', TUE)], TUE).status, 'done', 'an extra session on a rest day shows as done');
eq(scheduleLabel(mwf), 'Mon, Wed, Fri', 'label lists the days');
eq(scheduleLabel({ ...mwf, days_of_week: [5, 1, 2, 4, 3] }), 'Weekdays', 'Monday to Friday reads as Weekdays');
eq(scheduleLabel({ ...mwf, frequency: 'times_per_day', sessions_per_day: 2 }), 'Mon, Wed, Fri · 2x a day', 'days plus times a day');

console.log('\ntimes a week and times a day together');
const twice = { ...base, id: 'w', name: 'W', frequency: 'times_per_week', weekly_target_min: 2, weekly_target_max: 2, sessions_per_day: 2 };
eq(only(twice, [], MON).requiredSessions, 2, 'both sessions are owed on the day');
eq(only(twice, [log('w', MON)], MON).status, 'due', 'half a day is not a day');
eq(only(twice, [log('w', MON)], TUE).weekly.done, 0, 'a half-finished day does not count for the week');
eq(only(twice, [log('w', MON), log('w', MON, 1)], MON).status, 'done', 'done after both');
eq(only(twice, [log('w', MON), log('w', MON, 1), log('w', TUE), log('w', TUE, 1)], WED).status, 'resting', 'rests once the week is met');

console.log('\nhide for today');
const daily = { ...base, id: 'd', name: 'D' };
const skip = (on) => ({ user_id: 'u', exercise_id: 'd', skipped_on: on });
eq(only(daily, [], MON, [skip(MON)]).status, 'hidden', 'hidden today');
eq(only(daily, [], TUE, [skip(MON)]).status, 'due', 'back tomorrow');
eq(buildDailyPlan([daily], [], MON, [skip(MON)]).totalRequired, 0, 'a hidden routine is not owed');
eq(only(daily, [log('d', MON)], MON, [skip(MON)]).status, 'done', 'doing it anyway still counts');
eq(currentStreak([daily], [log('d', MON), log('d', WED)], WED, [skip(TUE)]), 2, 'a hidden day does not break a streak');
eq(currentStreak([daily], [log('d', MON), log('d', WED)], WED), 1, 'a missed day does');

console.log('\nadded, paused and deleted routines');
const added = { ...daily, created_at: '2026-08-18T15:00:00' };
eq(buildDailyPlan([added], [], MON).items.length, 0, 'not on the list before it was added');
eq(buildDailyPlan([added], [], TUE).items.length, 1, 'on the list the day it was added');
eq(dayCompletion([added], [log('d', MON)], MON).percent, 100, 'imported history from before still counts');
const deleted = { ...daily, archived_at: '2026-08-19T09:00:00' };
eq(buildDailyPlan([deleted], [], WED).items.length, 0, 'gone the day it is deleted');
eq(dayCompletion([deleted], [], TUE).required, 1, 'but yesterday stays as it was');
const paused = { ...daily, is_active: false, paused_on: WED };
eq(buildDailyPlan([paused], [], WED).items.length, 0, 'paused is off the list');
eq(dayCompletion([paused], [log('d', TUE)], TUE).percent, 100, 'days before the pause still count');

console.log('\ncleaning drafts');
eq(cleanDraft({ name: '   ' }), null, 'no name, no draft');
eq(cleanDraft(null), null, 'null is not a draft');
eq(cleanDraft('hi'), null, 'text is not a draft');
{
  const d = cleanDraft({ name: ' Bridge ', kind: 'magic', howOften: 'hourly', timesPerDay: 99, sets: -3, reps: '12', loadLbs: '12.54', reminders: ['7:05', '25:00', '07:05:00', 'soon'] });
  eq([d.name, d.kind, d.howOften, d.timesPerDay, d.sets, d.reps, d.loadLbs], ['Bridge', 'workout', 'daily', 12, null, 12, 12.5], 'bad values are pulled into range');
  eq(d.reminders, ['07:05'], 'bad and repeated times are dropped');
}
eq(cleanDraft({ name: 'x', howOften: 'days', days: [] }).howOften, 'daily', 'certain days with none chosen is every day');
eq(cleanDraft({ name: 'x', howOften: 'days', days: [3, 1, 1, 9, 2.5] }).days, [1, 3], 'days are cleaned and sorted');
eq(cleanDraft({ name: 'x', howOften: 'weekly', timesPerWeek: 4, timesPerWeekMax: 2 }).timesPerWeekMax, 4, 'the upper end is never below the lower');
eq(cleanDraft({ name: 'x', timesPerWeek: null, everyDays: null }).everyDays, 2, 'a null from the AI becomes the default');
eq(cleanTime('07:30:00'), '07:30', 'database times lose their seconds');

console.log('\ndrafts fit the database rules, and survive a round trip');
const shapes = {
  daily: (f) => f.frequency === 'daily' && f.sessions_per_day === 1,
  thrice: (f) => f.frequency === 'times_per_day' && f.sessions_per_day === 3,
  days: (f) => f.frequency === 'daily' && f.days_of_week.length === 2,
  weekly: (f) => f.frequency === 'times_per_week' && f.weekly_target_min === 2 && f.weekly_target_max === 3,
  interval: (f) => f.frequency === 'every_n_days' && f.interval_days === 4 && f.sessions_per_day === 1,
  as_needed: (f) => f.frequency === 'as_needed',
};
const drafts = {
  daily: {}, thrice: { timesPerDay: 3 }, days: { howOften: 'days', days: [2, 4] },
  weekly: { howOften: 'weekly', timesPerWeek: 2, timesPerWeekMax: 3 },
  interval: { howOften: 'interval', everyDays: 4, timesPerDay: 5 }, as_needed: { howOften: 'as_needed' },
};
for (const key of Object.keys(shapes)) {
  const draft = { ...EMPTY_DRAFT, name: key, reminders: ['08:00'], ...drafts[key] };
  const fields = draftToFields(draft);
  ok(shapes[key](fields), `${key} has the columns it needs`);
  const again = draftToFields(exerciseToDraft({ ...base, id: 'x', ...fields }));
  eq(again, fields, `${key} is unchanged by opening and saving it`);
}
eq(draftToFields({ ...EMPTY_DRAFT, name: 'x' }, { ...base, category: 'Hip Strength' }).category, 'Hip Strength', 'an existing category is kept');
throws(() => draftToFields(EMPTY_DRAFT), /name/, 'saving without a name is refused');

console.log('\nexport and import');
const source = {
  profile: null,
  exercises: [{ ...base, id: 'e1', name: 'Bridge', target_reps: 10 }, { ...base, id: 'e2', name: 'Old', archived_at: '2026-01-01T00:00:00Z' }],
  logs: [log('e1', MON, 0, { pain_level: 3, notes: 'fine' }), log('e2', TUE)],
  skips: [{ user_id: 'u', exercise_id: 'e1', skipped_on: TUE }],
  notes: [{ body: 'Slow down', category: 'Focus', is_pinned: true, noted_on: MON }],
  appointments: [{ title: 'Visit', scheduled_at: '2026-09-01T20:00:00.000Z', timezone: 'America/Toronto', location: null, notes: null }],
};
const file = JSON.stringify(buildExport(source, '2026-08-20T00:00:00Z'));
{
  const plan = parseImport(file);
  eq([plan.routines.length, plan.sessions.length, plan.hiddenDays.length, plan.notes.length, plan.appointments.length, plan.ignored], [2, 2, 1, 1, 1, 0], 'everything exported comes back');
  eq(plan.sessions[0].pain_level, 3, 'pain survives');
  eq(plan.routines[1].deleted, true, 'a deleted routine stays deleted');
  ok(!file.includes('"user_id"'), 'account ids are not in the file');
}
throws(() => parseImport('not json'), /not a My First Physio export/, 'a random file is refused');
throws(() => parseImport('{"app":"other"}'), /not a My First Physio export/, 'another app is refused');
throws(() => parseImport('null'), /not a My First Physio export/, 'null is refused');
throws(() => parseImport(JSON.stringify({ app: 'my-first-physio', version: 9 })), /newer version/, 'a newer file is refused');
throws(() => parseImport(JSON.stringify({ app: 'my-first-physio', version: 1 })), /nothing to import/, 'an empty file is refused');
{
  const broken = parseImport(JSON.stringify({ app: 'my-first-physio', version: 1,
    routines: [{ ref: 'a', name: 'A' }, { ref: 'b', name: 'A' }, { ref: 'c' }, 7],
    sessions: [{ routine: 'a', date: '2026-02-31' }, { routine: 'zz', date: MON }, { routine: 'a', date: MON, pain: 99 },
      { routine: 'a', date: MON }, { routine: 'a', date: MON, session: 40 }],
    appointments: [{ at: 'never' }, { at: '2026-09-01T20:00:00Z', timezone: 'Mars/Base' }] }));
  eq([broken.routines.length, broken.sessions.length, broken.appointments.length, broken.ignored], [1, 1, 1, 8], 'bad rows are left out and counted');
  eq(broken.sessions[0].pain_level, null, 'an impossible pain level is dropped, not the session');
  eq(broken.appointments[0].timezone, 'America/Toronto', 'an unknown timezone falls back');
}
done();
