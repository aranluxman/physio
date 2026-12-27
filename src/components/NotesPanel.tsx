'use client';

import { useState } from 'react';
import type { TherapistNote } from '@/lib/types';
import { usePhysio } from '@/hooks/usePhysio';
import { errorMessage } from '@/lib/errors';
import { formatShortDate } from '@/lib/date';
import { Sheet } from './ui/Sheet';
import { useToast } from './ui/Toast';
import { ErrorNote, Switch } from './ui/Controls';
import { PinIcon, PlusIcon } from './icons';

const CATEGORIES = ['Status', 'Focus', 'Technique', 'General'];

/** Everything the physio has said, typed in here or logged by the coach. */
export function NotesPanel() {
  const { notes } = usePhysio();
  const [open, setOpen] = useState<TherapistNote | 'new' | null>(null);

  return (
    <div className="space-y-4">
      <button type="button" className="btn-primary w-full" onClick={() => setOpen('new')}>
        <PlusIcon className="h-5 w-5" />
        Add a note
      </button>

      {notes.length === 0 ? (
        <p className="py-4 text-center text-[15px] leading-relaxed text-muted">
          No notes yet. Write down what your physio tells you here, or tell the coach and it will sort it out for you.
        </p>
      ) : (
        <ul className="card divide-y divide-line">
          {notes.map((note) => (
            <li key={note.id}>
              <button
                type="button"
                onClick={() => setOpen(note)}
                className="focus-ring w-full rounded-2xl px-5 py-4 text-left"
              >
                <span className="block whitespace-pre-line text-[15px] leading-relaxed text-ink">{note.body}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                  {note.is_pinned && <PinIcon className="h-3.5 w-3.5 text-accent" />}
                  {note.is_pinned && <span className="sr-only">Pinned. </span>}
                  {note.category} · {formatShortDate(note.noted_on)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && <NoteSheet note={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NoteSheet({ note, onClose }: { note?: TherapistNote; onClose: () => void }) {
  const { saveNote, deleteNote, addNotes } = usePhysio();
  const toast = useToast();
  const [body, setBody] = useState(note?.body ?? '');
  const [category, setCategory] = useState(note?.category ?? 'General');
  const [pinned, setPinned] = useState(note?.is_pinned ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const options = CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES];
  const dirty = body !== (note?.body ?? '');

  return (
    <Sheet
      title={note ? 'Edit note' : 'Add a note'}
      onClose={onClose}
      canClose={() => !dirty || window.confirm('Close without saving?')}
      footer={
        <div className="space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            {note && (
              <button
                type="button"
                className="btn-ghost !text-danger"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await deleteNote(note.id);
                    toast('Note deleted', {
                      action: {
                        label: 'Undo',
                        run: () =>
                          void addNotes([{ body: note.body, category: note.category, is_pinned: note.is_pinned }]),
                      },
                    });
                  })
                }
              >
                Delete
              </button>
            )}
            <button
              type="button"
              className="btn-primary flex-1"
              disabled={busy || !body.trim()}
              onClick={() =>
                void run(() => saveNote({ id: note?.id, body: body.trim(), category, is_pinned: pinned }))
              }
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <label className="block">
          <span className="mb-1.5 block text-[15px] font-medium text-ink">What did your physio say?</span>
          <textarea
            className="input min-h-[120px] resize-y"
            value={body}
            maxLength={4000}
            autoFocus={!note}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <div role="radiogroup" aria-label="Type of note" className="flex flex-wrap gap-2">
          {options.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={category === c} className="choice" onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <Switch label="Show it on Today" hint="For the things you want to remember every day." checked={pinned} onChange={setPinned} />
      </div>
    </Sheet>
  );
}
