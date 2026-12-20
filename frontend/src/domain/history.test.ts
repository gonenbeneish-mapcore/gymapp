import { describe, expect, it } from "vitest";
import type { Session, SessionSet } from "../data/types";
import { byMonth, duration, exerciseProgress, oneRepMax, recordCounts } from "./history";

const set = (kg: number, reps: number, extra: Partial<SessionSet> = {}): SessionSet => ({
  kg,
  reps,
  type: "normal",
  done: true,
  ...extra,
});

function session(id: string, at: number, sets: SessionSet[], extra: Partial<Session> = {}): Session {
  return {
    id,
    name: "Full Body A",
    startedAt: at,
    endedAt: at + 45 * 60000,
    currentIndex: 0,
    exercises: [{ key: `${id}-0`, exerciseId: "chest-press", restSeconds: 90, sets }],
    ...extra,
  };
}

describe("byMonth", () => {
  it("groups newest-first workouts by month and keeps their order", () => {
    const dec2 = new Date(2026, 11, 2).getTime();
    const dec20 = new Date(2026, 11, 20).getTime();
    const nov30 = new Date(2026, 10, 30).getTime();
    const groups = byMonth([session("c", dec20, []), session("b", dec2, []), session("a", nov30, [])]);
    expect(groups.map((g) => g.label)).toEqual(["December 2026", "November 2026"]);
    expect(groups[0].sessions.map((s) => s.id)).toEqual(["c", "b"]);
    expect(groups[1].sessions.map((s) => s.id)).toEqual(["a"]);
  });

  it("is empty with no workouts", () => {
    expect(byMonth([])).toEqual([]);
  });
});

describe("duration", () => {
  it("is end minus start, or 0 while unfinished", () => {
    expect(duration(session("a", 1000, []))).toBe(45 * 60000);
    expect(duration(session("a", 1000, [], { endedAt: undefined }))).toBe(0);
  });
});

describe("oneRepMax", () => {
  it("uses the Epley estimate for 2–12 reps", () => {
    expect(oneRepMax(100, 10)).toBeCloseTo(133.33, 1);
    expect(oneRepMax(60, 1)).toBe(60);
  });

  it("gives nothing for bodyweight or high-rep sets", () => {
    expect(oneRepMax(0, 10)).toBeUndefined();
    expect(oneRepMax(40, 15)).toBeUndefined();
  });
});

describe("recordCounts", () => {
  it("counts records against earlier workouts only", () => {
    const counts = recordCounts([
      session("c", 3000, [set(50, 8)]),
      session("b", 2000, [set(50, 10)]),
      session("a", 1000, [set(45, 10)]),
    ]);
    expect(counts.get("a")).toBeUndefined(); // first time: nothing to beat
    expect(counts.get("b")).toBe(1); // heavier
    expect(counts.get("c")).toBeUndefined(); // same kg, fewer reps
  });
});

describe("exerciseProgress", () => {
  it("gives one point per workout, oldest first, from working sets only", () => {
    const pts = exerciseProgress("chest-press", [
      session("b", 2000, [set(20, 10, { type: "warmup" }), set(50, 10), set(50, 8), set(45, 9, { done: false })]),
      session("a", 1000, [set(45, 10), set(45, 10)]),
    ]);
    expect(pts.map((p) => p.sessionId)).toEqual(["a", "b"]);
    expect(pts[1]).toMatchObject({ topKg: 50, topReps: 10, volume: 900, reps: 18 });
    expect(pts[1].e1rm).toBeCloseTo(66.67, 1);
  });

  it("leaves out weight-finding runs and workouts without the exercise", () => {
    const finding = session("a", 1000, [set(30, 10)]);
    finding.exercises[0].calibrating = true;
    const other = session("b", 2000, [set(30, 10)]);
    other.exercises[0].exerciseId = "leg-press";
    expect(exerciseProgress("chest-press", [finding, other])).toEqual([]);
  });
});
