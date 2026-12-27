'use client';

import { useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { usePhysio } from '@/hooks/usePhysio';
import { writeSummary } from '@/lib/ai';
import { errorMessage } from '@/lib/errors';
import { buildReport, losesLetters, renderReport } from '@/lib/report';
import { canShareFile, downloadFile, shareFile } from '@/lib/share';
import { displayName } from '@/lib/user';
import { Sheet } from './ui/Sheet';
import { ErrorNote, Segmented } from './ui/Controls';
import { DownloadIcon, ShareIcon, SparkleIcon } from './icons';

type Weeks = '2' | '4' | '12';

/** Build the PDF first, then share it: phones only open the share menu straight from a tap. */
export function ReportSheet({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { profile, exercises, logs, skips, today } = usePhysio();
  const [weeks, setWeeks] = useState<Weeks>('4');
  const [summary, setSummary] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'writing' | 'building' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const report = useMemo(
    () =>
      buildReport({
        name: displayName(user), profile, exercises, logs, skips, today,
        days: Number(weeks) * 7, summary,
      }),
    [user, profile, exercises, logs, skips, today, weeks, summary],
  );
  const lossy = useMemo(
    () => [report.name, report.summary, ...report.about, ...report.routines.map((r) => r.name), ...report.notes.map((n) => n.text)].some(losesLetters),
    [report],
  );

  const change = (apply: () => void) => {
    apply();
    setFile(null);
    setError(null);
  };

  const run = async (kind: 'writing' | 'building', action: () => Promise<void>) => {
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

  const build = () =>
    run('building', async () => {
      const bytes = await renderReport(report);
      setFile(new File([bytes as BlobPart], `physio-report-${today}.pdf`, { type: 'application/pdf' }));
    });

  const sharable = file && canShareFile(file);

  return (
    <Sheet
      title="Send to my physio"
      onClose={onClose}
      footer={
        <div className="space-y-2.5">
          <ErrorNote>{error}</ErrorNote>
          {!file ? (
            <button type="button" className="btn-primary w-full" disabled={busy !== null} onClick={() => void build()}>
              {busy === 'building' ? 'Making your report…' : 'Make the report'}
            </button>
          ) : (
            <>
              {sharable && (
                <button
                  type="button"
                  className="btn-primary w-full"
                  onClick={() =>
                    void shareFile(file, 'My physio progress report').catch((err) => setError(errorMessage(err)))
                  }
                >
                  <ShareIcon className="h-5 w-5" />
                  Send it
                </button>
              )}
              <button
                type="button"
                className={sharable ? 'btn-secondary w-full' : 'btn-primary w-full'}
                onClick={() => downloadFile(file)}
              >
                <DownloadIcon className="h-5 w-5" />
                Download the PDF
              </button>
              {!sharable && (
                <p className="text-center text-[14px] text-muted">
                  Then attach it to an email
                  {profile?.physio_email && (
                    <>
                      {' '}to{' '}
                      <a
                        className="font-medium text-accent underline underline-offset-2"
                        href={`mailto:${encodeURIComponent(profile.physio_email)}?subject=${encodeURIComponent('My physio progress report')}`}
                      >
                        {profile.physio_email}
                      </a>
                    </>
                  )}
                  .
                </p>
              )}
            </>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        <Segmented
          label="How far back"
          value={weeks}
          options={[
            { value: '2', label: '2 weeks' },
            { value: '4', label: '4 weeks' },
            { value: '12', label: '12 weeks' },
          ]}
          onChange={(w) => change(() => setWeeks(w))}
        />

        <dl className="card grid grid-cols-2 gap-x-4 gap-y-3 p-4">
          {report.stats.map((s) => (
            <div key={s.label}>
              <dt className="text-[13px] text-muted">{s.label}</dt>
              <dd className="text-[17px] font-semibold tabular-nums text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>

        <div>
          <label htmlFor="report-summary" className="mb-1.5 block text-[15px] font-medium text-ink">
            How has it been going? <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="report-summary"
            className="input min-h-[120px] resize-y"
            value={summary}
            maxLength={2000}
            placeholder="Less pinching this month. Side planks still hurt."
            onChange={(e) => change(() => setSummary(e.target.value))}
          />
          {profile?.ai_consent_at && (
            <button
              type="button"
              className="btn-ghost -ml-3 mt-1 !px-3 !text-accent"
              disabled={busy !== null || report.routines.length === 0}
              onClick={() =>
                void run('writing', async () => {
                  const text = await writeSummary(Number(weeks) * 7);
                  change(() => setSummary(text));
                })
              }
            >
              <SparkleIcon className="h-[18px] w-[18px]" />
              {busy === 'writing' ? 'Writing…' : summary ? 'Rewrite it with AI' : 'Write it for me'}
            </button>
          )}
        </div>

        <p className="text-[14px] leading-relaxed text-muted">
          The report also lists each routine, a pain chart and your notes. Nobody sees it until you send it.
        </p>
        {lossy && (
          <p className="rounded-xl bg-warn-soft px-3.5 py-2.5 text-[14px] text-warn-soft-fg">
            Some of your text uses letters the PDF can&rsquo;t show. They&rsquo;ll appear as question marks.
          </p>
        )}
      </div>
    </Sheet>
  );
}
