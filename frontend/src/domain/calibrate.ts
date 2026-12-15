import type { Equipment, Session, SessionSet } from "../data/types";
import { nextOpenExercise } from "./session";

/**
 * Finding a working weight (week 1 of a program): start light, do the bottom of
 * the rep range, and say how many more reps were left. Keep going up until a set
 * leaves 3–4 in the tank with clean form.
 */
export type Effort = "light" | "right" | "heavy";

/** The answers stored as reps in reserve: 5+ left, 3–4 left, 2 or fewer. */
export const EFFORT_RIR: Record<Effort, number> = { light: 5, right: 3, heavy: 1 };

/** Smallest jump when the plan doesn't give one. */
export function defaultStepKg(equipment: Equipment): number {
  return equipment === "free" ? 2 : 5;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** What comes after answering for a set at `kg`: another set at `next`, or the working weight. */
export function calibrationNext(
  earlier: SessionSet[],
  kg: number,
  answer: Effort,
  stepKg: number,
): { next: number } | { found: number } {
  if (answer === "right") return { found: kg };
  const answered = earlier.filter((s) => s.done && s.rir !== undefined);
  const lighter = answered.filter((s) => s.rir! >= EFFORT_RIR.light && s.kg < kg).map((s) => s.kg);
  const heavier = answered.filter((s) => s.rir! <= EFFORT_RIR.heavy && s.kg > kg).map((s) => s.kg);

  if (answer === "light") {
    // Jump about a quarter up while it's easy, but stay under anything already too heavy.
    let next = kg + stepKg * Math.max(1, Math.round((kg * 0.25) / stepKg));
    if (heavier.length) next = Math.min(next, Math.min(...heavier) - stepKg);
    return next > kg ? { next: round(next) } : { found: kg };
  }

  // Too heavy: halfway back to the last weight that was too light, or about 20% down.
  if (lighter.length) {
    const low = Math.max(...lighter);
    const mid = low + stepKg * Math.floor((kg - low) / stepKg / 2);
    return mid > low ? { next: round(mid) } : { found: low };
  }
  const next = kg - stepKg * Math.max(1, Math.round((kg * 0.2) / stepKg));
  return next > 0 ? { next: round(next) } : { found: kg };
}

/**
 * Apply the answer for the exercise's last done set. Either a new light set is
 * added, or the working weight is found: that set becomes the exercise's one work
 * set, the rest are dropped, and the workout moves on.
 */
export function answerCalibration(
  s: Session,
  exIndex: number,
  answer: Effort,
  stepKg: number,
): { session: Session; found?: number } {
  const ex = s.exercises[exIndex];
  let lastDone = -1;
  ex?.sets.forEach((x, j) => {
    if (x.done) lastDone = j;
  });
  if (!ex || lastDone === -1) return { session: s };
  const set = ex.sets[lastDone];
  const result = calibrationNext(ex.sets.slice(0, lastDone), set.kg, answer, stepKg);
  const answered = ex.sets.slice(0, lastDone + 1).map((x, j) => (j === lastDone ? { ...x, rir: EFFORT_RIR[answer] } : x));

  if ("next" in result) {
    const more: SessionSet = {
      kg: result.next,
      reps: set.targetReps ?? set.reps,
      type: "warmup",
      done: false,
      targetReps: set.targetReps,
      targetRepsMax: set.targetRepsMax,
    };
    const exercises = s.exercises.map((x, i) => (i === exIndex ? { ...x, sets: [...answered, more] } : x));
    return { session: { ...s, exercises } };
  }

  // The latest set at the found weight becomes the work set.
  let workIdx = -1;
  answered.forEach((x, j) => {
    if (x.kg === result.found) workIdx = j;
  });
  const sets = answered.map((x, j) => (j === workIdx ? { ...x, type: "normal" as const } : x));
  const exercises = s.exercises.map((x, i) => (i === exIndex ? { ...x, sets, foundKg: result.found } : x));
  let session: Session = { ...s, exercises, restEndsAt: null };
  const n = nextOpenExercise(session, exIndex);
  if (n !== -1) session = { ...session, currentIndex: n };
  return { session, found: result.found };
}

/** The exercise is waiting for "how did that feel?" about its last set. */
export function awaitingCalibrationAnswer(sets: SessionSet[]): boolean {
  const last = sets[sets.length - 1];
  return !!last && last.done && last.rir === undefined;
}

/**
 * Where weight-finding starts: about 60% of the last working weight when there
 * is one, else the planned weight, and at least one step.
 */
export function calibrationStartKg(lastKg: number | undefined, plannedKg: number, stepKg: number): number {
  if (lastKg && lastKg > 0) return Math.max(stepKg, Math.floor((lastKg * 0.6) / stepKg + 1e-9) * stepKg);
  return plannedKg > 0 ? plannedKg : stepKg;
}

/** Switch an exercise that hasn't started yet to weight-finding: one light set at the bottom of its range. */
export function startFindingWeight(s: Session, exIndex: number, startKg: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) => {
      if (i !== exIndex) return ex;
      const work = ex.sets.filter((x) => x.type !== "warmup");
      const first = work[0] ?? ex.sets[0];
      const lo = first?.targetReps ?? first?.reps ?? 10;
      const set: SessionSet = { kg: startKg, reps: lo, type: "warmup", done: false, targetReps: lo };
      if (first?.targetRepsMax) set.targetRepsMax = first.targetRepsMax;
      const next = { ...ex, calibrating: true, sets: [set] };
      delete next.foundKg;
      return next;
    }),
  };
}
