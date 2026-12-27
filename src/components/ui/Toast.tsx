'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface Toast {
  id: number;
  text: string;
  tone: 'plain' | 'error';
  action?: { label: string; run: () => void };
}

type Show = (text: string, options?: Partial<Pick<Toast, 'tone' | 'action'>>) => void;

const ToastContext = createContext<Show>(() => {});

/** One message at a time, with an optional Undo. At the top, clear of the tab bar and the chat box. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);

  const show = useCallback<Show>((text, options) => {
    setToast({ id: Date.now(), text, tone: 'plain', ...options });
  }, []);

  useEffect(() => {
    if (!toast) return;
    // Longer when there is something to tap or to read twice.
    const timer = setTimeout(() => setToast(null), toast.action || toast.tone === 'error' ? 7000 : 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={useMemo(() => show, [show])}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top,0px))] z-40 flex justify-center px-4"
      >
        {toast && (
          <div
            key={toast.id}
            className="glass animate-rise-in pointer-events-auto flex min-h-[48px] max-w-md items-center gap-3 rounded-2xl py-1.5 pl-4 pr-2 text-[15px] font-medium text-ink"
          >
            <span className={`py-1.5 ${toast.tone === 'error' ? 'text-danger' : ''}`}>{toast.text}</span>
            {toast.action ? (
              <button
                type="button"
                className="focus-ring min-h-[40px] rounded-xl px-3 font-semibold text-accent transition active:scale-95"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            ) : (
              <span className="w-1" />
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
