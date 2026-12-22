import { afterEach, describe, expect, it } from "vitest";
import { fromUnit, setWeightUnit, weightValue } from "./format";
import type { Exercise } from "../data/types";
import { evenStack, optionsFor, parseWeights, poundStack, snapKg, stackFor, landKg, settingsFor, stackLabel, switchPin, typedStack, weightOptions } from "./machineWeights";

describe("typing a machine's weights in pounds", () => {
  afterEach(() => setWeightUnit("kg"));
  it("keeps the exact kg of the settings that stay the same", () => {
    setWeightUnit("lb");
    const labels = [5, 9, 14, 18, 23];
    const machine = { id: "m", equipment: "machine", machine: { weights: labels } } as unknown as Exercise;
    const typed = labels.map((kg) => Number(weightValue(kg)));
    expect(typed).toEqual([10, 20, 30, 40, 50]);
    expect(typedStack(typed, machine)).toEqual(labels);
    expect(typedStack([10, 20, 35], machine)).toEqual([5, 9, fromUnit(35)]);
  });
});

describe("the extra-weight switch", () => {
  const row = { id: "row", equipment: "machine", machine: { weights: [5, 9, 14, 18, 23], addOnKg: 2.5 } } as unknown as Exercise;
  const plain = { ...row, machine: { weights: [5, 9, 14, 18, 23] } } as unknown as Exercise;

  it("a weight the machine doesn't have goes to a pin, not to a pin plus the switch", () => {
    expect(landKg(20, settingsFor(row, undefined))).toBe(18);
    // One that was really lifted with the switch stays.
    expect(landKg(20.5, settingsFor(row, undefined))).toBe(20.5);
    expect(switchPin(20.5, settingsFor(row, undefined), 2.5)).toBe(18);
    expect(switchPin(18, settingsFor(row, undefined), 2.5)).toBeUndefined();
  });

  it("can be turned on or off for a machine", () => {
    expect(settingsFor(plain, undefined)?.all).not.toContain(20.5);
    expect(settingsFor(plain, { exerciseId: "row", hasSwitch: true })?.all).toContain(20.5);
    expect(landKg(20.5, settingsFor(row, { exerciseId: "row", hasSwitch: false }))).toBe(18);
  });
});

describe("machine weights", () => {
  it("labels a 10 lb stack in kg the way Precor prints it", () => {
    // From the triceps machine at the gym: 5, 9, 14, 18 … 64, 68, 73.
    const s = poundStack(77);
    expect(s.slice(0, 6)).toEqual([5, 9, 14, 18, 23, 27]);
    expect(s.slice(-5)).toEqual([59, 64, 68, 73, 77]);
    expect(s).toHaveLength(17);
    expect(poundStack(109).at(-1)).toBe(109);
    expect(evenStack(20, 5)).toEqual([5, 10, 15, 20]);
    expect(stackLabel(poundStack(77))).toBe("5, 9, 14 … 68, 73, 77 kg");
    expect(stackLabel([5, 10, 15])).toBe("5, 10, 15 kg");
  });

  it("reads typed lists", () => {
    expect(parseWeights("5, 9 14;18  23")).toEqual([5, 9, 14, 18, 23]);
    expect(parseWeights("5,9,14")).toEqual([5, 9, 14]);
    expect(parseWeights("2.5 5 7.5 5")).toEqual([2.5, 5, 7.5]);
    expect(parseWeights("none")).toEqual([]);
  });

  it("adds the add-on lever and snaps to the closest setting", () => {
    expect(weightOptions([5, 9, 14], 2.5)).toEqual([5, 7.5, 9, 11.5, 14, 16.5]);
    expect(weightOptions(undefined, 2.5)).toBeUndefined();
    expect(snapKg(10, [5, 9, 14])).toBe(9);
    expect(snapKg(11.5, [5, 9, 14])).toBe(9); // a tie goes to the lighter one
    expect(snapKg(100, [5, 9, 14])).toBe(14);
    expect(snapKg(10, undefined)).toBe(10);
  });

  it("prefers the user's list, then a measured plate, then the catalog", () => {
    const info = { id: "t", equipment: "machine", machine: { weights: [5, 9], addOnKg: 2.5 } } as Exercise;
    expect(stackFor(info, undefined)).toEqual([5, 9]);
    expect(stackFor(info, { exerciseId: "t", weights: [10, 20] })).toEqual([10, 20]);
    expect(stackFor(info, { exerciseId: "t", plateKg: 4.5 })).toBeUndefined();
    expect(stackFor({ ...info, machine: { plateLoaded: true, weights: [5] } } as Exercise, undefined)).toBeUndefined();
    expect(optionsFor(info, undefined)).toEqual([5, 7.5, 9, 11.5]);
  });
});
