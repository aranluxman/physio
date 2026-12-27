import { getSupabase } from './supabase';
import { cleanDraft, type RoutineDraft } from './routine';
import { todayISO } from './date';

export interface SuggestedRoutine {
  draft: RoutineDraft;
  /** The sheet did not say how often, so the schedule is a guess to check. */
  scheduleGuessed: boolean;
}

export interface CoachReply {
  reply: string;
  urgent: boolean;
  notes: { body: string; category: string; pinned: boolean }[];
  routines: SuggestedRoutine[];
  appointment: { localTime: string; location: string | null } | null;
}

/** An error that also knows whether to show the "get help now" warning. */
export class AiError extends Error {
  constructor(message: string, readonly urgent = false) {
    super(message);
  }
}

async function call(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await getSupabase().functions.invoke('physio-ai', {
    body: { ...body, today: todayISO() },
  });
  if (!error) return data ?? {};
  // supabase-js keeps the function's own answer on the error.
  const response = (error as { context?: Response }).context;
  const detail = await response?.json?.().catch(() => null);
  if (detail?.error) throw new AiError(String(detail.error), detail.urgent === true);
  throw new AiError('Could not reach the AI. Check your connection and try again.');
}

/** Everything the AI sends goes through the same checks as a typed-in routine. */
function routines(raw: unknown): SuggestedRoutine[] {
  return (Array.isArray(raw) ? raw : []).flatMap((r) => {
    const draft = cleanDraft(r);
    return draft ? [{ draft, scheduleGuessed: r?.scheduleGuessed === true }] : [];
  });
}

export async function scanRoutine(text: string, images: string[]) {
  const data = await call({ action: 'scan', text, images });
  return {
    routines: routines(data.routines),
    unclear: typeof data.unclear === 'string' ? data.unclear : null,
  };
}

export async function askCoach(
  text: string,
  images: string[],
  history: { role: string; body: string }[],
): Promise<CoachReply> {
  const data = await call({ action: 'chat', text, images, history });
  const appointment = data.appointment as CoachReply['appointment'];
  return {
    reply: String(data.reply ?? '').trim() || "I couldn't come up with an answer. Try asking another way.",
    urgent: data.urgent === true,
    notes: (Array.isArray(data.notes) ? data.notes : []).filter((n) => n?.body?.trim()),
    routines: routines(data.routines),
    appointment:
      appointment && !Number.isNaN(new Date(appointment.localTime).getTime()) ? appointment : null,
  };
}

export async function writeSummary(days: number): Promise<string> {
  return String((await call({ action: 'summary', days })).summary ?? '');
}
