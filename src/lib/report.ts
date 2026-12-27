/** The PDF someone sends their physiotherapist. */
import type { PDFFont, PDFPage } from 'pdf-lib';
import type { Exercise, LogEntry, Profile, Skip } from './types';
import { addDays, formatShortDate, fromISODate } from './date';
import { dayCompletion, dosageLabel, scheduleLabel } from './schedule';

export interface ReportInput {
  name: string;
  profile: Profile | null;
  exercises: Exercise[];
  logs: LogEntry[];
  skips: Skip[];
  today: string;
  days: number;
  summary: string;
}

export interface Report {
  name: string;
  physio: string | null;
  from: string;
  to: string;
  about: string[];
  summary: string;
  stats: { label: string; value: string }[];
  routines: { name: string; plan: string; days: number; sessions: number; pain: string }[];
  /** Average pain per day, only for days that recorded one. */
  pain: { iso: string; value: number }[];
  notes: { date: string; routine: string; pain: number | null; text: string }[];
}

const average = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

/** Gather the numbers. Pure, so it can be shown on screen and tested. */
export function buildReport(input: ReportInput): Report {
  const { exercises, skips, today, days, profile } = input;
  const from = addDays(today, -(days - 1));
  const logs = input.logs.filter((l) => l.completed_on >= from && l.completed_on <= today);

  let required = 0;
  let completed = 0;
  let full = 0;
  let scheduled = 0;
  for (let day = from; day <= today; day = addDays(day, 1)) {
    const d = dayCompletion(exercises, input.logs, day, skips);
    // Today is still going, so only count it once it is finished.
    if (day === today && d.completed < d.required) continue;
    required += d.required;
    completed += d.completed;
    if (d.required > 0) {
      scheduled++;
      if (d.completed >= d.required) full++;
    }
  }

  const byDay = new Map<string, number[]>();
  for (const l of logs) {
    if (l.pain_level === null) continue;
    byDay.set(l.completed_on, [...(byDay.get(l.completed_on) ?? []), l.pain_level]);
  }
  const pain = Array.from(byDay, ([iso, values]) => ({ iso, value: average(values) })).sort((a, b) =>
    a.iso < b.iso ? -1 : 1,
  );
  const allPain = logs.flatMap((l) => (l.pain_level === null ? [] : [l.pain_level]));

  const names = new Map(exercises.map((e) => [e.id, e.name]));
  const routines = exercises
    .map((e) => {
      const mine = logs.filter((l) => l.exercise_id === e.id);
      const painful = mine.flatMap((l) => (l.pain_level === null ? [] : [l.pain_level]));
      return {
        name: e.name,
        plan: `${dosageLabel(e)}, ${scheduleLabel(e)}`,
        days: new Set(mine.map((l) => l.completed_on)).size,
        sessions: mine.length,
        pain: painful.length ? `${oneDecimal(average(painful))}/10` : '-',
        listed: !e.archived_at && e.is_active,
      };
    })
    .filter((r) => r.listed || r.sessions > 0)
    .map(({ listed, ...r }) => ({ ...r, name: listed ? r.name : `${r.name} (stopped)` }));

  return {
    name: input.name,
    physio: profile?.physio_name ?? null,
    from,
    to: today,
    about: [
      profile?.injured_areas.length ? `Injured: ${profile.injured_areas.join(', ')}` : '',
      profile?.purpose ? `Working towards: ${profile.purpose}` : '',
    ].filter(Boolean),
    summary: input.summary.trim(),
    stats: [
      { label: 'Planned sessions done', value: required ? `${completed} of ${required}` : '-' },
      { label: 'Days fully done', value: scheduled ? `${full} of ${scheduled}` : '-' },
      { label: 'Average pain', value: allPain.length ? `${oneDecimal(average(allPain))}/10` : 'Not logged' },
      { label: 'Worst pain', value: allPain.length ? `${Math.max(...allPain)}/10` : 'Not logged' },
    ],
    routines,
    pain,
    notes: logs
      .filter((l) => l.notes?.trim())
      .sort((a, b) => (a.completed_on < b.completed_on ? 1 : -1))
      .slice(0, 40)
      .map((l) => ({
        date: formatShortDate(l.completed_on),
        routine: names.get(l.exercise_id) ?? 'Routine',
        pain: l.pain_level,
        text: l.notes!.trim(),
      })),
  };
}

/** Characters beyond Latin-1 that the PDF's built-in font can still draw. */
const SWAPS: Record<string, string> = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', ı: 'i' };
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

/**
 * The built-in PDF font only covers western European letters, and throws on
 * anything else. Strip accents it lacks and swap the rest for "?".
 */
export function printable(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC').replace(/\s+/g, ' ')) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || EXTRA.includes(ch)) {
      out += ch;
      continue;
    }
    const plain = SWAPS[ch] ?? ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (plain && /^[\x20-\x7e]+$/.test(plain)) out += plain;
    // Emoji and their joiners simply go; letters we cannot draw leave a mark.
    else if (/\p{L}|\p{N}/u.test(ch)) out += '?';
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

/** Letters the PDF will not be able to show, so the person can be warned. */
export const losesLetters = (text: string) =>
  (printable(text).match(/\?/g)?.length ?? 0) > (text.match(/\?/g)?.length ?? 0);

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of printable(text).split(' ')) {
    // A word wider than the page (a long link) has to be cut somewhere.
    while (font.widthOfTextAtSize(word, size) > width) {
      let cut = word.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
      if (line) lines.push(line);
      line = '';
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderReport(report: Report): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(printable(`Progress report for ${report.name}`));
  doc.setCreator('My First Physio');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const W = 612; // US Letter, which is what Canadian clinics print on
  const H = 792;
  const M = 52;
  const inner = W - M * 2;
  const ink = rgb(0.05, 0.11, 0.1);
  const muted = rgb(0.3, 0.36, 0.36);
  const line = rgb(0.87, 0.9, 0.9);
  const accent = rgb(0.08, 0.42, 0.39);

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const room = (needed: number) => {
    if (y - needed >= M + 24) return;
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const write = (
    text: string,
    { size = 10.5, font = regular, color = ink, x = M, width = inner, gap = 1.42 } = {},
  ) => {
    for (const l of wrap(text, font, size, width)) {
      room(size * gap);
      y -= size * gap;
      page.drawText(l, { x, y, size, font, color });
    }
  };
  const heading = (text: string, needed = 60) => {
    room(needed);
    y -= 20;
    write(text, { size: 13, font: bold });
    y -= 5;
  };

  write('Progress report', { size: 24, font: bold, gap: 1.1 });
  y -= 6;
  write(`${report.name} · ${formatShortDate(report.from)} to ${formatShortDate(report.to)} ${fromISODate(report.to).getFullYear()}`, {
    color: muted,
    size: 11,
  });
  if (report.physio) write(`For ${report.physio}`, { color: muted, size: 11 });
  for (const l of report.about) write(l, { color: muted, size: 11 });

  // Four numbers across the top
  y -= 18;
  const cell = inner / 4;
  report.stats.forEach((s, i) => {
    const x = M + i * cell;
    page.drawText(printable(s.value), { x, y: y - 18, size: 16, font: bold, color: accent });
    page.drawText(printable(s.label), { x, y: y - 33, size: 9, font: regular, color: muted });
  });
  y -= 42;

  if (report.summary) {
    heading('In my words');
    for (const p of report.summary.split(/\n+/)) write(p);
  }

  if (report.pain.length > 1) {
    heading('Pain by day (average, 0 to 10)', 160);
    const height = 96;
    const left = M + 18;
    const top = y - 6;
    const bottom = top - height;
    for (const v of [0, 5, 10]) {
      const gy = bottom + (v / 10) * height;
      page.drawLine({ start: { x: left, y: gy }, end: { x: W - M, y: gy }, thickness: 0.6, color: line });
      page.drawText(String(v), { x: M, y: gy - 3, size: 8, font: regular, color: muted });
    }
    const first = fromISODate(report.from).getTime();
    const span = Math.max(1, fromISODate(report.to).getTime() - first);
    const points = report.pain.map((p) => ({
      x: left + 4 + ((fromISODate(p.iso).getTime() - first) / span) * (W - M - left - 8),
      y: bottom + (p.value / 10) * height,
    }));
    points.forEach((p, i) => {
      if (i) page.drawLine({ start: points[i - 1], end: p, thickness: 1.6, color: accent });
    });
    points.forEach((p) => page.drawCircle({ x: p.x, y: p.y, size: 2.6, color: accent }));
    page.drawText(printable(formatShortDate(report.from)), { x: left, y: bottom - 13, size: 8, font: regular, color: muted });
    const end = printable(formatShortDate(report.to));
    page.drawText(end, { x: W - M - regular.widthOfTextAtSize(end, 8), y: bottom - 13, size: 8, font: regular, color: muted });
    y = bottom - 18;
  }

  heading('What I did', 80);
  const cols = [
    { title: 'Routine', x: M, width: 158 },
    { title: 'Plan', x: M + 168, width: 176 },
    { title: 'Days done', x: M + 354, width: 60 },
    { title: 'Sessions', x: M + 414, width: 50 },
    { title: 'Pain', x: M + 468, width: 40 },
  ];
  const tableHead = () => {
    y -= 12;
    cols.forEach((c) => page.drawText(c.title, { x: c.x, y, size: 9, font: bold, color: muted }));
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: line });
  };
  tableHead();
  if (report.routines.length === 0) write('No routines in this period.', { color: muted });
  for (const r of report.routines) {
    const cells = [r.name, r.plan, String(r.days), String(r.sessions), r.pain].map((t, i) =>
      wrap(t, i ? regular : bold, 9.5, cols[i].width),
    );
    const height = Math.max(...cells.map((c) => c.length)) * 13 + 7;
    const before = page;
    room(height);
    if (page !== before) tableHead();
    cells.forEach((lines, i) =>
      lines.forEach((l, j) =>
        page.drawText(l, { x: cols[i].x, y: y - 13 * (j + 1), size: 9.5, font: i ? regular : bold, color: ink }),
      ),
    );
    y -= height;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: line });
  }

  if (report.notes.length) {
    heading('What I noticed');
    for (const n of report.notes) {
      room(34);
      y -= 3;
      write(`${n.date} · ${n.routine}${n.pain === null ? '' : ` · pain ${n.pain}/10`}`, { size: 9, color: muted });
      write(n.text);
    }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText('Logged by the patient in My First Physio. Not a clinical assessment.', {
      x: M, y: 30, size: 8, font: regular, color: muted,
    });
    const n = `Page ${i + 1} of ${pages.length}`;
    p.drawText(n, { x: W - M - regular.widthOfTextAtSize(n, 8), y: 30, size: 8, font: regular, color: muted });
  });

  return doc.save();
}
