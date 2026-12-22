import { afterEach, describe, expect, it } from "vitest";
import { fromUnit, gearKg, setWeightUnit, tidyKg, totalWeight, typedWeight, weight, weightValue } from "./format";
import { poundStack } from "./machineWeights";

afterEach(() => setWeightUnit("kg"));

describe("weights in kg", () => {
  it("shows and reads them as they are", () => {
    expect(weight(47.5)).toBe("47.5 kg");
    expect(fromUnit(47.5)).toBe(47.5);
    expect(gearKg(2.5)).toBe(2.5);
    expect(totalWeight(3240)).toBe("3,240 kg");
  });
});

describe("weights in pounds", () => {
  it("reads back every weight as it was typed", () => {
    setWeightUnit("lb");
    for (let lb = 2.5; lb <= 500; lb += 2.5) expect(weightValue(fromUnit(lb))).toBe(String(lb));
  });

  it("shows the plates of a pound stack, not its rounded kg labels", () => {
    setWeightUnit("lb");
    const stack = poundStack(100);
    expect(stack.map(weightValue)).toEqual(stack.map((_, i) => String((i + 1) * 10)));
    // Typing 30 picks the machine's own setting.
    expect(typedWeight(30, stack)).toBe(14);
  });

  it("keeps the exact weight when nothing was changed", () => {
    setWeightUnit("lb");
    expect(weightValue(45)).toBe("100");
    expect(typedWeight(100, undefined, 45)).toBe(45);
    expect(typedWeight(105, undefined, 45)).toBe(fromUnit(105));
  });

  it("moves jumps to 5 lb and doesn't drift over many steps", () => {
    setWeightUnit("lb");
    const step = gearKg(2.5);
    expect(weight(step)).toBe("5 lb");
    let kg = fromUnit(5);
    for (let i = 0; i < 40; i++) kg = tidyKg(kg + step);
    expect(kg).toBe(fromUnit(205));
  });
});
