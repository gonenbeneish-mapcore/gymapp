import { db as defaultDb, newId, type GymDB } from "./db";
import type { Workout } from "./types";
import { applyFoundWeight, newWorkout } from "../domain/workout";
import { programWorkouts, type ProgramDef } from "../domain/program";

/** Create an empty workout at the end of the rotation; returns its id. */
export async function createWorkout(name = "New workout", db: GymDB = defaultDb): Promise<string> {
  return db.transaction("rw", db.workouts, async () => {
    const last = await db.workouts.orderBy("order").last();
    const w = newWorkout(newId(), name, (last?.order ?? -1) + 1, Date.now());
    await db.workouts.add(w);
    return w.id;
  });
}

/** Read-modify-write a workout in one transaction (every edit saves straight away). */
export async function updateWorkout(id: string, fn: (w: Workout) => Workout, db: GymDB = defaultDb): Promise<void> {
  await db.transaction("rw", db.workouts, async () => {
    const w = await db.workouts.get(id);
    if (w) await db.workouts.put(fn(w));
  });
}

/** Delete a plan. Past workouts done from it stay in history. */
export async function deleteWorkout(id: string, db: GymDB = defaultDb): Promise<void> {
  await db.workouts.delete(id);
}

/**
 * Save a found working weight into every plan still waiting for it, and into
 * `workoutId` (the workout it was found in) either way.
 */
export async function saveFoundWeight(
  exerciseId: string,
  kg: number,
  workoutId?: string,
  db: GymDB = defaultDb,
): Promise<void> {
  await db.transaction("rw", db.workouts, async () => {
    for (const w of await db.workouts.toArray()) {
      const next = applyFoundWeight(w, exerciseId, kg, w.id === workoutId);
      if (next !== w) await db.workouts.put(next);
    }
  });
}

/** Add a ready-made program's workouts at the top of the list; returns their ids. */
export async function addProgram(def: ProgramDef, db: GymDB = defaultDb, now = Date.now()): Promise<string[]> {
  return db.transaction("rw", db.workouts, async () => {
    const existing = await db.workouts.toArray();
    const added = programWorkouts(def, newId, 0, now);
    await db.workouts.bulkPut(existing.map((w) => ({ ...w, order: w.order + added.length })));
    await db.workouts.bulkAdd(added);
    return added.map((w) => w.id);
  });
}
