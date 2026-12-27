import { getSupabase } from './supabase';

/** Turn reminders off on this device and forget its address. */
export async function unsubscribeThisDevice(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  const { endpoint } = sub;
  // Forget it on the server first: this needs the session that is about to end.
  await getSupabase().from('physio_push_subscriptions').delete().eq('endpoint', endpoint);
  await sub.unsubscribe();
}
