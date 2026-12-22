import { useEffect, useState } from "react";

/**
 * The time when the screen opened, moved on when a new day starts. An app on the
 * Home Screen can stay open overnight, so it's also checked when it comes back into view.
 */
export function useDay(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const check = () => setNow((n) => (new Date(n).toDateString() === new Date().toDateString() ? n : Date.now()));
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return now;
}
