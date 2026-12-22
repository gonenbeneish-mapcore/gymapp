import { useEffect, useRef } from "react";

/** Sheets and pickers open right now. The page scrolls again once the last one closes. */
let open = 0;

/** While `active`: keep the page behind from scrolling, and close on Escape. */
export function useOverlay(active: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    if (++open === 1) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      if (--open === 0) document.body.style.overflow = "";
    };
  }, [active]);
}
