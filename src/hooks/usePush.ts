'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { deviceTimeZone } from '@/lib/date';
import { unsubscribeThisDevice } from '@/lib/push';
import { useAuth } from './useAuth';

export type PushState =
  | 'unsupported'   // browser has no Push API
  | 'needs-install' // iPhone or iPad: works once added to the Home Screen
  | 'checking'
  | 'off'           // supported, not subscribed
  | 'on'            // subscribed on this device
  | 'blocked';      // permission denied at the OS/browser level

/** VAPID public keys travel as base64url; PushManager wants raw bytes. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** iPhones only allow notifications for sites added to the Home Screen. */
function needsInstall(): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // iPadOS calls itself a Mac.
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return ios && !window.matchMedia('(display-mode: standalone)').matches;
}

/** Tell the server where to reach this device. */
async function saveSubscription(sub: PushSubscription): Promise<void> {
  const raw = sub.toJSON();
  if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys.auth) {
    throw new Error('The browser returned an incomplete subscription.');
  }
  const { error } = await getSupabase().rpc('physio_save_push_subscription', {
    p_endpoint: raw.endpoint,
    p_p256dh: raw.keys.p256dh,
    p_auth: raw.keys.auth,
    p_timezone: deviceTimeZone(),
    p_user_agent: navigator.userAgent,
  });
  if (error) throw error;
}

/** Was this subscription made with the server's current key? */
function matchesKey(sub: PushSubscription, key: Uint8Array): boolean {
  const used = sub.options.applicationServerKey;
  if (!used) return false;
  const bytes = new Uint8Array(used);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

export function usePush() {
  const { user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<PushState>('checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Work out where we stand without prompting for anything.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supported()) {
        if (!cancelled) setState(needsInstall() ? 'needs-install' : 'unsupported');
        return;
      }
      if (Notification.permission === 'denied') {
        if (!cancelled) setState('blocked');
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        // The browser can be subscribed while the server has no record of it,
        // which looks "on" and never buzzes. Saving again on every visit heals
        // that, and keeps the timezone right when someone travels.
        if (sub && userId) await saveSubscription(sub);
        if (!cancelled) setState(sub ? 'on' : 'off');
      } catch {
        if (!cancelled) setState('off');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (!supported()) {
        setState(needsInstall() ? 'needs-install' : 'unsupported');
        return;
      }

      // Must follow a user gesture, which is why this lives behind a button.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      const supabase = getSupabase();

      // Ask the server for the VAPID public key. The function generates the
      // pair on first call and keeps the private half; nothing secret is ever
      // shipped to the browser.
      const { data: initData, error: initError } = await supabase.functions.invoke(
        'physio-push',
        { body: { action: 'init' } },
      );
      if (initError) throw initError;
      const publicKey: string | undefined = initData?.publicKey;
      if (!publicKey) throw new Error('The server did not return a push key.');

      const key = urlBase64ToUint8Array(publicKey);
      let sub = await reg.pushManager.getSubscription();
      if (sub && !matchesKey(sub, key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key as BufferSource,
      });
      await saveSubscription(sub);

      setState('on');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await unsubscribeThisDevice();
      setState('off');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  /** Send a sample to this person's devices. Resolves to how many got it. */
  const test = useCallback(async (): Promise<number> => {
    const { data, error: e } = await getSupabase().functions.invoke('physio-push', {
      body: { action: 'test' },
    });
    if (e) throw e;
    return Number(data?.sent ?? 0);
  }, []);

  return { state, busy, error, enable, disable, test };
}
