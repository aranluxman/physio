'use client';

import { useRef, useState } from 'react';
import { usePhysio } from '@/hooks/usePhysio';
import { errorMessage } from '@/lib/errors';
import { downloadFile } from '@/lib/share';
import { MAX_IMPORT_BYTES, parseImport, type ImportPlan } from '@/lib/transfer';
import { Sheet } from './ui/Sheet';
import { useToast } from './ui/Toast';
import { ErrorNote } from './ui/Controls';
import { DownloadIcon, UploadIcon } from './icons';

const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

/** Take your data out, or bring it back in. */
export function DataCard() {
  const { exportData, importData, today } = usePhysio();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'export' | 'import', action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const read = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('That file is too big to be one of our exports.');
      setPlan(parseImport(await file.text()));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <section className="card p-5" aria-labelledby="your-data">
      <h2 id="your-data" className="section-title">Your data</h2>
      <p className="mt-1 text-[15px] text-muted">
        Export saves everything you&rsquo;ve logged to a file. Import adds a file back in, without changing
        what&rsquo;s here.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy !== null}
          onClick={() =>
            void run('export', async () => {
              const data = JSON.stringify(await exportData(), null, 2);
              downloadFile(new File([data], `my-first-physio-${today}.json`, { type: 'application/json' }));
              toast('Exported');
            })
          }
        >
          <DownloadIcon className="h-[18px] w-[18px]" />
          {busy === 'export' ? 'Exporting…' : 'Export'}
        </button>
        <button type="button" className="btn-secondary" disabled={busy !== null} onClick={() => input.current?.click()}>
          <UploadIcon className="h-[18px] w-[18px]" />
          Import
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void read(e.target.files?.[0])}
        />
      </div>
      {!plan && error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}

      {plan && (
        <Sheet
          title="Import this file?"
          onClose={() => setPlan(null)}
          canClose={() => busy === null}
          footer={
            <div className="space-y-3">
              <ErrorNote>{error}</ErrorNote>
              <button
                type="button"
                className="btn-primary w-full"
                disabled={busy !== null}
                onClick={() =>
                  void run('import', async () => {
                    await importData(plan);
                    toast('Imported');
                    setPlan(null);
                  })
                }
              >
                {busy ? 'Importing…' : 'Import'}
              </button>
            </div>
          }
        >
          <ul className="card divide-y divide-line text-[15px] text-ink">
            {[
              count(plan.routines.length, 'routine'),
              count(plan.sessions.length, 'logged session'),
              count(plan.notes.length, 'physio note'),
              count(plan.appointments.length, 'appointment'),
            ].map((line) => (
              <li key={line} className="px-4 py-3 tabular-nums">{line}</li>
            ))}
          </ul>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">
            Anything you already have is skipped, so importing the same file twice is safe.
            {plan.ignored > 0 && ` ${count(plan.ignored, 'line')} in the file didn't make sense and will be left out.`}
          </p>
        </Sheet>
      )}
    </section>
  );
}
