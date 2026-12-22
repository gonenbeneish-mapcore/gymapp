import { afterEach, expect, it, vi } from "vitest";
import { saveTextFile } from "./saveFile";

const click = vi.fn();
function browser(share: () => Promise<void>, canShare = true) {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { canShare: () => canShare, share });
  vi.stubGlobal("document", { createElement: () => ({ click, remove() {} }), body: { appendChild() {} } });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  click.mockClear();
});

it("says so when sharing failed and it fell back to a download", async () => {
  browser(() => Promise.reject(new DOMException("no", "NotAllowedError")));
  expect(await saveTextFile("a.json", "{}")).toBe("unsure");
  expect(click).toHaveBeenCalledTimes(1);
});

it("tells shared, cancelled and a normal download apart", async () => {
  browser(() => Promise.resolve());
  expect(await saveTextFile("a.json", "{}")).toBe("shared");
  browser(() => Promise.reject(new DOMException("closed", "AbortError")));
  expect(await saveTextFile("a.json", "{}")).toBe("cancelled");
  expect(click).not.toHaveBeenCalled();
  browser(() => Promise.resolve(), false);
  expect(await saveTextFile("a.json", "{}")).toBe("downloaded");
});
