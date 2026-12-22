import type { Exercise, ExerciseNote, SessionExercise, SessionSet } from "../data/types";
import { nextWeight, type NextWeight, type WeightSteps } from "./progression";
import { exactKg, gearKg, tidyKg } from "./format";
import { addOnFor, settingAtMost, stackFor, weightOptions } from "./machineWeights";
import type { Performance } from "./session";

/** The plan's target for an exercise: a rep range and, optionally, how many reps to leave in the tank. */
export type Target = { lo: number; hi?: number; rirMin?: number; rirMax?: number };

/** What to do next time, following double progression: fill the rep range, then add weight. */
export type Advice =
  /** First real workout after finding the weight: use it and get the effort right. */
  | { kind: "settle"; kg: number }
  /** Every set reached the top of the range: go up one step. */
  | { kind: "add-weight"; lastKg: number; topReps: number; next: Extract<NextWeight, { kg: number }> }
  /** Every set reached the top, but the machine has no heavier setting. */
  | { kind: "top"; lastKg: number; topReps: number }
  /** Every set reached the top on a bodyweight move. */
  | { kind: "bodyweight-top"; topReps: number }
  /** Not every set at the top yet: same weight, add a rep or two. */
  | { kind: "add-reps"; kg: number; reps: number[]; topReps: number }
  /** The weight went up last time and the first set fell below the range: go back. */
  | { kind: "go-back"; kg: number; triedKg: number; lo: number }
  /** It felt harder than the target effort: repeat the weight. */
  | { kind: "hold"; kg: number; rir: number; target: { min: number; max: number } }
  /** No new rep or weight for two weeks: check recovery, then drop about 10%. */
  | { kind: "stalled"; kg: number; lighterKg: number; since: number };

const DAY = 24 * 60 * 60 * 1000;
const isWork = (s: SessionSet) => s.done && s.type !== "warmup";

/** The target an exercise in a session carries from its plan; null without a rep range. */
export function targetOf(ex: SessionExercise): Target | null {
  const planned = ex.sets.filter((s) => (ex.calibrating || s.type !== "warmup") && s.targetReps != null);
  if (!planned.length) return null;
  const lo = Math.min(...planned.map((s) => s.targetReps!));
  const hi = Math.max(...planned.map((s) => s.targetRepsMax ?? s.targetReps!));
  return { lo, hi: hi > lo ? hi : undefined, rirMin: ex.targetRir?.min, rirMax: ex.targetRir?.max };
}

const topKg = (ex: SessionExercise) => Math.max(0, ...ex.sets.filter(isWork).map((s) => s.kg));

/** Best estimated one-rep max of the work sets (reps for bodyweight), to tell progress from a stall. */
function score(ex: SessionExercise): number {
  const work = ex.sets.filter(isWork);
  return Math.max(0, ...work.map((s) => (s.kg > 0 ? s.kg * (1 + s.reps / 30) : s.reps)));
}

/** Better than before: a stronger best set, or more reps in all at the same weight. */
function beats(a: SessionExercise, b: SessionExercise): boolean {
  if (score(a) > score(b) + 0.01) return true;
  const reps = (ex: SessionExercise) => ex.sets.filter(isWork).reduce((n, s) => n + s.reps, 0);
  return Math.abs(topKg(a) - topKg(b)) < 0.01 && reps(a) > reps(b);
}

/**
 * The date progress stopped: there's a workout at least 13 days before the latest,
 * at least two since then, and none of those beat it. Undefined when still moving.
 * Going lighter starts the count again, so there's time to build back up.
 */
export function stalledSince(all: Performance[]): number | undefined {
  const dropped = all.findIndex((p, i) => i + 1 < all.length && topKg(p.ex) < topKg(all[i + 1].ex) - 0.01);
  const real = dropped === -1 ? all : all.slice(0, dropped + 1);
  if (!real.length) return undefined;
  const latest = real[0].at;
  const baseIdx = real.findIndex((p) => latest - p.at >= 13 * DAY);
  if (baseIdx < 2) return undefined;
  const base = real[baseIdx];
  if (real.slice(0, baseIdx).some((p) => beats(p.ex, base.ex))) return undefined;
  return base.at;
}

const roundDown = (kg: number, step: number) => Math.floor(kg / step + 1e-9) * step;

/**
 * What to do next on an exercise.
 * @param target the plan's rep range (and effort) for it
 * @param history earlier performances, newest first (weight-finding runs included)
 * @param steps how the weight can go up
 * @param todayKg the weight already entered for today; advice is dropped once it's above last time
 */
export function advise(
  target: Target,
  history: Performance[],
  steps: WeightSteps & { stepKg?: number },
  todayKg?: number,
): Advice | null {
  const real = history.filter((p) => !p.ex.calibrating && p.ex.sets.some(isWork));
  if (!real.length) {
    const found = history.find((p) => p.ex.calibrating && p.ex.foundKg != null);
    return found ? { kind: "settle", kg: found.ex.foundKg! } : null;
  }
  const hi = target.hi;
  if (hi === undefined) return null;

  const last = real[0].ex.sets.filter(isWork);
  const lastKg = Math.max(...last.map((s) => s.kg));
  if (todayKg !== undefined && todayKg > lastKg) return null;
  const bodyweight = steps.equipment === "bodyweight" || lastKg <= 0;

  // Filling the range is progress, however long it took.
  const topped = last.every((s) => s.reps >= hi);
  const since = topped ? undefined : stalledSince(real);
  if (since !== undefined && !bodyweight) {
    const step = steps.stepKg ?? steps.plateKg ?? gearKg(2.5);
    const options = weightOptions(steps.weights, steps.addOnKg);
    let lighterKg = options
      ? (settingAtMost(lastKg * 0.9, options) ?? settingAtMost(lastKg - 0.01, options) ?? 0)
      : roundDown(lastKg * 0.9, exactKg(step));
    if (lighterKg >= lastKg) lighterKg = lastKg - step;
    if (lighterKg > 0) return { kind: "stalled", kg: lastKg, lighterKg: options ? lighterKg : tidyKg(lighterKg), since };
  }

  const before = real[1]?.ex.sets.filter(isWork);
  if (before?.length) {
    const prevKg = Math.max(...before.map((s) => s.kg));
    if (lastKg > prevKg && last[0].reps < target.lo) return { kind: "go-back", kg: prevKg, triedKg: lastKg, lo: target.lo };
  }

  const rir = last[last.length - 1].rir;
  if (rir !== undefined && target.rirMin !== undefined && rir < target.rirMin) {
    return { kind: "hold", kg: lastKg, rir, target: { min: target.rirMin, max: target.rirMax ?? target.rirMin } };
  }

  if (topped) {
    if (bodyweight) return { kind: "bodyweight-top", topReps: hi };
    const next = nextWeight(lastKg, steps);
    if (!next) return null;
    if (next.how === "top") return { kind: "top", lastKg, topReps: hi };
    return { kind: "add-weight", lastKg, topReps: hi, next };
  }
  return { kind: "add-reps", kg: lastKg, reps: last.map((s) => s.reps), topReps: hi };
}

/**
 * How the weight can go up on an exercise: the plate the user measured, else the
 * maker's spec; for free weights the plan's step (e.g. 2 kg dumbbell pairs).
 */
export function stepsFor(info: Exercise, note: ExerciseNote | undefined, stepKg: number | undefined): WeightSteps & { stepKg?: number } {
  const step = stepKg === undefined ? undefined : gearKg(stepKg);
  return {
    equipment: info.equipment,
    plateKg: note?.plateKg ?? info.machine?.plateKg ?? (info.equipment === "free" ? step : undefined),
    addOnKg: addOnFor(info, note),
    stackKg: info.machine?.stackKg,
    plateLoaded: info.machine?.plateLoaded,
    oneHorn: info.machine?.oneHorn,
    weights: stackFor(info, note),
    stepKg: step,
  };
}
