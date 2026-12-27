'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { daysBetween, formatShortDate } from '@/lib/date';

export interface PainPoint {
  iso: string;
  /** Average of every level logged that day. */
  value: number;
}

const HEIGHT = 170;
const LEFT = 24;
const RIGHT = 14;
const TOP = 12;
const BOTTOM = 26;

const show = (n: number) => String(Math.round(n * 10) / 10);

/** Average pain per day. Days without a level simply have no dot. */
export function PainChart({ points, from, to }: { points: PainPoint[]; from: string; to: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const placed = useMemo(() => {
    const span = Math.max(1, daysBetween(from, to));
    return points.map((p) => ({
      ...p,
      x: LEFT + 6 + (daysBetween(from, p.iso) / span) * Math.max(0, width - LEFT - RIGHT - 6),
      y: TOP + (1 - p.value / 10) * (HEIGHT - TOP - BOTTOM),
    }));
  }, [points, from, to, width]);

  const pick = (clientX: number) => {
    const x = clientX - (wrap.current?.getBoundingClientRect().left ?? 0);
    let best = 0;
    placed.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(placed[best].x - x)) best = i;
    });
    setActive(best);
  };

  const last = placed.length - 1;
  const at = active === null ? null : placed[active];

  return (
    <div>
      <div
        ref={wrap}
        className="focus-ring relative touch-pan-y rounded-lg"
        style={{ height: HEIGHT }}
        tabIndex={0}
        role="img"
        aria-label={`Average pain by day. Latest: ${show(points[last].value)} out of 10 on ${formatShortDate(points[last].iso)}. Use the arrow keys to read each day.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((a) => a ?? last)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setActive((a) => Math.min(last, Math.max(0, (a ?? last) + (e.key === 'ArrowRight' ? 1 : -1))));
        }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="overflow-visible">
            {[0, 5, 10].map((v) => {
              const y = TOP + (1 - v / 10) * (HEIGHT - TOP - BOTTOM);
              return (
                <g key={v}>
                  <line x1={LEFT} x2={width} y1={y} y2={y} className="stroke-line" strokeWidth="1" />
                  <text x={LEFT - 8} y={y + 4} textAnchor="end" className="fill-muted text-[12px] tabular-nums">
                    {v}
                  </text>
                </g>
              );
            })}
            <text x={LEFT} y={HEIGHT - 4} className="fill-muted text-[12px]">
              {formatShortDate(from)}
            </text>
            <text x={width} y={HEIGHT - 4} textAnchor="end" className="fill-muted text-[12px]">
              Today
            </text>
            {at && (
              <line x1={at.x} x2={at.x} y1={TOP} y2={HEIGHT - BOTTOM} className="stroke-faint" strokeWidth="1" />
            )}
            <polyline
              points={placed.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-accent"
            />
            {placed.map((p, i) =>
              // Many days would be a wall of dots: keep the end and the one being read.
              placed.length <= 10 || i === last || i === active ? (
                <circle
                  key={p.iso}
                  cx={p.x}
                  cy={p.y}
                  r={i === active ? 6 : 4}
                  strokeWidth="2"
                  className="fill-accent stroke-surface"
                />
              ) : null,
            )}
          </svg>
        )}
        {at && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-surface px-2.5 py-1.5 shadow-raised"
            style={{ left: Math.min(Math.max(0, at.x - 55), Math.max(0, width - 118)), minWidth: 110 }}
          >
            <p className="text-[15px] font-semibold text-ink">{show(at.value)} out of 10</p>
            <p className="text-[13px] text-muted">{formatShortDate(at.iso)}</p>
          </div>
        )}
      </div>
      <details className="mt-2">
        <summary className="focus-ring inline-flex min-h-[44px] cursor-pointer list-none items-center rounded-lg text-[14px] font-medium text-accent [&::-webkit-details-marker]:hidden">
          See the numbers
        </summary>
        <table className="w-full text-left text-[14px]">
          <thead className="text-muted">
            <tr>
              <th className="py-1.5 font-medium">Day</th>
              <th className="py-1.5 text-right font-medium">Average pain</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums text-ink">
            {[...points].reverse().map((p) => (
              <tr key={p.iso}>
                <td className="py-1.5">{formatShortDate(p.iso)}</td>
                <td className="py-1.5 text-right">{show(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
