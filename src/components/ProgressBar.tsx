interface Props {
  percent: number;
  completed: number;
  required: number;
}

/** How much of today is done: one number and one bar. */
export function ProgressBar({ percent, completed, required }: Props) {
  const remaining = Math.max(0, required - completed);

  if (required === 0) {
    return (
      <>
        <p className="text-xl font-bold tracking-[-0.018em] text-ink">Rest day</p>
        <p className="mt-1 text-[15px] text-muted">Nothing is due today.</p>
      </>
    );
  }
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xl font-bold tracking-[-0.018em] text-ink">
          {remaining} {completed ? 'left' : 'to do'} today
        </p>
        <p className="text-[15px] tabular-nums text-muted">
          {completed} of {required} done
        </p>
      </div>
      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-accent-soft"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Today's sessions done"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
    </>
  );
}
