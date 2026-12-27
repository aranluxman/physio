const { buildReport, renderReport, printable, losesLetters } = require('../.test-build/src/lib/report');
const { eq, ok, done } = require('./helpers');
const fs = require('fs');

const base = { user_id: 'u', category: 'c', kind: 'workout', description: null, frequency: 'daily', sessions_per_day: 1,
  interval_days: null, weekly_target_min: null, weekly_target_max: null, days_of_week: null, reminder_times: [],
  target_sets: 3, target_reps: 10, hold_seconds: null, load_lbs: null, is_active: true, paused_on: null, archived_at: null, display_order: 0 };
const log = (id, on, pain, notes = null) => ({ id: id + on, user_id: 'u', exercise_id: id, completed_on: on,
  completed_at: on + 'T12:00:00Z', session_index: 0, pain_level: pain, notes });
const profile = { injured_areas: ['Hip'], purpose: 'Run the 400m', physio_name: 'Sam' };
const input = { name: 'Alex', profile, skips: [], today: '2026-08-21', days: 5, summary: 'Going well.',
  exercises: [{ ...base, id: 'a', name: 'Bridge' }, { ...base, id: 'z', name: 'Unused', archived_at: '2026-01-01T00:00:00' }],
  logs: [log('a', '2026-08-17', 4, 'Pinchy'), log('a', '2026-08-18', 2), log('a', '2026-08-20', null), log('a', '2026-07-01', 9)] };

console.log('\nthe numbers');
const r = buildReport(input);
eq(r.stats.map((s) => s.value), ['3 of 4', '3 of 4', '3/10', '4/10'], 'today is not counted against them, old logs are left out');
eq(r.routines, [{ name: 'Bridge', plan: '3 sets · 10 reps, Daily', days: 3, sessions: 3, pain: '3/10' }], 'one row per routine, unused deleted ones left out');
eq(r.pain.map((p) => p.value), [4, 2], 'pain only where it was logged');
eq(r.notes.length, 1, 'notes carried over');
eq(buildReport({ ...input, logs: [], exercises: [], profile: null }).stats[0].value, '-', 'an empty report does not divide by zero');

console.log('\nletters the PDF font cannot draw');
eq(printable('Zoë – “fine” • 5€'), 'Zoë – “fine” • 5€', 'western European text is untouched');
eq(printable('Łukasz Nguyễn 💪🏽 ok'), 'Lukasz Nguyen ok', 'accents simplify, emoji go');
eq(printable('a\nb\tc'), 'a b c', 'line breaks become spaces');
ok(losesLetters('அரன்'), 'Tamil is flagged so the person can be warned');
ok(!losesLetters('Really? Yes 👍'), 'a real question mark is not');

(async () => {
  console.log('\nthe file');
  const many = { ...r,
    name: 'அரன் 💪', summary: 'Two paragraphs.\n\n' + 'word '.repeat(400) + 'x'.repeat(300),
    routines: Array.from({ length: 60 }, (_, i) => ({ ...r.routines[0], name: `A fairly long routine name number ${i}` })),
    notes: Array.from({ length: 40 }, () => ({ ...r.notes[0], text: 'It felt okay today. '.repeat(12) })) };
  const { PDFDocument } = require('pdf-lib');
  const small = await renderReport(r);
  eq(Buffer.from(small.slice(0, 5)).toString(), '%PDF-', 'is a PDF');
  eq((await PDFDocument.load(small)).getPageCount(), 1, 'a normal report fits one page');
  const big = await renderReport(many);
  ok((await PDFDocument.load(big)).getPageCount() > 3, 'a long one flows onto more pages without crashing');
  if (process.env.REPORT_OUT) { fs.writeFileSync(process.env.REPORT_OUT + '/small.pdf', small); fs.writeFileSync(process.env.REPORT_OUT + '/big.pdf', big); }
  done();
})();
