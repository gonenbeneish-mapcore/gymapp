import { describe, expect, it } from "vitest";
import { CATALOG } from "../data/catalog";
import type { Session } from "../data/types";
import { BEGINNER_3DAY, programStatus, programWorkouts } from "./program";

const DAY = 24 * 60 * 60 * 1000;
let n = 0;
const ids = () => `w${n++}`;

describe("3-day beginner program", () => {
  it("only uses exercises from the catalog", () => {
    const known = new Set(CATALOG.map((e) => e.id));
    const used = BEGINNER_3DAY.workouts.flatMap((w) => w.exercises.map((x) => x.id));
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });

  it("gives weighted moves a start weight and bodyweight moves none", () => {
    const byId = new Map(CATALOG.map((e) => [e.id, e]));
    for (const x of BEGINNER_3DAY.workouts.flatMap((w) => w.exercises)) {
      expect(x.startKg === undefined, x.id).toBe(byId.get(x.id)!.equipment === "bodyweight");
    }
  });

  it("builds plans with rep ranges, effort targets and a weight to find", () => {
    const [a, b] = programWorkouts(BEGINNER_3DAY, ids, 0, 5);
    expect(a.name).toBe("Full Body A");
    expect(a.programId).toBe("beginner-3day");
    expect(a.exercises[0]).toEqual({
      exerciseId: "goblet-squat",
      restSeconds: 150,
      sets: [
        { kg: 8, reps: 6, repsMax: 10 },
        { kg: 8, reps: 6, repsMax: 10 },
        { kg: 8, reps: 6, repsMax: 10 },
      ],
      targetRir: { min: 2, max: 3 },
      stepKg: 2,
      needsWeight: true,
    });
    const plank = b.exercises.find((x) => x.exerciseId === "plank")!;
    expect(plank.needsWeight).toBeUndefined();
    expect(plank.sets[0]).toEqual({ kg: 0, reps: 20, repsMax: 45 });
  });
});

describe("programStatus", () => {
  const ws = programWorkouts(BEGINNER_3DAY, ids, 0, 0);
  const session = (workoutId: string, at: number): Session => ({
    id: `s${at}`,
    workoutId,
    name: "x",
    startedAt: at,
    endedAt: at + 1,
    currentIndex: 0,
    exercises: [],
  });

  it("finds weights first", () => {
    expect(programStatus(ws, [], 0)).toEqual({ week: 0, toFind: 17, phase: "find" });
  });

  it("counts weeks from the first workout, then settles, progresses and suggests a lighter week", () => {
    const found = ws.map((w) => ({ ...w, exercises: w.exercises.map((x) => ({ ...x, needsWeight: undefined })) }));
    const done = [session(ws[1].id, 3 * DAY), session(ws[0].id, 0), session("other", -50 * DAY)];
    expect(programStatus(found, done, 8 * DAY)).toEqual({ week: 2, toFind: 0, phase: "settle" });
    expect(programStatus(found, done, 20 * DAY).phase).toBe("progress");
    expect(programStatus(found, done, 43 * DAY)).toEqual({ week: 7, toFind: 0, phase: "lighter" });
  });
});
