import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Exercise } from "../data/types";
import { ExerciseBrowser } from "./ExerciseBrowser";

/** Full-screen exercise bank for picking one exercise. */
export function ExercisePicker({
  title = "Add exercise",
  inWorkout,
  onClose,
  onPick,
}: {
  title?: string;
  inWorkout: Set<string>;
  onClose: () => void;
  onPick: (e: Exercise) => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 overflow-y-auto bg-bg animate-fade">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-5 pt-safe pb-[calc(40px+env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between pt-2">
          <h1 className="font-display text-[28px] font-semibold tracking-[-0.02em]">{title}</h1>
          <button type="button" onClick={onClose} className="h-11 px-1 text-base font-semibold text-accent-text">
            Cancel
          </button>
        </header>
        <ExerciseBrowser onPick={onPick} picked={inWorkout} />
      </div>
    </div>,
    document.body,
  );
}
