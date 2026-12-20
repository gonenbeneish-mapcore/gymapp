import type { Session, SessionExercise } from "../data/types";
import { findRecords, workingSets } from "./session";

export type MonthGroup = { key: string; label: string; sessions: Session[] };

/** Finished workouts grouped by calendar month, keeping the order they came in (newest first). */
export function byMonth(sessions: Session[]): MonthGroup[] {
  const out: MonthGroup[] = [];
  for (const s of sessions) {
    const d = new Date(s.startedAt);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    let group = out.at(-1);
    if (!group || group.key !== key) {
      group = { key, label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }), sessions: [] };
      out.push(group);
    }
    group.sessions.push(s);
  }
  return out;
}

/** How long a workout took, in ms (0 if it has no end). */
export function duration(s: Session): number {
  return s.endedAt ? Math.max(0, s.endedAt - s.startedAt) : 0;
}

/** Number of personal records set in each workout, by session id. Needs every finished workout. */
export function recordCounts(completed: Session[]): Map<string, number> {
  const oldestFirst = [...completed].sort((a, b) => a.startedAt - b.startedAt);
  const out = new Map<string, number>();
  oldestFirst.forEach((s, i) => {
    const n = findRecords(s, oldestFirst.slice(0, i)).length;
    if (n) out.set(s.id, n);
  });
  return out;
}

/**
 * Estimated one-rep max (Epley). Only meaningful for loaded sets of up to
 * about 12 reps; higher-rep sets give undefined.
 */
export function oneRepMax(kg: number, reps: number): number | undefined {
  if (kg <= 0 || reps <= 0 || reps > 12) return undefined;
  return reps === 1 ? kg : kg * (1 + reps / 30);
}

export type ProgressPoint = {
  sessionId: string;
  at: number;
  /** Heaviest working set (ties go to more reps). */
  topKg: number;
  topReps: number;
  /** Sum of kg × reps over working sets. */
  volume: number;
  /** Total reps over working sets (for bodyweight and timed exercises). */
  reps: number;
  /** Best estimated one-rep max among the working sets, if any set qualifies. */
  e1rm?: number;
};

function pointFor(s: Session, entries: SessionExercise[]): ProgressPoint | undefined {
  const sets = entries.flatMap(workingSets);
  if (!sets.length) return undefined;
  let top = sets[0];
  let volume = 0;
  let reps = 0;
  let e1rm: number | undefined;
  for (const x of sets) {
    if (x.kg > top.kg || (x.kg === top.kg && x.reps > top.reps)) top = x;
    volume += x.kg * x.reps;
    reps += x.reps;
    const est = oneRepMax(x.kg, x.reps);
    if (est !== undefined && (e1rm === undefined || est > e1rm)) e1rm = est;
  }
  return { sessionId: s.id, at: s.startedAt, topKg: top.kg, topReps: top.reps, volume, reps, e1rm };
}

/**
 * One point per finished workout that has working sets of this exercise, oldest first.
 * Weight-finding runs are left out: their sets are deliberately light.
 */
export function exerciseProgress(exerciseId: string, completed: Session[]): ProgressPoint[] {
  return [...completed]
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => {
      const entries = s.exercises.filter((e) => e.exerciseId === exerciseId && !e.calibrating);
      const p = entries.length ? pointFor(s, entries) : undefined;
      return p ? [p] : [];
    });
}
