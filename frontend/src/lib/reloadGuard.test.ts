import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reloadWhenSafe } from "./reloadGuard";

let dialog: object | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  class Field {}
  vi.stubGlobal("HTMLInputElement", Field);
  vi.stubGlobal("HTMLTextAreaElement", Field);
  vi.stubGlobal("document", { querySelector: () => dialog, activeElement: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("waits with an app update until nothing is open, then reloads once", () => {
  const reload = vi.fn();
  dialog = {};
  reloadWhenSafe(reload, 100);
  reloadWhenSafe(reload, 100);
  vi.advanceTimersByTime(500);
  expect(reload).not.toHaveBeenCalled();
  dialog = null;
  vi.advanceTimersByTime(500);
  expect(reload).toHaveBeenCalledTimes(1);
  reloadWhenSafe(reload, 100);
  expect(reload).toHaveBeenCalledTimes(2);
});
