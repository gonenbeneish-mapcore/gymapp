/** 0:42, 12:05, 1:04:30 */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return (h ? `${h}:` : "") + `${mm}:${String(sec).padStart(2, "0")}`;
}

/** A plain number without trailing zeros: 47.5, 50, 12.25. */
export function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/* ---------- weight units ----------
 * Weights are always stored and calculated in kg. Pounds are only how they're
 * shown and typed, chosen in Settings (lib/units.ts sets it at startup).
 */

export type WeightUnit = "kg" | "lb";
export const KG_PER_LB = 0.45359237;

let unit: WeightUnit = "kg";

export function setWeightUnit(u: WeightUnit) {
  unit = u;
}

export function weightUnit(): WeightUnit {
  return unit;
}

/** kg → the unit in use. */
export function toUnit(kg: number): number {
  return unit === "lb" ? kg / KG_PER_LB : kg;
}

/** The unit in use → kg, to 10 g: what was typed reads back the same. */
export function fromUnit(value: number): number {
  return unit === "lb" ? Math.round(value * KG_PER_LB * 100) / 100 : value;
}

/**
 * A lifted weight as a number in the unit in use: "47.5", or "30" for 13.6 kg.
 * The whole-kg labels on a pound stack are rounded (30 lb is printed as 14 kg),
 * so a whole kg that is the label of a 10 lb step shows as that step.
 */
export function weightValue(kg: number): string {
  if (unit === "kg") return num(kg);
  if (kg >= 5 && Number.isInteger(kg)) {
    const step = Math.round(kg / KG_PER_LB / 10) * 10;
    if (Math.round(step * KG_PER_LB) === kg) return String(step);
  }
  return String(Math.round((kg / KG_PER_LB) * 10) / 10);
}

/** "47.5 kg" or "105 lb". */
export function weight(kg: number): string {
  return `${weightValue(kg)} ${unit}`;
}

/** kg lifted in total, with thousands separators: "3,240 kg". */
export function totalWeight(kg: number): string {
  return `${thousands(toUnit(kg))} ${unit}`;
}

/**
 * A weight typed by the user, in kg. When it reads the same as one of the
 * machine's settings, it is that setting.
 */
export function typedWeight(value: number, options?: number[]): number {
  const same = options?.find((o) => Number(weightValue(o)) === value);
  return same ?? fromUnit(value);
}

/** The +/− step on the number pad for a lifted weight, in the unit in use. */
export function padStep(): number {
  return unit === "lb" ? 5 : 2.5;
}

/** Clean up a calculated weight: to 10 g, or in pounds to the nearest half pound so steps don't drift. */
export function tidyKg(kg: number): number {
  return unit === "lb" ? fromUnit(Math.round(toUnit(kg) * 2) / 2) : Math.round(kg * 100) / 100;
}

/** A jump or starting weight given in kg, moved to the nearest 5 lb when using pounds. */
export function gearKg(kg: number): number {
  if (unit === "kg" || kg <= 0) return kg;
  return fromUnit(Math.max(1, Math.round(kg / KG_PER_LB / 5)) * 5);
}

export function thousands(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function shortDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function minutes(ms: number): string {
  return `${Math.max(1, Math.round(ms / 60000))} min`;
}
