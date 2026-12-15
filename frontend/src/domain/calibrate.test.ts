import { describe, expect, it } from "vitest";
import type { Session, SessionSet } from "../data/types";
import { answerCalibration, awaitingCalibrationAnswer, calibrationNext, calibrationStartKg, startFindingWeight } from "./calibrate";

const done = (kg: number, rir?: number): SessionSet => ({ kg, reps: 8, type: "warmup", done: true, rir });

describe("calibrationNext", () => {
  it("stops at a set that left 3–4 reps", () => {
    expect(calibrationNext([], 20, "right", 5)).toEqual({ found: 20 });
  });

  it("jumps about a quarter up while it's easy, at least one step", () => {
    expect(calibrationNext([], 20, "light", 5)).toEqual({ next: 25 });
    expect(calibrationNext([], 40, "light", 5)).toEqual({ next: 50 });
    expect(calibrationNext([], 4, "light", 2)).toEqual({ next: 6 });
  });

  it("never goes back up to a weight that was too heavy", () => {
    expect(calibrationNext([done(30, 1)], 20, "light", 5)).toEqual({ next: 25 });
    expect(calibrationNext([done(25, 1)], 20, "light", 5)).toEqual({ found: 20 });
  });

  it("comes down halfway toward the last easy weight, or settles on it", () => {
    expect(calibrationNext([done(20, 5)], 30, "heavy", 5)).toEqual({ next: 25 });
    expect(calibrationNext([done(20, 5)], 25, "heavy", 5)).toEqual({ found: 20 });
  });

  it("drops about 20% when the first set is already too heavy", () => {
    expect(calibrationNext([], 50, "heavy", 5)).toEqual({ next: 40 });
    expect(calibrationNext([], 5, "heavy", 5)).toEqual({ found: 5 });
  });
});

describe("answerCalibration", () => {
  const session = (sets: SessionSet[]): Session => ({
    id: "s",
    name: "A",
    startedAt: 0,
    currentIndex: 0,
    restEndsAt: 99,
    exercises: [
      { key: "s:0", exerciseId: "lat-pulldown", restSeconds: 60, calibrating: true, sets },
      { key: "s:1", exerciseId: "leg-press", restSeconds: 60, sets: [{ kg: 50, reps: 10, type: "normal", done: false }] },
    ],
  });
  const first: SessionSet = { kg: 20, reps: 8, type: "warmup", done: true, targetReps: 8, targetRepsMax: 12 };

  it("adds a heavier light set when it was easy", () => {
    const { session: s, found } = answerCalibration(session([first]), 0, "light", 5);
    expect(found).toBeUndefined();
    expect(s.exercises[0].sets).toEqual([
      { ...first, rir: 5 },
      { kg: 25, reps: 8, type: "warmup", done: false, targetReps: 8, targetRepsMax: 12 },
    ]);
    expect(awaitingCalibrationAnswer(s.exercises[0].sets)).toBe(false);
  });

  it("keeps the found set as the work set and moves on", () => {
    const sets = [{ ...first, rir: 5 }, { ...first, kg: 25 }];
    expect(awaitingCalibrationAnswer(sets)).toBe(true);
    const { session: s, found } = answerCalibration(session(sets), 0, "right", 5);
    expect(found).toBe(25);
    expect(s.exercises[0].foundKg).toBe(25);
    expect(s.exercises[0].sets.map((x) => [x.kg, x.type, x.rir])).toEqual([
      [20, "warmup", 5],
      [25, "normal", 3],
    ]);
    expect(s.currentIndex).toBe(1);
    expect(s.restEndsAt).toBeNull();
  });

  it("settles on the lighter weight when the step up was too much", () => {
    const sets = [{ ...first, rir: 5 }, { ...first, kg: 25 }];
    const { session: s, found } = answerCalibration(session(sets), 0, "heavy", 5);
    expect(found).toBe(20);
    expect(s.exercises[0].sets.map((x) => x.type)).toEqual(["normal", "warmup"]);
  });
});

describe("starting weight-finding by choice", () => {
  it("starts at about 60% of the last working weight, else the plan, and at least one step", () => {
    expect(calibrationStartKg(50, 0, 5)).toBe(30);
    expect(calibrationStartKg(22, 0, 2)).toBe(12);
    expect(calibrationStartKg(4, 0, 5)).toBe(5);
    expect(calibrationStartKg(undefined, 20, 5)).toBe(20);
    expect(calibrationStartKg(undefined, 0, 2)).toBe(2);
  });

  it("turns an exercise into one light set at the bottom of its range", () => {
    const s: Session = {
      id: "s",
      name: "A",
      startedAt: 0,
      currentIndex: 0,
      exercises: [
        {
          key: "s:0",
          exerciseId: "leg-press",
          restSeconds: 90,
          sets: [
            { kg: 100, reps: 10, type: "normal", done: false, targetReps: 10, targetRepsMax: 15 },
            { kg: 100, reps: 10, type: "normal", done: false, targetReps: 10, targetRepsMax: 15 },
          ],
        },
      ],
    };
    expect(startFindingWeight(s, 0, 60).exercises[0]).toEqual({
      key: "s:0",
      exerciseId: "leg-press",
      restSeconds: 90,
      calibrating: true,
      sets: [{ kg: 60, reps: 10, type: "warmup", done: false, targetReps: 10, targetRepsMax: 15 }],
    });
  });
});
