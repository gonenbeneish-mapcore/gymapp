import type { Exercise, ExerciseNote } from "../data/types";
import { KG_PER_LB, typedWeight, weightUnit, weightValue } from "./format";

const EPS = 0.01;

/**
 * The kg labels on a pound stack, as printed next to each pin hole: plates of
 * `stepLb` pounds up to about `maxKg`, each rounded to a whole kg
 * (10 lb → 5, 20 → 9, 30 → 14, 40 → 18 …).
 */
export function poundStack(maxKg: number, stepLb = 10): number[] {
  const count = Math.round(maxKg / KG_PER_LB / stepLb);
  return Array.from({ length: count }, (_, i) => Math.round((i + 1) * stepLb * KG_PER_LB));
}

/** Evenly spaced settings: `step`, 2×`step` … up to `maxKg`. */
export function evenStack(maxKg: number, step: number): number[] {
  const count = Math.max(1, Math.floor(maxKg / step + EPS));
  return Array.from({ length: count }, (_, i) => Math.round((i + 1) * step * 100) / 100);
}

/** Numbers typed by the user ("5, 9, 14 18"), sorted, without repeats or nonsense. */
export function parseWeights(text: string): number[] {
  // Commas separate weights ("5,9,14"); decimals use a point.
  const nums = (text.match(/\d+(?:\.\d+)?/g) ?? []).map((t) => Number.parseFloat(t));
  return [...new Set(nums.filter((n) => Number.isFinite(n) && n > 0 && n <= 500))].sort((a, b) => a - b);
}

/**
 * The pin settings on a machine's stack: the user's own list, else the catalog's.
 * None for plate-loaded machines, or when the user measured a plate weight instead.
 */
export function stackFor(info: Exercise | undefined, note: ExerciseNote | undefined): number[] | undefined {
  if (!info || info.machine?.plateLoaded) return undefined;
  if (note?.weights?.length) return note.weights;
  if (note?.plateKg) return undefined;
  return info.machine?.weights?.length ? info.machine.weights : undefined;
}

/** Every weight the machine can make: each pin setting, and each with the add-on lever. */
export function weightOptions(weights: number[] | undefined, addOnKg?: number): number[] | undefined {
  if (!weights?.length) return undefined;
  const all = addOnKg ? [...weights, ...weights.map((w) => Math.round((w + addOnKg) * 100) / 100)] : weights;
  return [...new Set(all)].sort((a, b) => a - b);
}

/** The weight options for an exercise, if its machine's settings are known. */
export function optionsFor(info: Exercise | undefined, note: ExerciseNote | undefined): number[] | undefined {
  return weightOptions(stackFor(info, note), info?.machine?.addOnKg);
}

/** The setting closest to `kg` (the lighter one on a tie). */
export function snapKg(kg: number, options: number[] | undefined): number {
  if (!options?.length || kg <= 0) return kg;
  let best = options[0];
  for (const o of options) if (Math.abs(o - kg) < Math.abs(best - kg) - EPS) best = o;
  return best;
}

/** The heaviest setting at or under `kg`, if any. */
export function settingAtMost(kg: number, options: number[]): number | undefined {
  let best: number | undefined;
  for (const o of options) if (o <= kg + EPS) best = o;
  return best;
}

/** The lightest setting above `kg`, if any. */
export function settingAbove(kg: number, options: number[]): number | undefined {
  return options.find((o) => o > kg + EPS);
}

/**
 * Typed settings in kg. A number that reads the same as a setting already known for the
 * machine keeps its exact weight: 20 lb stays the 9 kg printed on the stack.
 */
export function typedStack(values: number[], e: Exercise, note?: ExerciseNote): number[] {
  const known = [...(stackFor(e, note) ?? []), ...(e.machine?.weights ?? [])];
  return values.map((v) => typedWeight(v, known));
}

/** "5, 9, 14 … 68, 73, 77 kg": a stack list short enough for one line. */
export function stackLabel(weights: number[]): string {
  const list = weights.length > 7 ? [...weights.slice(0, 3).map(weightValue), "…", ...weights.slice(-3).map(weightValue)] : weights.map(weightValue);
  return `${list.join(", ").replace(", …,", " …")} ${weightUnit()}`;
}
