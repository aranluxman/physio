'use client';

/** If a screen breaks, say so and offer a way back instead of a blank page. */
export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-sm flex-col justify-center px-5 text-center">
      <h1 className="text-xl font-bold text-ink">Something broke on this screen</h1>
      <p className="mt-2 text-[15px] text-muted">What you saved is safe. Try again, or reload the app.</p>
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" className="btn-primary" onClick={reset}>Try again</button>
        <button type="button" className="btn-ghost" onClick={() => window.location.assign('/')}>Reload</button>
      </div>
    </div>
  );
}
