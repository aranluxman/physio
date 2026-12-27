'use client';

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getSupabase } from '@/lib/supabase';
import { unsubscribeThisDevice } from '@/lib/push';
import { errorMessage } from '@/lib/errors';
import { Sheet } from './ui/Sheet';
import { ErrorNote } from './ui/Controls';

/** The one action that cannot be undone, so it asks for a typed word. */
export function DeleteAccount() {
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Data gone, but the empty sign-in could not be removed. */
  const [loginKept, setLoginKept] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await unsubscribeThisDevice().catch(() => {});
      const { data: loginRemoved, error: e } = await getSupabase().rpc('physio_delete_my_account');
      if (e) throw e;
      if (loginRemoved === true) await signOut();
      else {
        setLoginKept(true);
        setBusy(false);
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="btn-ghost !text-danger" onClick={() => setOpen(true)}>
        Delete my data
      </button>
      {loginKept && (
        <Sheet
          title="Your data is gone"
          onClose={() => void signOut()}
          footer={
            <button type="button" className="btn-primary w-full" onClick={() => void signOut()}>
              Sign out
            </button>
          }
        >
          <p className="text-[15px] leading-relaxed text-muted">
            Everything you logged has been deleted. Your email address is still on our sign-in list, because that list
            is shared with our other apps. Ask us to remove it if you want that gone too.
          </p>
        </Sheet>
      )}
      {open && !loginKept && (
        <Sheet
          title="Delete everything?"
          onClose={() => {
            setOpen(false);
            setWord('');
          }}
          canClose={() => !busy}
          footer={
            <div className="space-y-3">
              <ErrorNote>{error}</ErrorNote>
              <button
                type="button"
                className="btn w-full bg-danger text-canvas"
                disabled={busy || word.trim().toLowerCase() !== 'delete'}
                onClick={() => void remove()}
              >
                {busy ? 'Deleting…' : 'Delete for good'}
              </button>
            </div>
          }
        >
          <p className="text-[15px] leading-relaxed text-muted">
            This wipes your routines, history, notes, appointments, answers and chats from My First Physio. It
            can&rsquo;t be undone. To keep a copy, export your data from History first.
          </p>
          <label className="mt-5 block">
            <span className="mb-1.5 block text-[15px] font-medium text-ink">Type “delete” to confirm</span>
            <input className="input" value={word} autoCapitalize="none" autoComplete="off" onChange={(e) => setWord(e.target.value)} />
          </label>
        </Sheet>
      )}
    </>
  );
}
