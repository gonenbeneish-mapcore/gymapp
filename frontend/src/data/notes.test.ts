import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { db } from "./db";
import { saveHasSwitch, savePlateKg, saveSetup } from "./sessions";

describe("exercise notes", () => {
  it("remembers that a machine has no switch, and forgets it when asked", async () => {
    await saveHasSwitch("seated-row", false);
    expect(await db.exerciseNotes.get("seated-row")).toEqual({ exerciseId: "seated-row", hasSwitch: false });
    await saveHasSwitch("seated-row", undefined);
    expect(await db.exerciseNotes.get("seated-row")).toBeUndefined();
  });

  it("keeps setup and plate weight side by side, and removes the note when both are empty", async () => {
    await saveSetup("chest-press", "Seat 4");
    await savePlateKg("chest-press", 5);
    expect(await db.exerciseNotes.get("chest-press")).toEqual({ exerciseId: "chest-press", mySetup: "Seat 4", plateKg: 5 });

    await saveSetup("chest-press", "  ");
    expect(await db.exerciseNotes.get("chest-press")).toEqual({ exerciseId: "chest-press", plateKg: 5 });

    await savePlateKg("chest-press", undefined);
    expect(await db.exerciseNotes.get("chest-press")).toBeUndefined();
  });
});
