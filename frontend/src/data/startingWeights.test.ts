import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { calibrationStartKg } from "../domain/calibrate";
import { settingsFor } from "../domain/machineWeights";
import { BEGINNER_3DAY, programWorkouts } from "../domain/program";
import { createSessionFromWorkout, newEntry } from "../domain/session";

/** The real program on the real machines: every first weight has to be printed on the stack. */
describe("starting weights", () => {
  const catalog = CATALOG.map((e) => ({ ...e, builtIn: true }));
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const settings = (id: string) => settingsFor(byId.get(id), undefined);
  const stacks = catalog.filter((e) => settings(e.id));

  it("the 3-day program starts every machine on one of its pins", () => {
    let checked = 0;
    for (const w of programWorkouts(BEGINNER_3DAY, () => "w", 0, 0)) {
      for (const x of createSessionFromWorkout(w, [], "s", 1, settings).exercises) {
        const pins = settings(x.exerciseId)?.pins;
        if (!pins) continue;
        for (const s of x.sets) expect(pins, x.exerciseId).toContain(s.kg);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("so does finding a weight again, and adding an exercise", () => {
    expect(stacks.length).toBeGreaterThan(10);
    for (const e of stacks) {
      const { pins } = settings(e.id)!;
      for (const last of pins) expect(pins, e.id).toContain(calibrationStartKg(last, 0, 5, pins));
      expect(pins, e.id).toContain(newEntry(e, [], { key: "k", restSeconds: 60, settings: settings(e.id) }).sets[0].kg);
    }
  });
});
