import { describe, expect, it } from "vitest";
import type { Exercise, PlannedSet, Session, Workout } from "../data/types";
import {
  addDoneSet,
  addEntry,
  addPastEntry,
  addSet,
  fixSet,
  newEntry,
  removeEntry,
  swapEntry,
  withMinutes,
  applyWeight,
  adjustRest,
  compareWith,
  createSessionFromWorkout,
  lastPerformance,
  performances,
  settleCalibration,
  skipEffort,
  editSet,
  findRecords,
  snapExercise,
  loggedEffort,
  setEffort,
  withEntryKeys,
  nextOpenExercise,
  nextSetType,
  nextWorkout,
  toggleSet,
  volume,
  weekDays,
} from "./session";

const plan = (id: string, name: string, order: number): Workout => ({
  id,
  name,
  order,
  restSeconds: 90,
  createdAt: 0,
  exercises: [
    { exerciseId: "chest-press", sets: [{ kg: 45, reps: 10 }, { kg: 45, reps: 10 }] },
    { exerciseId: "pec-fly", restSeconds: 60, sets: [{ kg: 35, reps: 12 }] },
  ],
});

function done(id: string, workoutId: string, at: number, chest: [number, number][]): Session {
  return {
    id,
    workoutId,
    name: "x",
    startedAt: at,
    endedAt: at + 1000,
    currentIndex: 0,
    exercises: [
      {
        key: `${id}:0`,
        exerciseId: "chest-press",
        restSeconds: 90,
        sets: chest.map(([kg, reps]) => ({ kg, reps, type: "normal", done: true })),
      },
    ],
  };
}

describe("starting from last time", () => {
  const one = (sets: PlannedSet[]): Workout => ({ ...plan("w1", "Push", 0), exercises: [{ exerciseId: "chest-press", sets }] });
  const reps = (s: Session) => s.exercises[0].sets.map((x) => `${x.kg}x${x.reps} ${x.type}`);

  it("never uses light sets from finding the weight as work sets", () => {
    const old = done("old", "w1", 50, [[6, 6], [8, 6], [10, 6], [10, 7], [10, 8]]);
    old.exercises[0].sets[0].type = "warmup";
    old.exercises[0].sets[1].type = "warmup";
    const s = createSessionFromWorkout(one([{ kg: 10, reps: 6 }, { kg: 10, reps: 6 }, { kg: 10, reps: 6 }]), [old], "s", 100);
    expect(reps(s)).toEqual(["10x6 normal", "10x7 normal", "10x8 normal"]);
  });

  it("matches warm-ups with warm-ups", () => {
    const old = done("old", "w1", 50, [[20, 10], [42.5, 8]]);
    old.exercises[0].sets[0].type = "warmup";
    const s = createSessionFromWorkout(one([{ kg: 15, reps: 10, type: "warmup" }, { kg: 40, reps: 8 }]), [old], "s", 100);
    expect(reps(s)).toEqual(["20x10 warmup", "42.5x8 normal"]);
  });

  it("uses a weight or reps changed in the plan since then", () => {
    const old = done("old", "w1", 50, [[40, 12], [40, 12]]);
    const later = createSessionFromWorkout(one([{ kg: 46, reps: 5, kgAt: 60 }, { kg: 40, reps: 5, repsAt: 60 }]), [old], "s", 100);
    expect(reps(later)).toEqual(["46x5 normal", "40x5 normal"]);
    const before = createSessionFromWorkout(one([{ kg: 46, reps: 5, kgAt: 40 }]), [old], "s", 100);
    expect(reps(before)).toEqual(["40x12 normal"]);
  });
});

describe("an exercise swapped out and back in", () => {
  const twice = done("b", "w1", 50, [[50, 8]]);
  twice.exercises.push({ ...twice.exercises[0], key: "again", sets: [{ kg: 52, reps: 6, type: "normal", done: true }, { kg: 52, reps: 5, type: "normal", done: true }] });

  it("counts as one record, one comparison and one performance", () => {
    expect(findRecords(twice, [done("a", "w1", 0, [[45, 8]])])).toMatchObject([{ kg: 52, reps: 6, previous: { kg: 45, reps: 8 } }]);
    expect(compareWith(twice, done("a", "w1", 0, [[45, 8]]))).toMatchObject([{ kg: 52, trend: "up" }]);
    expect(compareWith(done("c", "w1", 90, [[52, 6]]), twice)[0].trend).toBe("same");
    expect(performances("chest-press", [twice])).toHaveLength(1);
    expect(lastPerformance("chest-press", [twice])?.sets).toHaveLength(3);
  });

  it("leaves out the light tries when one of the rows was still finding the weight", () => {
    const mixed = { ...twice, exercises: twice.exercises.map((x, i) => (i === 0 ? { ...x, calibrating: true } : x)) };
    expect(lastPerformance("chest-press", [mixed])?.sets.map((x) => x.kg)).toEqual([52, 52]);
    expect(performances("chest-press", [mixed])[0].ex.sets.map((x) => x.kg)).toEqual([52, 52]);
  });
});

describe("skipping how many reps were left", () => {
  it("is remembered until another set is done", () => {
    const base = createSessionFromWorkout(plan("w1", "Push", 0), [], "s", 0);
    const skipped = skipEffort(base, 0);
    expect(skipped.exercises.map((x) => !!x.effortSkipped)).toEqual([true, false]);
    expect(toggleSet(skipped, 0, 0, 1000).exercises[0].effortSkipped).toBeUndefined();
  });
});

describe("settleCalibration", () => {
  it("counts real sets added later to an exercise still finding its weight", () => {
    const s = done("a", "w1", 50, [[8, 6], [20, 10]]);
    s.exercises[0] = { ...s.exercises[0], calibrating: true, plannedSets: 3 };
    s.exercises[0].sets[0].type = "warmup";
    const r = settleCalibration(s);
    expect(r.found).toEqual([{ exerciseId: "chest-press", kg: 20 }]);
    expect(r.session.exercises[0].calibrating).toBeUndefined();
    expect(lastPerformance("chest-press", [r.session])).toBeDefined();
  });

  it("leaves light sets alone", () => {
    const s = done("a", "w1", 50, [[8, 6]]);
    s.exercises[0] = { ...s.exercises[0], calibrating: true };
    s.exercises[0].sets[0].type = "warmup";
    expect(settleCalibration(s).session).toBe(s);
  });
});

describe("createSessionFromWorkout", () => {
  it("uses the plan when there is no history", () => {
    const s = createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 100);
    expect(s.exercises[0].sets[0]).toMatchObject({ kg: 45, reps: 10, done: false, prevKg: undefined });
    expect(s.exercises[1].restSeconds).toBe(60);
    expect(s.exercises[0].restSeconds).toBe(90);
  });

  it("pre-fills from last time and keeps it as Previous", () => {
    const history = [done("old", "w1", 50, [[47.5, 9], [47.5, 8]])];
    const s = createSessionFromWorkout(plan("w1", "Push", 0), history, "s1", 100);
    expect(s.exercises[0].sets[0]).toMatchObject({ kg: 47.5, reps: 9, prevKg: 47.5, prevReps: 9 });
    expect(s.exercises[0].sets[1]).toMatchObject({ kg: 47.5, reps: 8 });
    // exercise never done before → plan values
    expect(s.exercises[1].sets[0]).toMatchObject({ kg: 35, reps: 12, prevKg: undefined });
  });

  it("keeps the plan's numbers as each set's target, even when pre-filled from last time", () => {
    const history = [done("old", "w1", 50, [[47.5, 9]])];
    const s = createSessionFromWorkout(plan("w1", "Push", 0), history, "s1", 100);
    expect(s.exercises[0].sets[0]).toMatchObject({ kg: 47.5, targetKg: 45, targetReps: 10 });
    expect(s.exercises[1].sets[0]).toMatchObject({ targetKg: 35, targetReps: 12 });
  });

  it("gives every exercise a unique key", () => {
    const s = createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 100);
    expect(s.exercises.map((e) => e.key)).toEqual(["s1:0", "s1:1"]);
  });
});

describe("withEntryKeys", () => {
  it("adds keys to old sessions and keeps existing ones", () => {
    const old = { id: "s9", exercises: [{ exerciseId: "a" }, { key: "keep", exerciseId: "b" }] };
    expect(withEntryKeys(old).exercises.map((e) => e.key)).toEqual(["s9:0", "keep"]);
  });

  it("never leaves two exercises with the same key", () => {
    const clash = { id: "s9", exercises: [{ key: "s9:1" }, {}, { key: "s9:1" }] };
    const keys = withEntryKeys(clash).exercises.map((e) => e.key);
    expect(new Set(keys).size).toBe(3);
  });
});

describe("toggleSet and rest", () => {
  const base = createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 0);

  it("starts the exercise's rest when a set is ticked", () => {
    const s = toggleSet(base, 1, 0, 1000);
    expect(s.exercises[1].sets[0].done).toBe(true);
    expect(s.restEndsAt).toBe(61000);
  });

  it("does not start rest before a drop set", () => {
    const withDrop = { ...base, exercises: base.exercises.map((e, i) => (i === 0 ? { ...e, sets: [e.sets[0], { ...e.sets[1], type: "drop" as const }] } : e)) };
    const s = toggleSet(withDrop, 0, 0, 1000);
    expect(s.restEndsAt).toBeNull();
  });

  it("undoing the last tick clears doneAt and stops the timer", () => {
    const a = toggleSet(base, 0, 0, 1000);
    const b = toggleSet(a, 0, 0, 2000);
    expect(b.exercises[0].sets[0]).toMatchObject({ done: false, doneAt: undefined });
    expect(b.restEndsAt).toBeNull();
  });

  it("undoing an older tick leaves the timer alone", () => {
    const base = createSessionFromWorkout({ ...plan("w1", "Push", 0), exercises: [{ exerciseId: "chest-press", sets: [{ kg: 40, reps: 8 }, { kg: 40, reps: 8 }] }] }, [], "s", 0);
    const two = toggleSet(toggleSet(base, 0, 0, 1000), 0, 1, 5000);
    expect(toggleSet(two, 0, 0, 6000).restEndsAt).toBe(two.restEndsAt);
  });

  it("adjustRest never goes below now", () => {
    const a = toggleSet(base, 0, 0, 0); // ends at 90s
    expect(adjustRest(a, -15000, 0).restEndsAt).toBe(75000);
    expect(adjustRest(a, -200000, 10000).restEndsAt).toBe(10000);
  });

  it("adjustRest adds time from now once the rest has run out", () => {
    const a = toggleSet(base, 0, 0, 0); // ends at 90s
    expect(adjustRest(a, 15000, 100000).restEndsAt).toBe(115000);
    expect(adjustRest(a, 15000, 80000).restEndsAt).toBe(105000);
  });
});

describe("addSet / set types / navigation", () => {
  const base = createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 0);
  it("adds a copy of the last set", () => {
    const s = addSet(base, 0);
    expect(s.exercises[0].sets).toHaveLength(3);
    expect(s.exercises[0].sets[2]).toMatchObject({ kg: 45, reps: 10, done: false, type: "normal" });
  });
  it("cycles set types", () => {
    expect(nextSetType("normal")).toBe("warmup");
    expect(nextSetType("failure")).toBe("normal");
  });
  it("finds the next unfinished exercise", () => {
    let s = toggleSet(base, 1, 0, 0); // second exercise complete
    expect(nextOpenExercise(s, 1)).toBe(0);
    expect(nextOpenExercise(s, 0)).toBe(-1); // only the current one is left
    s = toggleSet(toggleSet(s, 0, 0, 0), 0, 1, 0);
    expect(nextOpenExercise(s, 1)).toBe(-1);
  });
});

describe("summary", () => {
  it("volume ignores warm-ups and unticked sets", () => {
    const s = done("a", "w1", 0, [[40, 10], [50, 5]]);
    s.exercises[0].sets[0].type = "warmup";
    s.exercises[0].sets.push({ kg: 100, reps: 10, type: "normal", done: false });
    expect(volume(s)).toBe(250);
  });

  it("finds heaviest-set and more-reps records, not first-time ones", () => {
    const earlier = [done("a", "w1", 0, [[47.5, 9]])];
    expect(findRecords(done("b", "w1", 1, [[50, 8]]), earlier)[0]).toMatchObject({ kind: "heaviest", kg: 50, previous: { kg: 47.5, reps: 9 } });
    expect(findRecords(done("c", "w1", 1, [[47.5, 10]]), earlier)[0]).toMatchObject({ kind: "reps" });
    expect(findRecords(done("d", "w1", 1, [[45, 12]]), earlier)).toHaveLength(0);
    expect(findRecords(done("e", "w1", 1, [[60, 1]]), [])).toHaveLength(0);
  });

  it("compares best set with last time", () => {
    const prev = done("a", "w1", 0, [[47.5, 9]]);
    expect(compareWith(done("b", "w1", 1, [[50, 8]]), prev)[0].trend).toBe("up");
    expect(compareWith(done("b", "w1", 1, [[47.5, 9]]), prev)[0].trend).toBe("same");
    expect(compareWith(done("b", "w1", 1, [[45, 9]]), prev)[0].trend).toBe("down");
    expect(compareWith(done("b", "w1", 1, [[45, 9]]), undefined)[0].trend).toBe("new");
  });
});

describe("planning", () => {
  const ws = [plan("p", "Push", 0), plan("l", "Pull", 1), plan("g", "Legs", 2)];
  it("rotates to the plan after the last one done", () => {
    expect(nextWorkout(ws, [])?.id).toBe("p");
    expect(nextWorkout(ws, [done("x", "l", 5, [[1, 1]])])?.id).toBe("g");
    expect(nextWorkout(ws, [done("x", "g", 5, [[1, 1]])])?.id).toBe("p");
  });

  it("skips workouts without exercises", () => {
    const ws = [{ ...plan("a", "A", 0), exercises: [] }, plan("b", "B", 1), { ...plan("c", "C", 2), exercises: [] }];
    expect(nextWorkout(ws, [])?.id).toBe("b");
    expect(nextWorkout(ws, [done("x", "b", 5, [[1, 1]])])?.id).toBe("b");
    expect(nextWorkout([ws[0]], [])).toBeUndefined();
  });

  it("weeks start on Monday", () => {
    const days = weekDays(new Date(2026, 10, 6)); // Friday 6 Nov 2026
    expect(days[0].getDate()).toBe(2);
    expect(days[0].getDay()).toBe(1);
    expect(days[6].getDate()).toBe(8);
  });

  it("weeks can start on Sunday", () => {
    const days = weekDays(new Date(2026, 10, 6), 0); // Friday 6 Nov 2026
    expect(days[0].getDate()).toBe(1);
    expect(days[0].getDay()).toBe(0);
    expect(days[6].getDate()).toBe(7);
    expect(weekDays(new Date(2026, 10, 1), 0)[0].getDate()).toBe(1); // a Sunday is its own week's start
  });
});

describe("fixing weights", () => {
  const three: Workout = {
    ...plan("w", "W", 0),
    exercises: [{ exerciseId: "triceps-extension-machine", sets: [{ kg: 10, reps: 10 }, { kg: 10, reps: 10 }, { kg: 10, reps: 10 }] }],
  };

  it("carries a new weight to the later sets that still had the old one", () => {
    const s0 = createSessionFromWorkout(three, [], "s", 0);
    const ticked = toggleSet(s0, 0, 0, 0);
    const s = editSet(ticked, 0, 1, { kg: 9 });
    expect(s.exercises[0].sets.map((x) => x.kg)).toEqual([10, 9, 9]);
    // A set given its own weight keeps it, and reps don't spread.
    const own = editSet({ ...s0, exercises: [{ ...s0.exercises[0], sets: [s0.exercises[0].sets[0], s0.exercises[0].sets[1], { ...s0.exercises[0].sets[2], kg: 14 }] }] }, 0, 0, { kg: 9 });
    expect(own.exercises[0].sets.map((x) => x.kg)).toEqual([9, 9, 14]);
    expect(editSet(s0, 0, 0, { reps: 8 }).exercises[0].sets.map((x) => x.reps)).toEqual([8, 10, 10]);
  });

  it("puts planned weights on the machine's real settings when a workout starts", () => {
    const s = createSessionFromWorkout(three, [], "s", 0, (id) => (id === "triceps-extension-machine" ? { pins: [5, 9, 14, 18], all: [5, 9, 14, 18] } : undefined));
    expect(s.exercises[0].sets.map((x) => x.kg)).toEqual([9, 9, 9]);
  });

  it("snaps the open sets of an exercise once the machine's weights are set", () => {
    const s0 = toggleSet(createSessionFromWorkout(three, [], "s", 0), 0, 0, 0);
    expect(snapExercise(s0, 0, { pins: [5, 9, 14], all: [5, 9, 14] }).exercises[0].sets.map((x) => x.kg)).toEqual([10, 9, 9]);
    expect(snapExercise(s0, 0, undefined)).toBe(s0);
  });
});

describe("applyWeight", () => {
  it("changes only work sets that aren't done yet", () => {
    const s0 = createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 0);
    const warm = { ...s0, exercises: s0.exercises.map((e, i) => (i === 0 ? { ...e, sets: [{ ...e.sets[0], type: "warmup" as const }, e.sets[1]] } : e)) };
    const ticked = toggleSet(warm, 0, 1, 0);
    const added = addSet(ticked, 0);
    const s = applyWeight(added, 0, 47.5);
    expect(s.exercises[0].sets.map((x) => x.kg)).toEqual([45, 45, 47.5]);
    expect(s.exercises[1].sets[0].kg).toBe(35);
  });
});

describe("programs and effort", () => {
  const prog = (id: string, order: number, createdAt: number): Workout => ({ ...plan(id, id, order), programId: "p", createdAt });

  it("rotates program workouts among themselves, and puts a newly added program next", () => {
    const own = [plan("push", "Push", 3), plan("pull", "Pull", 4)];
    const program = [prog("a", 0, 100), prog("b", 1, 100), prog("c", 2, 100)];
    const ws = [...own, ...program];
    expect(nextWorkout(ws, [done("x", "pull", 50, [[1, 1]])])?.id).toBe("a");
    expect(nextWorkout(ws, [done("y", "c", 200, [[1, 1]])])?.id).toBe("a");
    expect(nextWorkout(ws, [done("y", "b", 200, [[1, 1]])])?.id).toBe("c");
    expect(nextWorkout(ws, [done("y", "push", 200, [[1, 1]])])?.id).toBe("pull");
  });

  it("starts a weight-finding run for an exercise with no weight yet", () => {
    const w: Workout = {
      ...plan("a", "A", 0),
      exercises: [
        {
          exerciseId: "lat-pulldown",
          sets: [{ kg: 20, reps: 8, repsMax: 12 }, { kg: 20, reps: 8, repsMax: 12 }],
          targetRir: { min: 1, max: 2 },
          stepKg: 5,
          needsWeight: true,
        },
      ],
    };
    const s = createSessionFromWorkout(w, [], "s", 1);
    expect(s.exercises[0]).toEqual({
      key: "s:0",
      exerciseId: "lat-pulldown",
      restSeconds: 90,
      targetRir: { min: 1, max: 2 },
      stepKg: 5,
      calibrating: true,
      plannedSets: 2,
      sets: [{ kg: 20, reps: 8, type: "warmup", done: false, targetReps: 8, targetRepsMax: 12 }],
    });
    // A weight-finding run is not a starting point for the next workout...
    const later = createSessionFromWorkout(
      { ...w, exercises: [{ ...w.exercises[0], needsWeight: undefined, sets: [{ kg: 25, reps: 8, repsMax: 12 }] }] },
      [{ ...s, endedAt: 2, exercises: [{ ...s.exercises[0], sets: [{ ...s.exercises[0].sets[0], done: true }] }] }],
      "t",
      3,
    );
    expect(later.exercises[0].calibrating).toBeUndefined();
    expect(later.exercises[0].sets[0]).toMatchObject({ kg: 25, prevKg: undefined });
  });

  it("finds the weight again from about 60% of last time when asked", () => {
    const w: Workout = {
      ...plan("a", "A", 0),
      exercises: [{ exerciseId: "chest-press", sets: [{ kg: 45, reps: 8, repsMax: 12 }], stepKg: 5, needsWeight: true }],
    };
    const s = createSessionFromWorkout(w, [done("x", "a", 5, [[50, 10]])], "s", 9);
    expect(s.exercises[0].calibrating).toBe(true);
    expect(s.exercises[0].sets).toEqual([{ kg: 30, reps: 8, type: "warmup", done: false, targetReps: 8, targetRepsMax: 12 }]);
  });

  it("records effort on the last done work set", () => {
    let s = createSessionFromWorkout(plan("w", "W", 0), [], "s", 0);
    s = toggleSet(toggleSet(s, 0, 0, 1), 0, 1, 2);
    s = setEffort(s, 0, 2);
    expect(s.exercises[0].sets.map((x) => x.rir)).toEqual([undefined, 2]);
    expect(loggedEffort(s.exercises[0])).toBe(2);
  });
});

describe("changing exercises during a workout", () => {
  const info = (id: string, patch: Partial<Exercise> = {}): Exercise => ({
    id, name: id, equipment: "machine", primary: [], secondary: [], description: "", steps: [], mistakes: [], alternatives: [], builtIn: true, ...patch,
  });
  const running = () => createSessionFromWorkout(plan("w1", "Push", 0), [], "s1", 1000);
  const before = [done("old", "w1", 0, [[50, 9], [50, 8]])];

  it("starts an added exercise from last time and goes to it", () => {
    const s = addEntry(running(), newEntry(info("chest-press"), before, { key: "n", restSeconds: 90 }));
    expect(s.currentIndex).toBe(2);
    expect(s.exercises[2].sets.map((x) => [x.kg, x.reps, x.prevKg])).toEqual([[50, 9, 50], [50, 8, 50]]);
  });

  it("finds the weight of one never done, on a real setting; bodyweight needs none", () => {
    const e = newEntry(info("row"), [], { key: "n", restSeconds: 90, settings: { pins: [7, 12, 17], all: [7, 12, 17] } });
    expect(e).toMatchObject({ calibrating: true, plannedSets: 3 });
    expect(e.sets).toHaveLength(1);
    expect([7, 12, 17]).toContain(e.sets[0].kg);
    expect(newEntry(info("push-up", { equipment: "bodyweight" }), [], { key: "n", restSeconds: 90 }).sets).toHaveLength(3);
  });

  it("swaps in place before the first set, keeping sets, rest and targets", () => {
    const s = running();
    const like = { ...s.exercises[0], targetRir: { min: 1, max: 2 } };
    const e = newEntry(info("dips", { equipment: "bodyweight" }), [], { key: "n", restSeconds: like.restSeconds, like });
    const next = swapEntry(s, 0, e);
    expect(next.exercises.map((x) => x.exerciseId)).toEqual(["dips", "pec-fly"]);
    expect(next.exercises[0]).toMatchObject({ restSeconds: 90, targetRir: { min: 1, max: 2 } });
    expect(next.exercises[0].sets.map((x) => x.targetReps)).toEqual([10, 10]);
    // Reps don't become seconds.
    const timed = newEntry(info("plank", { equipment: "bodyweight", timed: true }), [], { key: "n", restSeconds: 90, like });
    expect(timed.sets[0]).toMatchObject({ reps: 30 });
    expect(timed.sets[0].targetReps).toBeUndefined();
  });

  it("keeps the sets already done when swapping halfway", () => {
    const s = toggleSet(running(), 0, 0, 2000);
    const e = newEntry(info("chest-dip"), [], { key: "n", restSeconds: 90, like: s.exercises[0] });
    const next = swapEntry(s, 0, e);
    expect(next.exercises.map((x) => [x.exerciseId, x.sets.length])).toEqual([["chest-press", 1], ["chest-dip", 1], ["pec-fly", 1]]);
    expect(next.exercises[1].plannedSets).toBe(1);
    expect(next.currentIndex).toBe(1);
    expect(next.restEndsAt).toBe(s.restEndsAt);
  });

  it("removes an exercise but never the last one", () => {
    const s = removeEntry({ ...running(), currentIndex: 1 }, 0);
    expect(s.exercises.map((x) => x.exerciseId)).toEqual(["pec-fly"]);
    expect(s.currentIndex).toBe(0);
    expect(removeEntry(s, 0)).toBe(s);
  });

  it("fixes a finished workout without touching other sets", () => {
    const old = done("old", "w1", 0, [[50, 9], [50, 8]]);
    const fixed = fixSet(old, 0, 0, { kg: 55 });
    expect(fixed.exercises[0].sets.map((x) => x.kg)).toEqual([55, 50]);
    expect(addDoneSet(old, 0).exercises[0].sets.at(-1)).toMatchObject({ kg: 50, reps: 8, done: true });
    expect(addPastEntry(old, info("chest-press"), before, "n").exercises.at(-1)!.sets).toEqual([{ kg: 50, reps: 9, type: "normal", done: true }]);
    expect(withMinutes(old, 45).endedAt).toBe(old.startedAt + 45 * 60_000);
  });
});
