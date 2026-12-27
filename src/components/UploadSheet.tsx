'use client';

import { useState } from 'react';
import { scanRoutine } from '@/lib/ai';
import { errorMessage } from '@/lib/errors';
import { usePhysio } from '@/hooks/usePhysio';
import { Sheet } from './ui/Sheet';
import { useToast } from './ui/Toast';
import { ErrorNote } from './ui/Controls';
import { AiConsent } from './AiConsent';
import { PhotoStrip, usePhotos } from './PhotoPicker';
import { SuggestionList, picked, toPicks, type Pick } from './SuggestionList';
import { CameraIcon, PencilIcon, PlusIcon } from './icons';

/** "Upload your routine": photo or pasted text in, checked routines out. */
export function UploadSheet({ onClose, onManual }: { onClose: () => void; onManual: () => void }) {
  const { profile, addRoutines } = usePhysio();
  const toast = useToast();
  const photos = usePhotos();
  const [text, setText] = useState('');
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [unclear, setUnclear] = useState<string | null>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const consented = Boolean(profile?.ai_consent_at);
  const count = picks ? picked(picks).length : 0;

  const read = async () => {
    setBusy('reading');
    setError(null);
    try {
      const result = await scanRoutine(text, photos.photos);
      if (result.routines.length === 0) {
        setError(result.unclear ?? "We couldn't find any exercises there. Try a clearer photo, or add them by hand.");
      } else {
        setPicks(toPicks(result.routines));
        setUnclear(result.unclear);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!picks) return;
    const drafts = picked(picks);
    if (drafts.some((d) => !d.name.trim())) {
      setError('One of them needs a name.');
      return;
    }
    setBusy('saving');
    setError(null);
    try {
      await addRoutines(drafts);
      toast(drafts.length === 1 ? '1 routine saved' : `${drafts.length} routines saved`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const manual = (
    <button type="button" className="btn-ghost w-full" onClick={onManual}>
      <PencilIcon className="h-[18px] w-[18px]" />
      Add one by hand instead
    </button>
  );

  if (!consented) {
    return (
      <Sheet title="Upload your routine" onClose={onClose}>
        <AiConsent
          what="Take a photo of your exercise sheet and AI turns it into your checklist."
          onDecline={{ label: 'Add by hand instead', run: onManual }}
        />
      </Sheet>
    );
  }

  if (picks) {
    return (
      <Sheet
        title={picks.length === 1 ? 'We found 1 routine' : `We found ${picks.length} routines`}
        onClose={onClose}
        canClose={() => busy !== 'saving' && window.confirm('Close without saving these?')}
        footer={
          <div className="space-y-3">
            <ErrorNote>{error}</ErrorNote>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary" disabled={busy !== null} onClick={() => setPicks(null)}>
                Back
              </button>
              <button type="button" className="btn-primary flex-1" disabled={busy !== null || count === 0} onClick={() => void save()}>
                {busy ? 'Saving…' : count === 1 ? 'Save 1 routine' : `Save ${count} routines`}
              </button>
            </div>
          </div>
        }
      >
        <p className="mb-4 text-[15px] text-muted">
          Check these against your sheet. Tap one to fix it, or untick it to leave it out.
        </p>
        {unclear && (
          <p className="mb-4 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[14px] text-warn-soft-fg">{unclear}</p>
        )}
        <SuggestionList picks={picks} onChange={setPicks} />
      </Sheet>
    );
  }

  const nothing = photos.photos.length === 0 && !text.trim();
  return (
    <Sheet
      title="Upload your routine"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          <ErrorNote>{error ?? photos.error}</ErrorNote>
          <button
            type="button"
            className="btn-primary w-full"
            disabled={nothing || busy !== null || photos.reading}
            onClick={() => void read()}
          >
            {busy ? 'Reading your routine…' : 'Read my routine'}
          </button>
          {manual}
        </div>
      }
    >
      {photos.field}
      <div className={`space-y-5 transition-opacity ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        {photos.photos.length === 0 ? (
          <button
            type="button"
            onClick={photos.open}
            className="focus-ring flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-accent/40 bg-surface px-5 py-8 text-center transition active:scale-[0.99]"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-fg">
              <CameraIcon className="h-7 w-7" />
            </span>
            <span>
              <span className="block text-[17px] font-semibold text-ink">
                {photos.reading ? 'Opening photo…' : 'Take or choose a photo'}
              </span>
              <span className="mt-1 block text-[14px] text-muted">
                Your exercise sheet, a printout or handwritten notes. Up to 3.
              </span>
            </span>
          </button>
        ) : (
          <PhotoStrip photos={photos.photos} onRemove={photos.remove}>
            {!photos.full && (
              <button
                type="button"
                onClick={photos.open}
                aria-label="Add another photo"
                className="focus-ring flex h-20 w-20 items-center justify-center rounded-xl border-2 border-dashed border-line text-muted active:scale-95"
              >
                <PlusIcon className="h-6 w-6" />
              </button>
            )}
          </PhotoStrip>
        )}

        <label className="block">
          <span className="mb-1.5 block text-[15px] font-medium text-ink">
            {photos.photos.length ? 'Anything to add?' : 'Or type or paste it'}
          </span>
          <textarea
            className="input min-h-[104px] resize-y"
            value={text}
            maxLength={6000}
            placeholder={'Bridges 3x10 every day\nCalf stretch, hold 30 seconds, twice a day'}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      </div>
    </Sheet>
  );
}
