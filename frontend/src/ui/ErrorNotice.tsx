import { useEffect, useState } from "react";

const SHOW_MS = 8000;

/**
 * Tells the user when something they did failed and no screen handled it, e.g. the
 * phone is full and a set couldn't be saved. Without it the tap would just do nothing.
 */
export function ErrorNotice() {
  // Counts failures, so a new one restarts the timer.
  const [failure, setFailure] = useState(0);

  useEffect(() => {
    const onFail = () => setFailure((n) => n + 1);
    window.addEventListener("unhandledrejection", onFail);
    return () => window.removeEventListener("unhandledrejection", onFail);
  }, []);

  useEffect(() => {
    if (!failure) return;
    const id = setTimeout(() => setFailure(0), SHOW_MS);
    return () => clearTimeout(id);
  }, [failure]);

  if (!failure) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(12px+env(safe-area-inset-top))] z-[60] mx-auto max-w-[calc(28rem-24px)]">
      <div
        role="alert"
        className="pointer-events-auto flex animate-fade items-center gap-3 rounded-[18px] bg-danger py-2 pl-4 pr-2 text-danger-ink shadow-float"
      >
        <p className="min-w-0 flex-1 text-sm font-semibold">That didn't work, so your last change may not be saved. Please try again.</p>
        <button type="button" onClick={() => setFailure(0)} className="h-11 shrink-0 px-3 text-sm font-bold">
          OK
        </button>
      </div>
    </div>
  );
}
