/** Raw messages people actually hit, in words that say what to do next. */
const FRIENDLY: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed/i, 'You look offline. Check your connection and try again.'],
  [/invalid login credentials/i, 'That email and password do not match.'],
  [/token has expired or is invalid/i, 'That code is wrong or has expired. Check it, or send a new email.'],
  [/for security purposes.*after (\d+) second/i, 'You just asked for one. Wait a minute, then try again.'],
  [/rate limit/i, 'Too many tries for now. Wait a few minutes and try again.'],
  [/signups not allowed/i, 'New accounts are closed right now.'],
  [/error sending/i, 'The email could not be sent. Try again in a few minutes.'],
];

/** Turn anything thrown by supabase-js or the network into a readable string. */
export function errorMessage(error: unknown): string {
  const raw = rawMessage(error);
  return FRIENDLY.find(([pattern]) => pattern.test(raw))?.[1] ?? raw;
}

function rawMessage(error: unknown): string {
  if (!error) return 'Something went wrong.';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Something went wrong.';
}
