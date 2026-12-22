import type { Equipment, Session, SessionSet } from "../data/types";
import { exactKg, gearKg, tidyKg } from "./format";
import { nextOpenExercise } from "./session";
import { settingAbove, settingAtMost, snapKg } from "./machineWeights";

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
  return gearKg(equipment === "free" ? 2 : 5);
}

const EPS = 0.02;

/**
 * What comes after answering for a set at `kg`: another set at `next`, or the working weight.
 * With `options` (the machine's pin settings), every weight it picks is one of them. The
 * switch is left for later, when the working weight goes up in small steps.
 */
export function calibrationNext(
  earlier: SessionSet[],
  kg: number,
  answer: Effort,
  stepKg: number,
  options?: number[],
): { next: number } | { found: number } {
  if (answer === "right") return { found: kg };
  const answered = earlier.filter((s) => s.done && s.rir !== undefined);
  const lighter = answered.filter((s) => s.rir! >= EFFORT_RIR.light && s.kg < kg).map((s) => s.kg);
  const heavier = answered.filter((s) => s.rir! <= EFFORT_RIR.heavy && s.kg > kg).map((s) => s.kg);
  if (options?.length) return onStack(kg, answer, lighter, heavier, options);
  const step = exactKg(stepKg);

  if (answer === "light") {
    // Jump about a quarter up while it's easy, but stay under anything already too heavy.
    let next = kg + step * Math.max(1, Math.round((kg * 0.25) / step));
    if (heavier.length) next = Math.min(next, Math.min(...heavier) - step);
    next = tidyKg(next);
    return next > kg + EPS ? { next } : { found: kg };
  }

  // Too heavy: halfway back to the last weight that was too light, or about 20% down.
  if (lighter.length) {
    const low = Math.max(...lighter);
    // Weights are kept to 10 g, so two steps can measure a hair under two.
    const mid = tidyKg(low + step * Math.floor((kg - low) / step / 2 + EPS));
    return mid > low + EPS ? { next: mid } : { found: low };
  }
  const next = tidyKg(kg - step * Math.max(1, Math.round((kg * 0.2) / step)));
  return next > 0 ? { next } : { found: kg };
}

/** `calibrationNext` on a machine whose settings are known: same moves, always landing on a real setting. */
function onStack(
  kg: number,
  answer: Effort,
  lighter: number[],
  heavier: number[],
  options: number[],
): { next: number } | { found: number } {
  if (answer === "light") {
    let next = snapKg(kg * 1.25, options);
    if (next <= kg) next = settingAbove(kg, options) ?? kg;
    if (heavier.length) next = Math.min(next, settingAtMost(Math.min(...heavier) - 0.01, options) ?? kg);
    return next > kg ? { next } : { found: kg };
  }
  if (lighter.length) {
    const low = Math.max(...lighter);
    const between = options.filter((o) => o > low + 0.01 && o < kg - 0.01);
    if (!between.length) return { found: low };
    return { next: snapKg((low + kg) / 2, between) };
  }
  let next = snapKg(kg * 0.8, options);
  if (next >= kg) next = settingAtMost(kg - 0.01, options) ?? kg;
  return next < kg ? { next } : { found: kg };
}

/**
 * Apply the answer for the exercise's last done set. Either a new light set is
 * added, or the working weight is found: that set counts as the first work set,
 * the rest of the planned sets follow at the same weight, and the rest timer
 * restarts at the full rest (when `now` is given).
 */
export function answerCalibration(
  s: Session,
  exIndex: number,
  answer: Effort,
  stepKg: number,
  options?: number[],
  now?: number,
): { session: Session; found?: number } {
  const ex = s.exercises[exIndex];
  let lastDone = -1;
  ex?.sets.forEach((x, j) => {
    if (x.done) lastDone = j;
  });
  if (!ex || lastDone === -1) return { session: s };
  const set = ex.sets[lastDone];
  const result = calibrationNext(ex.sets.slice(0, lastDone), set.kg, answer, stepKg, options);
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

  // The latest set at the found weight becomes the first work set; the others follow.
  let workIdx = -1;
  answered.forEach((x, j) => {
    if (x.kg === result.found) workIdx = j;
  });
  const lo = set.targetReps ?? set.reps;
  const more = Math.max(0, (ex.plannedSets ?? 3) - 1);
  const rest: SessionSet[] = Array.from({ length: more }, () => {
    const x: SessionSet = { kg: result.found, reps: lo, type: "normal", done: false, targetKg: result.found, targetReps: lo };
    if (set.targetRepsMax) x.targetRepsMax = set.targetRepsMax;
    return x;
  });
  const sets = [...answered.map((x, j) => (j === workIdx ? { ...x, type: "normal" as const } : x)), ...rest];
  const done = { ...ex, sets, foundKg: result.found };
  delete done.calibrating;
  delete done.plannedSets;
  const exercises = s.exercises.map((x, i) => (i === exIndex ? done : x));
  let session: Session = { ...s, exercises };
  if (!more) {
    session = { ...session, restEndsAt: null };
    const n = nextOpenExercise(session, exIndex);
    if (n !== -1) session = { ...session, currentIndex: n };
  } else if (now !== undefined) {
    // The real sets get the full rest, not the short one between light sets.
    session = { ...session, restEndsAt: now + ex.restSeconds * 1000, restTotalMs: ex.restSeconds * 1000 };
  }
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
export function calibrationStartKg(lastKg: number | undefined, plannedKg: number, stepKg: number, options?: number[]): number {
  if (options?.length) {
    if (lastKg && lastKg > 0) return settingAtMost(lastKg * 0.6, options) ?? options[0];
    return snapKg(plannedKg > 0 ? plannedKg : options[0], options);
  }
  if (lastKg && lastKg > 0) return tidyKg(Math.max(stepKg, Math.floor((lastKg * 0.6) / exactKg(stepKg) + 1e-9) * exactKg(stepKg)));
  return plannedKg > 0 ? gearKg(plannedKg) : stepKg;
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
      const next = { ...ex, calibrating: true, plannedSets: work.length || ex.sets.length || 3, sets: [set] };
      delete next.foundKg;
      return next;
    }),
  };
}
