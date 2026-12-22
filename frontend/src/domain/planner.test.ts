import { describe, expect, it } from "vitest";
import type { Exercise, Session, Workout } from "../data/types";
import { createSessionFromWorkout } from "./session";
import { buildPrompt, parsePlan, planChanges, type Plan, type PlanContext } from "./planner";

const exercise = (id: string, patch: Partial<Exercise> = {}): Exercise => ({
  id,
  name: id,
  equipment: "machine",
  primary: ["chest"],
  secondary: [],
  description: "",
  steps: [],
  mistakes: [],
  alternatives: [],
  builtIn: true,
  ...patch,
});
const exercises = new Map(
  [
    exercise("chest-press"),
    exercise("leg-press"),
    exercise("db-row", { equipment: "free" }),
    exercise("plank", { equipment: "bodyweight", timed: true }),
  ].map((e) => [e.id, e]),
);
const workout: Workout = {
  id: "w1",
  name: "Full Body A",
  order: 0,
  restSeconds: 90,
  createdAt: 0,
  programId: "p",
  exercises: [
    { exerciseId: "chest-press", sets: [{ kg: 41, reps: 8, repsMax: 12 }, { kg: 41, reps: 8, repsMax: 12 }], targetRir: { min: 1, max: 2 }, stepKg: 5 },
    { exerciseId: "leg-press", restSeconds: 150, sets: [{ kg: 20, reps: 10, type: "warmup" }, { kg: 60, reps: 10 }] },
    { exerciseId: "plank", sets: [{ kg: 0, reps: 30 }] },
  ],
};
const session: Session = {
  id: "s1",
  workoutId: "w1",
  name: "Full Body A",
  startedAt: Date.UTC(2026, 11, 1, 10),
  endedAt: Date.UTC(2026, 11, 1, 11),
  currentIndex: 0,
  notes: "private note",
  exercises: [
    { key: "k", exerciseId: "db-row", restSeconds: 90, sets: [{ kg: 14, reps: 10, type: "normal", done: true, rir: 2 }] },
  ],
};
const ctx: PlanContext = { workouts: [workout], completed: [session], exercises, settingsFor: () => undefined, defaultRest: 90, now: Date.UTC(2026, 11, 5) };
const wrap = (workouts: unknown[]) => JSON.stringify({ format: "gymapp-plan", version: 1, workouts });
const plan = (workouts: unknown[]): Plan => {
  const r = parsePlan(wrap(workouts), exercises);
  if (!r.ok) throw new Error(r.error);
  return r.plan;
};

describe("buildPrompt", () => {
  const prompt = buildPrompt({ goal: "Bigger legs", workouts: [workout], completed: [session], exercises });

  it("holds the goal, plans, history and exercise ids, but not private notes", () => {
    expect(prompt).toContain("Bigger legs");
    expect(prompt).toContain('"id": "w1"');
    expect(prompt).toContain("db-row: 14 kg × 10 (2 reps left on the last set)");
    expect(prompt).toContain("- plank: plank (Bodyweight · Chest, timed)");
    expect(prompt).not.toContain("private note");
  });

  it("sending the current plans straight back changes nothing", () => {
    const json = /## My plans now\s+```json\s+([\s\S]*?)```/.exec(prompt)![1];
    const changes = planChanges(plan(JSON.parse(json).workouts), ctx);
    expect(changes.map((c) => c.kind)).toEqual(["same"]);
    expect(changes[0].exercises).toEqual(workout.exercises);
  });
});

describe("parsePlan", () => {
  const good = wrap([{ name: "New", exercises: [{ exerciseId: "chest-press", sets: 3, reps: [8, 12], kg: 40 }] }]);

  it("finds the plan in a chatty answer", () => {
    expect(parsePlan(`Sure! Here it is:\n\`\`\`json\n${good}\n\`\`\`\nEnjoy {it}`, exercises).ok).toBe(true);
    expect(parsePlan(`Here: ${good} done`, exercises).ok).toBe(true);
  });

  it("refuses text, other JSON, and a plan that was cut off", () => {
    for (const t of ["hello", '{"a":1}', good.slice(0, -10)]) expect(parsePlan(t, exercises).ok).toBe(false);
  });

  it("names exercises it doesn't know", () => {
    const r = parsePlan(wrap([{ name: "X", exercises: [{ exerciseId: "moon-press", sets: 3, reps: 8 }] }]), exercises);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("moon-press") });
  });

  it("refuses nonsense numbers, missing reps and backwards ranges", () => {
    for (const x of [
      { sets: 300, reps: 8 },
      { sets: 3 },
      { sets: 3, reps: [12, 8] },
      { sets: 3, reps: 8, kg: -5 },
      { sets: 3, reps: 8, kg: 5000 },
    ]) {
      expect(parsePlan(wrap([{ name: "X", exercises: [{ exerciseId: "chest-press", ...x }] }]), exercises).ok).toBe(false);
    }
  });
});

describe("planChanges", () => {
  it("lists what is added, changed, removed and moved", () => {
    const [c] = planChanges(
      plan([
        {
          id: "w1",
          name: "Full Body A",
          exercises: [
            { exerciseId: "plank", sets: 1, reps: 30, restSeconds: 90 },
            { exerciseId: "chest-press", sets: 3, reps: [8, 12], kg: 41, repsLeft: [1, 2] },
            { exerciseId: "db-row", sets: 3, reps: 10 },
          ],
        },
      ]),
      ctx,
    );
    expect(c.kind).toBe("changed");
    expect(c.reordered).toBe(true);
    expect(c.lines.map((l) => [l.exerciseId, l.kind])).toEqual([
      ["plank", "same"],
      ["chest-press", "changed"],
      ["db-row", "added"],
      ["leg-press", "removed"],
    ]);
    // Keeps the exercise's own weight step, and starts from last time when no weight is given.
    expect(c.exercises[1].stepKg).toBe(5);
    expect(c.exercises[2].sets[0].kg).toBe(14);
    expect(c.exercises[2].needsWeight).toBeUndefined();
  });

  it("finds the weight for an exercise never done, but not for bodyweight", () => {
    const [c] = planChanges(
      plan([{ name: "New", exercises: [{ exerciseId: "leg-press", sets: 3, reps: 10 }, { exerciseId: "plank", sets: 2, reps: 40, findWeight: true }] }]),
      ctx,
    );
    expect(c.kind).toBe("new");
    expect(c.exercises.map((x) => !!x.needsWeight)).toEqual([true, false]);
  });

  const work = (kg: number) => ({ exerciseId: "chest-press", sets: 2, reps: [8, 12], kg });
  const pressed: Session = {
    ...session,
    exercises: [{ key: "k", exerciseId: "chest-press", restSeconds: 90, sets: [46, 46].map((kg) => ({ kg, reps: 9, type: "normal", done: true })) }],
  };

  it("makes accepted weights and reps count in the next workout", () => {
    const [c] = planChanges(plan([{ id: "w1", name: "Full Body A", exercises: [{ ...work(50), reps: [5, 8] }] }]), { ...ctx, completed: [pressed] });
    const next = createSessionFromWorkout({ ...workout, exercises: c.exercises }, [pressed], "n", ctx.now + 1);
    expect(next.exercises[0].sets.map((s) => [s.kg, s.reps])).toEqual([[50, 5], [50, 5]]);
  });

  it("compares with the weight in use, not an older one saved in the plan", () => {
    const prompt = buildPrompt({ goal: "", workouts: [workout], completed: [pressed], exercises });
    expect(prompt).toContain('"kg": 46');
    const [c] = planChanges(plan([{ id: "w1", name: "Full Body A", exercises: [work(46)] }]), { ...ctx, completed: [pressed] });
    const next = createSessionFromWorkout({ ...workout, exercises: c.exercises }, [pressed], "n", ctx.now + 1);
    expect(next.exercises[0].sets.map((s) => [s.kg, s.reps])).toEqual([[46, 9], [46, 9]]);
    const [lighter] = planChanges(plan([{ id: "w1", name: "Full Body A", exercises: [work(41)] }]), { ...ctx, completed: [pressed] });
    expect(lighter.lines[0]).toMatchObject({ kind: "changed" });
  });

  it("gives a warm-up without a weight about half the working weight", () => {
    const sets = [{ type: "warmup", reps: 10 }, { kg: 40, reps: 8 }];
    const [c] = planChanges(plan([{ name: "New", exercises: [{ exerciseId: "chest-press", sets }] }]), { ...ctx, completed: [pressed] });
    expect(c.exercises[0].sets.map((s) => s.kg)).toEqual([20, 40]);
  });

  it("shows the default rest that a new workout really gets", () => {
    const [c] = planChanges(plan([{ name: "New", exercises: [work(40)] }]), { ...ctx, defaultRest: 120 });
    expect(c.lines[0].after).toContain("rest 2:00");
  });

  it("treats an id it doesn't know as a new workout", () => {
    const [c] = planChanges(plan([{ id: "made-up", name: "New", exercises: [{ exerciseId: "plank", sets: 1, reps: 30 }] }]), ctx);
    expect(c).toMatchObject({ kind: "new" });
    expect(c.id).toBeUndefined();
  });

  it("lands new weights on the machine's settings", () => {
    const [c] = planChanges(
      plan([{ name: "New", exercises: [{ exerciseId: "chest-press", sets: 2, reps: 10, kg: 40 }] }]),
      { ...ctx, settingsFor: () => ({ pins: [32, 36, 41, 45], all: [32, 36, 41, 45] }) },
    );
    expect(c.exercises[0].sets.map((s) => s.kg)).toEqual([41, 41]);
  });
});
