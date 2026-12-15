import { describe, expect, it } from "vitest";
import { defaultWeekStart } from "./weekStart";

describe("week start", () => {
  it("starts on Sunday in Israel and Monday elsewhere", () => {
    expect(defaultWeekStart("Asia/Jerusalem", ["en-US"])).toBe(0);
    expect(defaultWeekStart("Europe/London", ["he-IL"])).toBe(0);
    expect(defaultWeekStart("Europe/London", ["en-IL"])).toBe(0);
    expect(defaultWeekStart("Europe/London", ["en-GB", "en"])).toBe(1);
    expect(defaultWeekStart("America/New_York", [])).toBe(1);
  });
});
