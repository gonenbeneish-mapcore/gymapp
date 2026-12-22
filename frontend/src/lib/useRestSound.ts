import { useEffect } from "react";
import { getRestSound } from "./workoutPrefs";
import { playRestOver, releaseSound, unlockSound } from "./beep";

/** A rest that ended longer ago than this (the phone was locked) gets no late beep. */
const LATE_MS = 3000;

/** Beep when the running workout's rest ends, whichever screen is open. */
export function useRestSound(active: boolean, restEndsAt: number | null | undefined) {
  useEffect(() => {
    if (!active) return;
    const onTap = () => {
      if (getRestSound()) void unlockSound();
    };
    window.addEventListener("click", onTap, true);
    return () => {
      window.removeEventListener("click", onTap, true);
      releaseSound();
    };
  }, [active]);

  useEffect(() => {
    if (!active || restEndsAt == null) return;
    const wait = restEndsAt - Date.now();
    if (wait <= 0) return;
    const id = window.setTimeout(() => {
      if (Date.now() - restEndsAt < LATE_MS && getRestSound()) void playRestOver();
    }, wait);
    return () => window.clearTimeout(id);
  }, [active, restEndsAt]);
}
