'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The project's URL and anon key live here, in the repo, rather than in the
 * host's build environment. Both are public by design: they ship in every
 * browser bundle, and row level security is what protects the data.
 *
 * They used to come from Cloudflare build variables. When the publishable key
 * those variables pointed at was deleted in Supabase, every request failed
 * with "Unregistered API key" and nobody could sign in. Keeping the values
 * next to the code means a rebuild can never pick up a stale key again.
 *
 * Never put the service_role or secret key here: those bypass RLS.
 */
const SUPABASE_URL = 'https://zciulgqkqusjxomyapcz.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpjaXVsZ3FrcXVzanhvbXlhcGN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg5MDc5ODgsImV4cCI6MjA5NDQ4Mzk4OH0.bTD_xfUpDTu_LG8uSuj2bhV7l1VnxNR5WwPOFyrG2a8';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in src/lib/supabase.ts.',
    );
  }
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

/**
 * Is "Continue with Google" switched on for this project? The button only
 * shows when it is, because tapping it otherwise lands on a page of raw JSON.
 */
export async function isGoogleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    });
    return res.ok && (await res.json())?.external?.google === true;
  } catch {
    return false;
  }
}
