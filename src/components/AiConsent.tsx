'use client';

import { useState } from 'react';
import Link from 'next/link';
import { errorMessage } from '@/lib/errors';
import { usePhysio } from '@/hooks/usePhysio';
import { ErrorNote } from './ui/Controls';
import { SparkleIcon } from './icons';

/** Asked once, before the first photo or message leaves the phone. */
export function AiConsent({ what, onDecline }: { what: string; onDecline?: { label: string; run: () => void } }) {
  const { saveProfile } = usePhysio();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
        <SparkleIcon className="h-6 w-6" />
      </span>
      <div className="space-y-2 text-[15px] leading-relaxed text-muted">
        <p className="text-[17px] font-semibold text-ink">{what}</p>
        <p>
          To do that, your photos and messages, plus your routines and recent history, are sent to OpenAI, the
          company that runs the AI. We don&rsquo;t keep your photos.
        </p>
        <p>
          It can make mistakes, and it isn&rsquo;t a physio. You check everything before it&rsquo;s saved. More in
          the{' '}
          <Link href="/privacy/" className="font-medium text-accent underline underline-offset-2">
            privacy page
          </Link>
          .
        </p>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await saveProfile({ ai_consent_at: new Date().toISOString() });
            } catch (err) {
              setError(errorMessage(err));
              setBusy(false);
            }
          }}
        >
          {busy ? 'Turning on…' : 'Turn on AI'}
        </button>
        {onDecline && (
          <button type="button" className="btn-ghost" onClick={onDecline.run}>
            {onDecline.label}
          </button>
        )}
      </div>
    </div>
  );
}
