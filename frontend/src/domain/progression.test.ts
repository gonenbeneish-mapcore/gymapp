import { afterEach, describe, expect, it } from "vitest";
import { fromUnit, setWeightUnit, weightValue } from "./format";
import { nextWeight } from "./progression";

const free = { equipment: "free" as const };

describe("nextWeight", () => {
  it("adds 2.5 kg when nothing else is known", () => {
    expect(nextWeight(45, free)).toEqual({ kg: 47.5, how: "step" });
  });

  it("uses the machine's add-on lever when the plate size isn't known", () => {
    expect(nextWeight(45, { equipment: "machine", addOnKg: 2.5 })).toEqual({ kg: 47.5, how: "add-on" });
  });

  it("steps through real machine settings: plate, plate + add-on, next plate", () => {
    const vitality = { equipment: "machine" as const, plateKg: 5, addOnKg: 2.5, stackKg: 109 };
    expect(nextWeight(45, vitality)).toEqual({ kg: 47.5, how: "add-on" });
    expect(nextWeight(47.5, vitality)).toEqual({ kg: 50, how: "plate" });
    const noLever = { equipment: "machine" as const, plateKg: 4.5 };
    expect(nextWeight(45, noLever)).toEqual({ kg: 49.5, how: "plate" });
  });

  it("knows when you're at the top of the stack", () => {
    const stack = { equipment: "machine" as const, plateKg: 5, addOnKg: 2.5, stackKg: 77 };
    expect(nextWeight(75, stack)).toEqual({ kg: 77.5, how: "add-on" });
    expect(nextWeight(77.5, stack)).toEqual({ how: "top" });
    expect(nextWeight(90, { equipment: "machine", stackKg: 91 })).toEqual({ how: "top" });
  });

  it("adds a small plate to each arm on plate-loaded machines", () => {
    expect(nextWeight(40, { equipment: "machine", plateLoaded: true })).toEqual({ kg: 45, how: "plate" });
    expect(nextWeight(40, { equipment: "machine", plateLoaded: true, plateKg: 1.25 })).toEqual({ kg: 42.5, how: "plate" });
  });

  it("adds a single plate when the machine has one horn", () => {
    expect(nextWeight(40, { equipment: "machine", plateLoaded: true, oneHorn: true })).toEqual({ kg: 42.5, how: "plate" });
    expect(nextWeight(40, { equipment: "machine", plateLoaded: true, oneHorn: true, plateKg: 5 })).toEqual({ kg: 45, how: "plate" });
  });

  it("has nothing for bodyweight or zero weight", () => {
    expect(nextWeight(0, free)).toBeNull();
    expect(nextWeight(10, { equipment: "bodyweight" })).toBeNull();
  });
});

describe("nextWeight in pounds", () => {
  afterEach(() => setWeightUnit("kg"));
  it("always goes up by the step, never to the same weight", () => {
    setWeightUnit("lb");
    for (const step of [5, 10]) {
      for (let lb = step; lb <= 500; lb += step) {
        const next = nextWeight(fromUnit(lb), { equipment: "free", plateKg: fromUnit(step) });
        expect(next && "kg" in next && weightValue(next.kg)).toBe(String(lb + step));
      }
    }
  });
});

describe("nextWeight on a known stack", () => {
  const steps = { equipment: "machine" as const, weights: [5, 9, 14, 18], addOnKg: 2.5 };
  it("says to turn the switch off when the next weight is a plain pin", () => {
    const s = { equipment: "machine" as const, weights: [14, 18, 23], addOnKg: 2.5 };
    expect(nextWeight(18, s)).toEqual({ kg: 20.5, how: "add-on" });
    expect(nextWeight(20.5, s)).toEqual({ kg: 23, how: "plate", switchOff: true });
  });

  it("goes to the next real setting, using the add-on lever between plates", () => {
    expect(nextWeight(9, steps)).toEqual({ kg: 11.5, how: "add-on" });
    expect(nextWeight(11.5, steps)).toEqual({ kg: 14, how: "plate", switchOff: true });
    expect(nextWeight(9, { ...steps, addOnKg: undefined })).toEqual({ kg: 14, how: "plate" });
    expect(nextWeight(20.5, steps)).toEqual({ how: "top" });
  });
});
