import type { Equipment } from "../data/types";
import { exactKg, gearKg, tidyKg } from "./format";
import { settingAbove, weightOptions } from "./machineWeights";

/** Fallback jump when we know nothing about the equipment's steps. */
export const DEFAULT_STEP_KG = 2.5;

/** What we know about how the weight can go up on this exercise. */
export type WeightSteps = {
  equipment: Equipment;
  /** One plate on the stack (from the user, or the maker's spec). */
  plateKg?: number;
  /** Extra weight a lever adds on top of the selected plate. */
  addOnKg?: number;
  /** Heaviest plate setting. */
  stackKg?: number;
  /** Plates go on each arm, so the smallest jump is two plates. */
  plateLoaded?: boolean;
  /** Plate-loaded with a single horn, so the smallest jump is one plate. */
  oneHorn?: boolean;
  /** The kg on each pin setting, when known; the next weight is always one of these (or one plus the add-on). */
  weights?: number[];
};

/**
 * The next weight up from `lastKg`:
 * - "plate" or "add-on": the next setting the machine can really make (plates, plus the add-on lever);
 *   on a plate-loaded machine, one more small plate on each arm (or one plate, when there's a single horn)
 * - "step": a plain 2.5 kg jump when the plate size isn't known (or the add-on size, if the machine has one)
 * - "top": already at the heaviest setting
 * - null: bodyweight, or nothing sensible to suggest
 */
export type NextWeight = { kg: number; how: "plate" | "add-on" | "step"; /** The switch was on and goes off again. */ switchOff?: boolean } | { how: "top" } | null;

const EPS = 0.01;

export function nextWeight(lastKg: number, s: WeightSteps): NextWeight {
  if (s.equipment === "bodyweight" || lastKg <= 0) return null;
  if (s.plateLoaded) {
    const plates = s.oneHorn ? 1 : 2;
    const jump = plates * (s.plateKg && s.plateKg > 0 ? s.plateKg : gearKg(DEFAULT_STEP_KG));
    return { kg: tidyKg(lastKg + jump), how: "plate" };
  }
  const addOn = s.addOnKg ?? 0;
  if (s.weights?.length) {
    const options = weightOptions(s.weights, addOn) ?? [];
    const next = settingAbove(lastKg, options);
    if (next === undefined) return { how: "top" };
    const isPin = (kg: number) => s.weights!.some((w) => Math.abs(w - kg) < EPS);
    if (!isPin(next)) return { kg: next, how: "add-on" };
    const wasOn = !!addOn && !isPin(lastKg) && isPin(lastKg - addOn);
    return wasOn ? { kg: next, how: "plate", switchOff: true } : { kg: next, how: "plate" };
  }
  const maxKg = s.stackKg !== undefined ? s.stackKg + addOn : Infinity;

  if (s.plateKg && s.plateKg > 0) {
    const plate = exactKg(s.plateKg);
    // Settings near the current weight: k plates, with or without the add-on.
    const k0 = Math.max(1, Math.floor((lastKg + EPS) / plate));
    for (let k = k0; k <= k0 + 2; k++) {
      for (const [raw, how] of [
        [k * plate, "plate"],
        [k * plate + addOn, "add-on"],
      ] as const) {
        if (how === "add-on" && !addOn) continue;
        // Compare what will be shown, so a rounding error never counts as heavier.
        const kg = tidyKg(raw);
        if (kg > lastKg + EPS) {
          if (kg > maxKg + EPS) return { how: "top" };
          return { kg, how };
        }
      }
    }
    return null;
  }

  const step = addOn > 0 ? addOn : gearKg(DEFAULT_STEP_KG);
  const kg = tidyKg(lastKg + step);
  if (kg > maxKg + EPS) return { how: "top" };
  return { kg, how: addOn > 0 ? "add-on" : "step" };
}
