import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { GymDB } from "./db";
import { addProgram, applyDefaultRest, applyPlan, createWorkout, deleteWorkout, saveFoundWeight, updateWorkout } from "./workouts";
import type { WorkoutChange } from "../domain/planner";
import { BEGINNER_3DAY } from "../domain/program";
import { addExercise, renameWorkout } from "../domain/workout";

let n = 0;
const freshDb = () => new GymDB(`workouts-test-${n++}`);

describe("saved workouts", () => {
  it("creates workouts at the end of the rotation", async () => {
    const db = freshDb();
    const a = await createWorkout("A", db);
    const b = await createWorkout("B", db);
    const all = await db.workouts.orderBy("order").toArray();
    expect(all.map((w) => [w.id, w.name])).toEqual([
      [a, "A"],
      [b, "B"],
    ]);
  });

  it("saves edits and deletes", async () => {
    const db = freshDb();
    const id = await createWorkout(undefined, db);
    await updateWorkout(id, (w) => addExercise(renameWorkout(w, "Legs"), "leg-press"), db);
    const w = await db.workouts.get(id);
    expect(w?.name).toBe("Legs");
    expect(w?.exercises.map((x) => x.exerciseId)).toEqual(["leg-press"]);
    await deleteWorkout(id, db);
    expect(await db.workouts.get(id)).toBeUndefined();
  });
});

describe("programs", () => {
  it("adds a program at the top and saves found weights into every plan waiting for one", async () => {
    const db = freshDb();
    const own = await createWorkout("Mine", db);
    const ids = await addProgram(BEGINNER_3DAY, db, 10);
    const all = await db.workouts.orderBy("order").toArray();
    expect(all.map((w) => w.id)).toEqual([...ids, own]);
    expect(all[0]).toMatchObject({ name: "Full Body A", programId: "beginner-3day", createdAt: 10 });

    await saveFoundWeight("seated-leg-curl", 32.5, undefined, db);
    const [a, , c] = await Promise.all(ids.map((id) => db.workouts.get(id)));
    for (const w of [a!, c!]) {
      const curl = w.exercises.find((x) => x.exerciseId === "seated-leg-curl")!;
      expect(curl.needsWeight).toBeUndefined();
      expect(curl.sets.map((s) => s.kg)).toEqual([32.5, 32.5]);
    }
    expect(a!.exercises.find((x) => x.exerciseId === "lat-pulldown")!.needsWeight).toBe(true);

    // A weight found mid-workout is saved to that workout's plan even if it wasn't waiting.
    const mine = await createWorkout("Legs", db);
    await updateWorkout(mine, (w) => addExercise(w, "leg-press"), db);
    await saveFoundWeight("leg-press", 90, mine, db);
    expect((await db.workouts.get(mine))!.exercises[0].sets.map((s) => s.kg)).toEqual([90, 90, 90]);
  });
});

describe("imported plans and default rest", () => {
  const change = (patch: Partial<WorkoutChange>): WorkoutChange => ({
    name: "X",
    kind: "new",
    exercises: [{ exerciseId: "leg-press", sets: [{ kg: 60, reps: 10 }] }],
    lines: [],
    reordered: false,
    ...patch,
  });

  it("changes a workout in place, adds new ones at the end and skips unchanged ones", async () => {
    const db = freshDb();
    const [a, b] = await addProgram(BEGINNER_3DAY, db, 10);
    const saved = await applyPlan(
      [change({ id: a, name: "Renamed", kind: "changed" }), change({ id: b, kind: "same" }), change({ name: "Extra" })],
      db,
      20,
    );
    expect(saved).toBe(2);
    const all = await db.workouts.orderBy("order").toArray();
    expect(all.map((w) => w.name)).toEqual(["Renamed", "Full Body B", "Full Body C", "Extra"]);
    expect(all[0]).toMatchObject({ id: a, programId: "beginner-3day", createdAt: 10 });
    expect(all[0].exercises).toHaveLength(1);
    expect(all[3].programId).toBeUndefined();
  });

  it("a new default rest leaves exercises with their own rest alone", async () => {
    const db = freshDb();
    const [a] = await addProgram(BEGINNER_3DAY, db);
    await applyDefaultRest(120, db);
    const w = await db.workouts.get(a);
    expect(w?.restSeconds).toBe(120);
    expect(w?.exercises[0].restSeconds).toBe(150);
  });
});
