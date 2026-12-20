'use client';

import { useState, type FormEvent } from 'react';
import type { TherapistNote } from '@/lib/types';
import type { NoteInput } from '@/hooks/usePhysio';
import { errorMessage } from '@/lib/errors';
import { PencilIcon, PlusIcon } from './icons';

const CATEGORIES = ['Status', 'Focus', 'Technique', 'General'];

interface Props {
  notes: TherapistNote[];
  onSave: (note: NoteInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function NotesPanel({ notes, onSave, onDelete }: Props) {
  /** Which note is open for editing: its id, 'new' for the add form, or null. */
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-faint">
          Therapist notes
        </h2>
        {editing !== 'new' && (
          <button
            type="button"
            className="btn-ghost -my-1.5 px-2.5 py-1.5 text-xs"
            onClick={() => setEditing('new')}
          >
            <PlusIcon className="h-4 w-4" />
            Add note
          </button>
        )}
      </div>

      {notes.length === 0 && editing !== 'new' && (
        <p className="mt-3 text-sm text-muted">No notes yet. Add what your physio tells you.</p>
      )}

      <ul className="mt-3.5 space-y-3.5">
        {notes.map((note) =>
          editing === note.id ? (
            <li key={note.id}>
              <NoteForm
                initial={note}
                onCancel={() => setEditing(null)}
                onSave={async (input) => {
                  await onSave({ ...input, id: note.id });
                  setEditing(null);
                }}
                onDelete={async () => {
                  await onDelete(note.id);
                  setEditing(null);
                }}
              />
            </li>
          ) : (
            <li key={note.id} className="group flex gap-3">
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                  note.is_pinned ? 'bg-accent' : 'bg-line'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm leading-relaxed ${
                    note.is_pinned ? 'font-medium text-ink' : 'text-muted'
                  }`}
                >
                  {note.body}
                </p>
                <span className="mt-1 inline-block text-[11px] font-semibold uppercase tracking-wider text-faint">
                  {note.category}
                </span>
              </div>
              <button
                type="button"
                className="btn-ghost -mr-2 -mt-1 h-8 w-8 shrink-0 p-0"
                onClick={() => setEditing(note.id)}
                aria-label={`Edit note: ${note.body.slice(0, 40)}`}
              >
                <PencilIcon className="h-4 w-4" />
              </button>
            </li>
          ),
        )}
        {editing === 'new' && (
          <li>
            <NoteForm
              onCancel={() => setEditing(null)}
              onSave={async (input) => {
                await onSave(input);
                setEditing(null);
              }}
            />
          </li>
        )}
      </ul>
    </section>
  );
}

function NoteForm({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial?: TherapistNote;
  onSave: (note: NoteInput) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [body, setBody] = useState(initial?.body ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'General');
  const [pinned, setPinned] = useState(initial?.is_pinned ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) {
      setError('Write something first.');
      return;
    }
    void run(() => onSave({ body: text, category, is_pinned: pinned }));
  };

  // Keep any category already in use (e.g. one typed in Supabase) selectable.
  const options = CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES];

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl bg-panel p-3.5">
      <label className="block">
        <span className="sr-only">Note</span>
        <textarea
          className="input min-h-[88px] resize-y text-sm"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="What did your physio say?"
          autoFocus
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          Type
          <select
            className="input w-auto py-1.5 text-sm"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {options.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
          />
          Pin to top
        </label>
      </div>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary px-3.5 py-2" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn-secondary px-3.5 py-2" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {onDelete && (
          <button
            type="button"
            className="btn-ghost ml-auto px-3.5 py-2 text-danger hover:text-danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Delete this note?')) void run(onDelete);
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
