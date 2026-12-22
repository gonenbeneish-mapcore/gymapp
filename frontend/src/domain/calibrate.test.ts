import { afterEach, describe, expect, it } from "vitest";
import { fromUnit, gearKg, setWeightUnit, weightValue } from "./format";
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

describe("calibrationNext in pounds", () => {
  afterEach(() => setWeightUnit("kg"));
  it("tries the weight in between, and never the same one twice", () => {
    setWeightUnit("lb");
    const step = gearKg(2);
    const answered = (lb: number, rir: number) => ({ kg: fromUnit(lb), reps: 8, type: "warmup" as const, done: true, rir });
    for (let lb = 10; lb <= 300; lb += 5) {
      expect(calibrationNext([answered(lb + 5, 1)], fromUnit(lb), "light", step)).toEqual({ found: fromUnit(lb) });
      const between = calibrationNext([answered(lb, 5)], fromUnit(lb + 10), "heavy", step);
      expect("next" in between && weightValue(between.next)).toBe(String(lb + 5));
    }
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

  it("counts the found set as the first work set and stays for the rest of the planned sets", () => {
    const sets = [{ ...first, rir: 5 }, { ...first, kg: 25 }];
    expect(awaitingCalibrationAnswer(sets)).toBe(true);
    const { session: s, found } = answerCalibration(session(sets), 0, "right", 5, undefined, 1000);
    expect(found).toBe(25);
    const ex = s.exercises[0];
    expect(ex.foundKg).toBe(25);
    expect(ex.calibrating).toBeUndefined();
    expect(ex.sets.map((x) => [x.kg, x.reps, x.type, x.done, x.rir])).toEqual([
      [20, 8, "warmup", true, 5],
      [25, 8, "normal", true, 3],
      [25, 8, "normal", false, undefined],
      [25, 8, "normal", false, undefined],
    ]);
    expect(ex.sets[3]).toMatchObject({ targetKg: 25, targetReps: 8, targetRepsMax: 12 });
    expect(s.currentIndex).toBe(0);
    expect(s.restEndsAt).toBe(61_000); // the full rest before the next real set
  });

  it("moves on when the plan had a single set", () => {
    const sets = [{ ...first, rir: 5 }, { ...first, kg: 25 }];
    const one = session(sets);
    one.exercises[0].plannedSets = 1;
    const { session: s } = answerCalibration(one, 0, "right", 5, undefined, 1000);
    expect(s.exercises[0].sets).toHaveLength(2);
    expect(s.currentIndex).toBe(1);
    expect(s.restEndsAt).toBeNull();
  });

  it("settles on the lighter weight when the step up was too much", () => {
    const sets = [{ ...first, rir: 5 }, { ...first, kg: 25 }];
    const { session: s, found } = answerCalibration(session(sets), 0, "heavy", 5);
    expect(found).toBe(20);
    expect(s.exercises[0].sets.map((x) => [x.kg, x.type])).toEqual([
      [20, "normal"],
      [25, "warmup"],
      [20, "normal"],
      [20, "normal"],
    ]);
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
      plannedSets: 2,
      sets: [{ kg: 60, reps: 10, type: "warmup", done: false, targetReps: 10, targetRepsMax: 15 }],
    });
  });
});

describe("weight-finding on a machine with a known stack", () => {
  // Triceps machine: a 10 lb stack labelled in kg, plus a 2.5 kg add-on lever.
  const stack = [5, 9, 14, 18, 23, 27, 32, 36, 41, 45];
  const options = [...stack, ...stack.map((w) => w + 2.5)].sort((a, b) => a - b);

  it("only ever picks weights the machine has", () => {
    expect(calibrationNext([], 9, "light", 5, stack)).toEqual({ next: 14 });
    expect(calibrationNext([], 18, "light", 5, stack)).toEqual({ next: 23 });
    expect(calibrationNext([done(9, 5)], 23, "heavy", 5, stack)).toEqual({ next: 14 });
    expect(calibrationNext([done(14, 5)], 18, "heavy", 5, stack)).toEqual({ found: 14 });
    expect(calibrationNext([], 23, "heavy", 5, stack)).toEqual({ next: 18 });
    expect(calibrationNext([], 5, "heavy", 5, stack)).toEqual({ found: 5 });
    expect(calibrationNext([done(23, 1)], 14, "light", 5, stack)).toEqual({ next: 18 });
  });

  it("uses the add-on lever between plates", () => {
    expect(calibrationNext([], 14, "light", 5, options)).toEqual({ next: 18 });
    expect(calibrationNext([done(14, 5)], 18, "heavy", 5, options)).toEqual({ next: 16.5 });
  });

  it("starts on a real setting", () => {
    expect(calibrationStartKg(undefined, 10, 5, stack)).toBe(9);
    expect(calibrationStartKg(40, 0, 5, stack)).toBe(23);
    expect(calibrationStartKg(4, 0, 5, stack)).toBe(5);
  });
});
