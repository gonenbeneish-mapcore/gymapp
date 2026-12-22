import { setWeightUnit, type WeightUnit } from "../domain/format";

const KEY = "gymapp.unit";

export function getUnit(): WeightUnit {
  try {
    if (localStorage.getItem(KEY) === "lb") return "lb";
  } catch {
    /* storage unavailable: use the default */
  }
  return "kg";
}

/** Use the saved unit everywhere. Call once at startup. */
export function applyUnit() {
  setWeightUnit(getUnit());
}

export function saveUnit(u: WeightUnit) {
  try {
    localStorage.setItem(KEY, u);
  } catch {
    /* storage unavailable (private mode): the choice just won't persist */
  }
  setWeightUnit(u);
}
