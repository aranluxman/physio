'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CloseIcon } from '../icons';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Sits under the scrolling content, always in reach of a thumb. */
  footer?: ReactNode;
  /** Ask before throwing away typed work. Return false to stay open. */
  canClose?: () => boolean;
}

/** Flicks count: where the sheet would coast to, not where the finger let go. */
const project = (velocity: number) => (velocity / 1000) * (0.99 / (1 - 0.99));

/**
 * A panel that slides up on a phone and pops in on a bigger screen. Render it
 * when it should be open; it plays its exit before calling onClose.
 */
export function Sheet({ title, onClose, children, footer, canClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const drag = useRef<{ startY: number; y: number; t: number; v: number } | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // The page behind must not scroll along.
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = previous;
      dialog.close();
    };
  }, []);

  const requestClose = useCallback(() => {
    if (canClose && !canClose()) return false;
    setClosing(true);
    return true;
  }, [canClose]);

  // Closing is finished by animationend; this covers a browser that skips it.
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(onClose, 260);
    return () => clearTimeout(timer);
    // onClose may change identity while closing; the first one is the right one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  /* Drag the handle to dismiss, tracking the finger 1:1. */
  const move = (y: number) => ref.current?.style.setProperty('--drag', `${y}px`);

  const onPointerDown = (e: PointerEvent) => {
    if (closing || (e.target as HTMLElement).closest('button')) return;
    if (window.matchMedia('(min-width: 640px)').matches) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, y: 0, t: e.timeStamp, v: 0 };
    ref.current?.classList.remove('is-settling');
    ref.current?.classList.add('is-dragging');
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const raw = e.clientY - d.startY;
    // Pulling up past the top resists instead of stopping dead.
    const y = raw >= 0 ? raw : (raw * 0.55 * 200) / (200 + 0.55 * -raw);
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = 0.6 * d.v + 0.4 * (((y - d.y) / dt) * 1000);
    d.y = y;
    d.t = e.timeStamp;
    move(y);
  };
  const onPointerEnd = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const height = ref.current?.offsetHeight ?? 600;
    ref.current?.classList.remove('is-dragging');
    if (d.y > 0 && d.y + project(d.v) > height * 0.4 && requestClose()) return;
    ref.current?.classList.add('is-settling');
    move(0);
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`sheet glass ${closing ? 'is-closing' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onMouseDown={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) {
          requestClose();
        }
      }}
    >
      <div
        className="shrink-0 touch-none px-5 pb-3 pt-2.5 sm:pt-5"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-[5px] w-9 rounded-full bg-ink/20 sm:hidden"
        />
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold tracking-[-0.018em] text-ink">{title}</h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="focus-ring -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition active:scale-95"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink/[0.07]">
              <CloseIcon className="h-4 w-4" strokeWidth={2.4} />
            </span>
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
      {footer && (
        <div className="shrink-0 border-t border-line/70 px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3.5">
          {footer}
        </div>
      )}
    </dialog>
  );
}
