import { useEffect } from "react";

/** Screens holding something that isn't saved yet. */
let holds = 0;
let waiting = false;

/** Keep an app update from reloading the page while `active` (there are unsaved changes). */
export function useHoldReload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holds++;
    return () => {
      holds--;
    };
  }, [active]);
}

/** Nothing typed or half done would be lost by reloading now. */
export function canReload(): boolean {
  if (holds > 0 || document.querySelector("[role=dialog]")) return false;
  const el = document.activeElement;
  return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement);
}

/** Reload into the new version, now or as soon as nothing would be lost. */
export function reloadWhenSafe(reload = () => window.location.reload(), everyMs = 2000) {
  if (waiting) return;
  if (canReload()) return reload();
  waiting = true;
  const id = setInterval(() => {
    if (!canReload()) return;
    clearInterval(id);
    waiting = false;
    reload();
  }, everyMs);
}
