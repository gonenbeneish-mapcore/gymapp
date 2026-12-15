import type { Session, Workout, WorkoutExercise } from "../data/types";

/** One exercise in a ready-made program. Bodyweight moves have no `startKg`. */
export type ProgramExercise = {
  id: string;
  sets: number;
  reps: [number, number];
  rir?: [number, number];
  restSeconds: number;
  /** A light weight to start finding the working weight from. */
  startKg?: number;
  /** Smallest jump on this exercise (dumbbell pair, barbell plates, machine plate). */
  stepKg?: number;
};

export type ProgramDef = {
  id: string;
  name: string;
  summary: string;
  workouts: { name: string; exercises: ProgramExercise[] }[];
};

/**
 * Three full-body workouts a week, built from the user's "3-day beginner gym program"
 * and fitted to the machines at their gym (Precor Vitality and Resolute, Discovery
 * plate-loaded, Technogym leg curl). Swaps from the original plan:
 * - goblet squat to learn the squat, as the plan suggests
 * - leg curl → the gym's seated leg curl
 * - the lateral raise machine in A, dumbbells in C
 * - cable pushdown → triceps extension machine
 * - dumbbell shoulder press → shoulder press machine
 * - seated cable row → seated row machine
 * - dumbbell curl in B → biceps curl machine
 * - calf raise → the plate-loaded seated calf raise
 */
export const BEGINNER_3DAY: ProgramDef = {
  id: "beginner-3day",
  name: "3-day beginner",
  summary: "Three full-body workouts a week. Starts by finding your weights, then adds reps and weight.",
  workouts: [
    {
      name: "Full Body A",
      exercises: [
        { id: "goblet-squat", sets: 3, reps: [6, 10], rir: [2, 3], restSeconds: 150, startKg: 8, stepKg: 2 },
        { id: "db-bench-press", sets: 3, reps: [6, 10], rir: [2, 3], restSeconds: 150, startKg: 6, stepKg: 2 },
        { id: "lat-pulldown", sets: 3, reps: [8, 12], rir: [1, 2], restSeconds: 120, startKg: 20, stepKg: 5 },
        { id: "seated-leg-curl", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 90, startKg: 15, stepKg: 5 },
        { id: "lateral-raise-machine", sets: 3, reps: [12, 20], rir: [0, 2], restSeconds: 75, startKg: 5, stepKg: 5 },
        { id: "triceps-extension-machine", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 75, startKg: 10, stepKg: 5 },
      ],
    },
    {
      name: "Full Body B",
      exercises: [
        { id: "romanian-deadlift", sets: 3, reps: [8, 12], rir: [2, 3], restSeconds: 150, startKg: 20, stepKg: 5 },
        { id: "shoulder-press", sets: 3, reps: [8, 12], rir: [1, 3], restSeconds: 120, startKg: 10, stepKg: 5 },
        { id: "seated-row", sets: 3, reps: [8, 12], rir: [1, 2], restSeconds: 120, startKg: 20, stepKg: 5 },
        { id: "leg-extension", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 90, startKg: 15, stepKg: 5 },
        { id: "push-up", sets: 2, reps: [8, 20], rir: [1, 2], restSeconds: 90 },
        { id: "biceps-curl-machine", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 75, startKg: 10, stepKg: 5 },
        { id: "plank", sets: 2, reps: [20, 45], restSeconds: 60 },
      ],
    },
    {
      name: "Full Body C",
      exercises: [
        { id: "leg-press", sets: 3, reps: [10, 15], rir: [1, 3], restSeconds: 150, startKg: 40, stepKg: 10 },
        { id: "incline-db-press", sets: 3, reps: [8, 12], rir: [1, 3], restSeconds: 120, startKg: 6, stepKg: 2 },
        { id: "db-row", sets: 3, reps: [8, 12], rir: [1, 2], restSeconds: 120, startKg: 10, stepKg: 2 },
        { id: "seated-leg-curl", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 90, startKg: 15, stepKg: 5 },
        { id: "lateral-raise", sets: 3, reps: [12, 20], rir: [0, 2], restSeconds: 75, startKg: 2, stepKg: 2 },
        { id: "hammer-curl", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 75, startKg: 6, stepKg: 2 },
        { id: "seated-calf-raise", sets: 2, reps: [10, 15], rir: [0, 2], restSeconds: 60, startKg: 10, stepKg: 5 },
      ],
    },
  ],
};

export const PROGRAMS: ProgramDef[] = [BEGINNER_3DAY];

function toWorkoutExercise(x: ProgramExercise): WorkoutExercise {
  const [lo, hi] = x.reps;
  const out: WorkoutExercise = {
    exerciseId: x.id,
    restSeconds: x.restSeconds,
    sets: Array.from({ length: x.sets }, () => ({ kg: x.startKg ?? 0, reps: lo, repsMax: hi })),
  };
  if (x.rir) out.targetRir = { min: x.rir[0], max: x.rir[1] };
  if (x.stepKg) out.stepKg = x.stepKg;
  if (x.startKg !== undefined) out.needsWeight = true;
  return out;
}

/** The program's workouts, ready to save, ordered from `firstOrder`. */
export function programWorkouts(def: ProgramDef, newId: () => string, firstOrder: number, now: number): Workout[] {
  return def.workouts.map((w, i) => ({
    id: newId(),
    name: w.name,
    order: firstOrder + i,
    restSeconds: 90,
    createdAt: now,
    programId: def.id,
    exercises: w.exercises.map(toWorkoutExercise),
  }));
}

const DAY = 24 * 60 * 60 * 1000;

export type ProgramStatus = {
  /** 1-based week since the first workout of the program; 0 = not started. */
  week: number;
  /** Exercises still waiting for their working weight. */
  toFind: number;
  phase: "find" | "settle" | "progress" | "lighter";
};

/**
 * Where the user is in a program: week 1 finds the weights, week 2 settles the
 * effort, then it's progression, with a lighter week suggested every 7th week.
 */
export function programStatus(programWorkouts: Workout[], completedNewestFirst: Session[], now: number): ProgramStatus {
  const ids = new Set(programWorkouts.map((w) => w.id));
  const toFind = new Set(
    programWorkouts.flatMap((w) => w.exercises.filter((x) => x.needsWeight).map((x) => x.exerciseId)),
  ).size;
  const mine = completedNewestFirst.filter((s) => s.workoutId && ids.has(s.workoutId));
  const first = mine.length ? mine[mine.length - 1].startedAt : undefined;
  const week = first === undefined ? 0 : Math.floor((now - first) / (7 * DAY)) + 1;
  const phase = toFind > 0 ? "find" : week <= 2 ? "settle" : week % 7 === 0 ? "lighter" : "progress";
  return { week, toFind, phase };
}
