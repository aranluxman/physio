'use client';

import { useState } from 'react';
import type { Exercise } from '@/lib/types';
import { EMPTY_DRAFT, exerciseToDraft, type RoutineDraft } from '@/lib/routine';
import { errorMessage } from '@/lib/errors';
import { usePhysio } from '@/hooks/usePhysio';
import { Sheet } from './ui/Sheet';
import { useToast } from './ui/Toast';
import { ErrorNote } from './ui/Controls';
import { RoutineForm } from './RoutineForm';

/** Add a routine by hand, or edit one. */
export function RoutineSheet({
  exercise,
  start,
  onClose,
}: {
  exercise?: Exercise;
  start?: Partial<RoutineDraft>;
  onClose: () => void;
}) {
  const { exercises, saveRoutine, addRoutines } = usePhysio();
  const toast = useToast();
  const [initial] = useState<RoutineDraft>(() =>
    exercise ? exerciseToDraft(exercise) : { ...EMPTY_DRAFT, ...start },
  );
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError('Give it a name first.');
      return;
    }
    const clash = exercises.some(
      (e) => !e.archived_at && e.id !== exercise?.id && e.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (clash) {
      setError(`You already have a routine called ${name}. Use another name, or edit that one.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (exercise) await saveRoutine(exercise.id, draft);
      else await addRoutines([draft]);
      toast(exercise ? 'Saved' : `${name} added`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  return (
    <Sheet
      title={exercise ? 'Edit routine' : 'Add a routine'}
      onClose={onClose}
      canClose={() => !dirty || window.confirm('Close without saving?')}
      footer={
        <div className="space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : exercise ? 'Save changes' : 'Add routine'}
          </button>
        </div>
      }
    >
      <RoutineForm draft={draft} onChange={setDraft} autoFocus={!exercise} />
    </Sheet>
  );
}
