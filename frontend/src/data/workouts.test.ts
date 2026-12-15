import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { GymDB } from "./db";
import { addProgram, createWorkout, deleteWorkout, saveFoundWeight, updateWorkout } from "./workouts";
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
