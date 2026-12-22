import { describe, expect, it } from "vitest";
import type { SessionExercise, SessionSet } from "../data/types";
import { advise, targetOf, type Target } from "./coach";
import { adviceText } from "./coachText";
import type { Performance } from "./session";

const DAY = 24 * 60 * 60 * 1000;
const set = (kg: number, reps: number, extra: Partial<SessionSet> = {}): SessionSet => ({
  kg,
  reps,
  type: "normal",
  done: true,
  ...extra,
});
const perf = (at: number, sets: SessionSet[], extra: Partial<SessionExercise> = {}): Performance => ({
  at: at * DAY,
  ex: { key: "k", exerciseId: "x", restSeconds: 60, sets, ...extra },
});
const target: Target = { lo: 8, hi: 12, rirMin: 1, rirMax: 2 };
const free = { equipment: "free" as const, stepKg: 2, plateKg: 2 };

describe("targetOf", () => {
  it("reads the range and effort from the plan", () => {
    const ex: SessionExercise = {
      key: "k",
      exerciseId: "x",
      restSeconds: 60,
      targetRir: { min: 1, max: 2 },
      sets: [set(10, 8, { type: "warmup", targetReps: 15 }), set(40, 8, { targetReps: 8, targetRepsMax: 12 })],
    };
    expect(targetOf(ex)).toEqual({ lo: 8, hi: 12, rirMin: 1, rirMax: 2 });
    expect(targetOf({ ...ex, sets: [set(40, 10)] })).toBeNull();
  });
});

describe("advise", () => {
  it("adds reps until every set reaches the top of the range", () => {
    expect(advise(target, [perf(0, [set(40, 10), set(40, 9), set(40, 9)])], free)).toEqual({
      kind: "add-reps",
      kg: 40,
      reps: [10, 9, 9],
      topReps: 12,
    });
  });

  it("adds the smallest step once every set is at the top, at the target effort or easier", () => {
    const last = perf(0, [set(40, 12), set(40, 12), set(40, 12, { rir: 2 })]);
    expect(advise(target, [last], free)).toEqual({ kind: "add-weight", lastKg: 40, topReps: 12, next: { kg: 42, how: "plate" } });
  });

  it("holds the weight when it felt harder than the target", () => {
    const last = perf(0, [set(40, 12), set(40, 12), set(40, 12, { rir: 0 })]);
    expect(advise(target, [last], free)).toEqual({ kind: "hold", kg: 40, rir: 0, target: { min: 1, max: 2 } });
  });

  it("goes back after a step up that dropped the first set below the range", () => {
    const history = [perf(7, [set(42, 7), set(42, 6)]), perf(0, [set(40, 12), set(40, 12)])];
    expect(advise(target, history, free)).toEqual({ kind: "go-back", kg: 40, triedKg: 42, lo: 8 });
  });

  it("calls a stall after two weeks without a new rep or weight, and suggests about 10% less", () => {
    const flat = [perf(14, [set(40, 10), set(40, 9)]), perf(7, [set(40, 10), set(40, 9)]), perf(0, [set(40, 10), set(40, 9)])];
    expect(advise(target, flat, free)).toEqual({ kind: "stalled", kg: 40, lighterKg: 36, since: 0 });
    const moving = [perf(14, [set(40, 11), set(40, 9)]), ...flat.slice(1)];
    expect(advise(target, moving, free)?.kind).toBe("add-reps");
  });

  it("doesn't call it a stall when the range was filled or later sets gained reps", () => {
    const at = (day: number, ...reps: number[]) => perf(day, reps.map((r) => set(40, r)));
    expect(advise(target, [at(14, 12, 12, 12), at(7, 12, 11, 10), at(0, 12, 10, 8)], free)?.kind).toBe("add-weight");
    expect(advise(target, [at(14, 12, 11, 11), at(7, 12, 11, 10), at(0, 12, 10, 8)], free)?.kind).toBe("add-reps");
  });

  it("gives time to build back up after going lighter", () => {
    let history = [14, 7, 0].map((d) => perf(d, [set(40, 10), set(40, 10)]));
    expect(advise(target, history, free)).toMatchObject({ kind: "stalled", lighterKg: 36 });
    for (const day of [21, 28]) {
      history = [perf(day, [set(36, 10), set(36, 10)]), ...history];
      expect(advise(target, history, free)?.kind).toBe("add-reps");
    }
  });

  it("settles the effort right after the weight was found", () => {
    const found = perf(0, [set(20, 8, { type: "warmup" }), set(25, 8)], { calibrating: true, foundKg: 25 });
    expect(advise(target, [found], free)).toEqual({ kind: "settle", kg: 25 });
    expect(advise(target, [], free)).toBeNull();
  });

  it("handles bodyweight moves, maxed-out stacks, and a weight already raised today", () => {
    const top = perf(0, [set(0, 20), set(0, 20)]);
    expect(advise({ lo: 8, hi: 20 }, [top], { equipment: "bodyweight" })).toEqual({ kind: "bodyweight-top", topReps: 20 });
    const maxed = perf(0, [set(45, 12), set(45, 12)]);
    expect(advise(target, [maxed], { equipment: "machine", stackKg: 45 })).toEqual({ kind: "top", lastKg: 45, topReps: 12 });
    expect(advise(target, [maxed], free, 47)).toBeNull();
  });

  it("ignores warm-ups and weight-finding runs when judging the last workout", () => {
    const history = [
      perf(7, [set(10, 15, { type: "warmup" }), set(40, 12), set(40, 12)]),
      perf(0, [set(30, 8, { type: "warmup" }), set(40, 8)], { calibrating: true, foundKg: 40 }),
    ];
    expect(advise(target, history, free)?.kind).toBe("add-weight");
  });
});

describe("adviceText", () => {
  it("words each kind of advice", () => {
    expect(adviceText({ kind: "add-reps", kg: 40, reps: [10, 9, 9], topReps: 12 }).body).toBe(
      "Last time: 10, 9, 9 at 40 kg. Keep 40 kg and add 1 or 2 reps somewhere, at the same effort. The goal is 12 on every set.",
    );
    expect(adviceText({ kind: "add-reps", kg: 0, reps: [30, 25], topReps: 45 }, { timed: true }).body).toBe(
      "Last time: 30, 25 s. Hold a few seconds longer, at the same effort. The goal is 45 s on every set.",
    );
    const heavier = adviceText(
      { kind: "add-weight", lastKg: 40, topReps: 12, next: { kg: 45, how: "plate" } },
      { plateLoaded: true, oneHorn: true },
    );
    expect(heavier).toMatchObject({ title: "Time to go heavier", useKg: 45, tone: "go" });
    expect(heavier.body).toContain("Add one small plate.");
    expect(adviceText({ kind: "settle", kg: 25 }, { target: { lo: 8, hi: 12, rirMin: 2, rirMax: 3 } }).body).toContain(
      "stop with 2–3 reps left",
    );
    expect(adviceText({ kind: "stalled", kg: 40, lighterKg: 36, since: 0 })).toMatchObject({ useKg: 36, tone: "careful" });
  });
});
