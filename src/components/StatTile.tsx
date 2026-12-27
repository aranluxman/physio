import type { ReactNode } from 'react';

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="px-1">
      <p className="text-[14px] text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tracking-[-0.02em] text-ink">{value}</p>
      {hint && <p className="text-[13px] text-faint">{hint}</p>}
    </div>
  );
}
