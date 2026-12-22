import { db as defaultDb, newId, type GymDB } from "./db";
import type { Workout } from "./types";
import { applyFoundWeight, newWorkout } from "../domain/workout";
import { getDefaultRest } from "../lib/workoutPrefs";
import type { WorkoutChange } from "../domain/planner";
import { programWorkouts, type ProgramDef } from "../domain/program";

/** Create an empty workout at the end of the rotation; returns its id. */
export async function createWorkout(name = "New workout", db: GymDB = defaultDb): Promise<string> {
  return db.transaction("rw", db.workouts, async () => {
    const last = await db.workouts.orderBy("order").last();
    const w = newWorkout(newId(), name, (last?.order ?? -1) + 1, Date.now(), getDefaultRest());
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

/** Use a new default rest in every plan; exercises with their own rest keep it. */
export async function applyDefaultRest(seconds: number, db: GymDB = defaultDb): Promise<void> {
  await db.workouts.toCollection().modify({ restSeconds: seconds });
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

/**
 * Save accepted changes from an imported plan, all or nothing. New workouts go
 * at the end; a changed one keeps its place, program and history. Returns how many were saved.
 */
export async function applyPlan(changes: WorkoutChange[], db: GymDB = defaultDb, now = Date.now()): Promise<number> {
  return db.transaction("rw", db.workouts, async () => {
    let order = ((await db.workouts.orderBy("order").last())?.order ?? -1) + 1;
    let saved = 0;
    for (const c of changes) {
      if (c.kind === "same") continue;
      const current = c.id ? await db.workouts.get(c.id) : undefined;
      await db.workouts.put(
        current
          ? { ...current, name: c.name, exercises: c.exercises }
          : { ...newWorkout(newId(), c.name, order++, now, getDefaultRest()), exercises: c.exercises },
      );
      saved++;
    }
    return saved;
  });
}
