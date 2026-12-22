import { z } from "zod";
import type { Exercise, PlannedSet, Session, Workout, WorkoutExercise } from "../data/types";
import { exerciseMeta } from "./exerciseSearch";
import { exactKg, gearKg, tidyKg, weightUnit } from "./format";
import { landKg, type Settings } from "./machineWeights";
import { doneSetCount, lastPerformance, lastPerformed, startingSets } from "./session";
import { exerciseSummary, restLabel } from "./workout";

/**
 * Planning with an AI chat, without connecting to one: the app writes a prompt
 * (your plans, recent workouts and the exercises it knows), you paste it into
 * any AI, and paste its answer back. The answer is checked and shown as a list
 * of changes; nothing is saved until you accept.
 */
export const PLAN_FORMAT = "gymapp-plan";
export const PLAN_VERSION = 1;

/** Finished workouts included in the prompt. */
const HISTORY = 12;

/* ---------- the plan file ---------- */

const reps = z.number().int().min(1).max(600);
const range = z.tuple([reps, reps]);
const repTarget = z.union([reps, range]);
const weightKg = z.number().min(0).max(500);

const planSet = z.object({
  kg: weightKg.nullish(),
  reps: repTarget,
  type: z.enum(["normal", "warmup", "drop", "failure"]).nullish(),
});

const planExercise = z.object({
  exerciseId: z.string(),
  sets: z.union([z.number().int().min(1).max(12), z.array(planSet).min(1).max(12)]),
  reps: repTarget.nullish(),
  kg: weightKg.nullish(),
  findWeight: z.boolean().nullish(),
  restSeconds: z.number().int().min(0).max(900).nullish(),
  repsLeft: z.tuple([z.number().min(0).max(10), z.number().min(0).max(10)]).nullish(),
});

const planSchema = z.object({
  format: z.literal(PLAN_FORMAT),
  version: z.number().int().min(1),
  notes: z.string().nullish(),
  workouts: z
    .array(
      z.object({
        id: z.string().nullish(),
        name: z.string().trim().min(1).max(60),
        exercises: z.array(planExercise).min(1).max(20),
      }),
    )
    .min(1)
    .max(14),
});

type PlanExercise = z.infer<typeof planExercise>;
export type Plan = z.infer<typeof planSchema>;

function planReps(s: PlannedSet): number | [number, number] {
  return s.repsMax && s.repsMax > s.reps ? [s.reps, s.repsMax] : s.reps;
}

/**
 * A saved exercise with the weights the next workout really starts from. Plans keep
 * the weight they were made with, so after some workouts the saved one is out of date.
 */
function upToDate(x: WorkoutExercise, completed: Session[]): WorkoutExercise {
  if (x.needsWeight) return x;
  const start = startingSets(x.sets, lastPerformed(x.exerciseId, completed));
  return { ...x, sets: x.sets.map((s, i) => ({ ...s, kg: start[i].kg })) };
}

/** A saved exercise in the plan file's format, as short as it can be. */
function toPlanExercise(x: WorkoutExercise, defaultRest: number): PlanExercise {
  const [first] = x.sets;
  const same = x.sets.every(
    (s) => s.kg === first.kg && s.reps === first.reps && s.repsMax === first.repsMax && (s.type ?? "normal") === "normal",
  );
  const out: PlanExercise = same
    ? { exerciseId: x.exerciseId, sets: x.sets.length, reps: planReps(first), kg: first.kg }
    : {
        exerciseId: x.exerciseId,
        sets: x.sets.map((s) => ({ kg: s.kg, reps: planReps(s), ...(s.type && s.type !== "normal" ? { type: s.type } : {}) })),
      };
  if (x.needsWeight) out.findWeight = true;
  out.restSeconds = x.restSeconds ?? defaultRest;
  if (x.targetRir) out.repsLeft = [x.targetRir.min, x.targetRir.max];
  return out;
}

/* ---------- the prompt ---------- */

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "2026-12-01 Full Body A: Leg press 60 kg × 12, 12, 10 (2 reps left)" style lines. */
function historyLines(completed: Session[], exercises: Map<string, Exercise>): string[] {
  return completed.slice(0, HISTORY).flatMap((s) => {
    if (!doneSetCount(s)) return [];
    const lines = s.exercises.flatMap((ex) => {
      const work = ex.sets.filter((x) => x.done && x.type !== "warmup");
      if (!work.length) return [];
      const info = exercises.get(ex.exerciseId);
      const sets = work.map((x) => `${x.kg ? `${x.kg} kg × ` : ""}${x.reps}${info?.timed ? " s" : ""}`).join(", ");
      const left = work[work.length - 1].rir;
      return [`  - ${ex.exerciseId}: ${sets}${left !== undefined ? ` (${left} reps left on the last set)` : ""}`];
    });
    return [`- ${day(s.startedAt)}, ${s.name}`, ...lines];
  });
}

const EXAMPLE = {
  format: PLAN_FORMAT,
  version: PLAN_VERSION,
  notes: "One or two sentences on what changed and why.",
  workouts: [
    {
      id: "copy the id when changing a workout I have; leave it out for a new one",
      name: "Upper body",
      exercises: [
        { exerciseId: "chest-press", sets: 3, reps: [8, 12], kg: 40, restSeconds: 120, repsLeft: [1, 2] },
        { exerciseId: "lat-pulldown", sets: 3, reps: [8, 12], findWeight: true, restSeconds: 120, repsLeft: [1, 2] },
      ],
    },
  ],
};

export function buildPrompt({
  goal,
  workouts,
  completed,
  exercises,
}: {
  goal: string;
  workouts: Workout[];
  completed: Session[];
  exercises: Map<string, Exercise>;
}): string {
  const list = [...exercises.values()].sort((a, b) => a.id.localeCompare(b.id));
  const history = historyLines(completed, exercises);
  const plans = {
    workouts: workouts.map((w) => ({
      id: w.id,
      name: w.name,
      exercises: w.exercises.filter((x) => x.sets.length).map((x) => toPlanExercise(upToDate(x, completed), w.restSeconds)),
    })),
  };
  return `# Help me plan my gym workouts

You are helping me change the workout plans in my workout app. Read everything below, then answer with a plan the app can import.

## What I want

${goal.trim() || "Look at my recent workouts and suggest sensible changes to my plans."}

## How to answer

First explain the changes in a few short sentences. Then give one JSON code block in this format:

\`\`\`json
${JSON.stringify(EXAMPLE, null, 2)}
\`\`\`

Rules:

- Use only exercise ids from the list at the end. My gym has these.
- Include only workouts that are new or changed. Give every exercise of a workout you include, in order; an exercise you leave out is removed from it. Workouts you don't mention stay as they are.
- "kg" is always in kilograms${weightUnit() === "lb" ? " (I read weights in pounds, so use pounds when you explain)" : ""}, and is the total weight as I log it. Base it on my recent workouts. If I haven't done an exercise, leave "kg" out and set "findWeight" to true: the app then helps me find the weight.
- "reps" is a range like [8, 12] or one number. For exercises marked "timed" it is seconds.
- "repsLeft" is how many more good reps I should have left at the end of a set. "restSeconds" is the rest after each set.
- "sets" is a number, or a list like [{"type": "warmup", "kg": 20, "reps": 10}, {"kg": 40, "reps": [8, 12]}] when sets differ. Types: normal, warmup, drop, failure.

## My plans now

\`\`\`json
${JSON.stringify(plans, null, 1)}
\`\`\`

## My last workouts, newest first

${history.length ? history.join("\n") : "None yet."}

## Exercises

${list.map((e) => `- ${e.id}: ${e.name} (${exerciseMeta(e)}${e.timed ? ", timed" : ""})`).join("\n")}
`;
}

/* ---------- reading the answer ---------- */

export type PlanResult = { ok: true; plan: Plan } | { ok: false; error: string };

/** The JSON in an AI's answer: a code block if there is one that holds a plan, else the outermost braces. */
function findJson(text: string): unknown {
  const blocks = [...text.matchAll(/```[a-z]*\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  const open = text.indexOf("{");
  const close = text.lastIndexOf("}");
  if (open !== -1 && close > open) blocks.push(text.slice(open, close + 1));
  let first: unknown;
  for (const b of blocks) {
    try {
      const v: unknown = JSON.parse(b);
      if ((v as { format?: unknown } | null)?.format === PLAN_FORMAT) return v;
      first ??= v;
    } catch {
      /* not this one */
    }
  }
  return first;
}

const isRange = (r: unknown): r is [number, number] => Array.isArray(r);

export function parsePlan(text: string, exercises: Map<string, Exercise>): PlanResult {
  const json = findJson(text);
  if (json === undefined) {
    return { ok: false, error: "There's no complete plan in this text. Copy the AI's whole answer, including the code block." };
  }
  if ((json as { format?: unknown } | null)?.format !== PLAN_FORMAT) {
    return { ok: false, error: `This isn't a plan the app can read. Ask the AI to use the "${PLAN_FORMAT}" format from the prompt.` };
  }
  if (Number((json as { version?: unknown }).version) > PLAN_VERSION) {
    return { ok: false, error: "This plan is for a newer version of the app. Update the app first." };
  }
  const parsed = planSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `The plan has a mistake at "${issue.path.join(" › ") || "the top"}": ${issue.message}. Ask the AI to fix it.` };
  }
  const plan = parsed.data;

  const unknown = new Set(plan.workouts.flatMap((w) => w.exercises.map((x) => x.exerciseId)).filter((id) => !exercises.has(id)));
  if (unknown.size) {
    return { ok: false, error: `The app doesn't know these exercises: ${[...unknown].join(", ")}. Ask the AI to use only ids from the list.` };
  }
  const ids = plan.workouts.flatMap((w) => (w.id ? [w.id] : []));
  if (new Set(ids).size < ids.length) {
    return { ok: false, error: "The plan has the same workout twice. Ask the AI to give each workout once." };
  }
  for (const w of plan.workouts) {
    for (const x of w.exercises) {
      if (typeof x.sets === "number" && x.reps == null) {
        return { ok: false, error: `"${x.exerciseId}" in ${w.name} has no reps. Ask the AI to add them.` };
      }
      const targets = [x.reps, ...(typeof x.sets === "number" ? [] : x.sets.map((s) => s.reps)), x.repsLeft];
      if (targets.some((r) => isRange(r) && r[0] > r[1])) {
        return { ok: false, error: `"${x.exerciseId}" in ${w.name} has a range the wrong way round. Ask the AI to fix it.` };
      }
    }
  }
  return { ok: true, plan };
}

/* ---------- comparing with the current plans ---------- */

export type PlanContext = {
  workouts: Workout[];
  completed: Session[];
  exercises: Map<string, Exercise>;
  /** The machine's real settings, when known: planned weights land on them. */
  settingsFor: (exerciseId: string) => Settings | undefined;
  /** Rest between sets that a new workout gets. */
  defaultRest: number;
  now: number;
};

export type PlanLine = {
  kind: "added" | "removed" | "changed" | "same";
  exerciseId: string;
  before?: string;
  after?: string;
};

export type WorkoutChange = {
  /** The workout this replaces; missing for a new one. */
  id?: string;
  name: string;
  /** Its name now, when the plan renames it. */
  oldName?: string;
  kind: "new" | "changed" | "same";
  exercises: WorkoutExercise[];
  lines: PlanLine[];
  /** The exercises stay but come in another order. */
  reordered: boolean;
};

function half(kg: number, stepKg = 2.5): number {
  const step = exactKg(gearKg(stepKg));
  return kg > 0 ? tidyKg(Math.max(1, Math.round(kg / 2 / step)) * step) : 0;
}

function toWorkoutExercise(x: PlanExercise, old: WorkoutExercise | undefined, defaultRest: number, ctx: PlanContext): WorkoutExercise {
  const info = ctx.exercises.get(x.exerciseId);
  const bodyweight = info?.equipment === "bodyweight";
  const settings = ctx.settingsFor(x.exerciseId);
  const last = lastPerformance(x.exerciseId, ctx.completed)?.sets.filter((s) => s.done && s.type !== "warmup") ?? [];
  const lastKg = last.length ? Math.max(...last.map((s) => s.kg)) : undefined;
  // A weight that hasn't changed stays exactly as it was saved.
  const oldKgs = new Set(old?.sets.map((s) => s.kg));
  const land = (kg: number) => (oldKgs.has(kg) ? kg : settings ? landKg(kg, settings) : tidyKg(kg));

  const given = typeof x.sets === "number" ? Array.from({ length: x.sets }, () => ({ kg: x.kg, reps: x.reps!, type: undefined })) : x.sets;
  const noWeight = given.every((s) => (s.kg ?? x.kg) == null);
  const workKg = Math.max(0, ...given.filter((s) => s.type !== "warmup").map((s) => s.kg ?? x.kg ?? lastKg ?? 0));
  const sets = given.map((s, i): PlannedSet => {
    // A warm-up without its own weight is about half of the working weight.
    const warmup = s.type === "warmup" && s.kg == null;
    const kg = warmup ? half(workKg, old?.stepKg) : (s.kg ?? x.kg ?? undefined);
    const out: PlannedSet = { kg: land(kg ?? lastKg ?? 0), reps: isRange(s.reps) ? s.reps[0] : s.reps };
    if (isRange(s.reps) && s.reps[1] > s.reps[0]) out.repsMax = s.reps[1];
    if (s.type && s.type !== "normal") out.type = s.type;
    // What the plan changes has to win over what was done last time.
    const was = old?.sets[i];
    const kgAt = kg === undefined || was?.kg === out.kg ? was?.kgAt : ctx.now;
    const repsAt = was && was.reps === out.reps && was.repsMax === out.repsMax ? was.repsAt : ctx.now;
    if (kgAt) out.kgAt = kgAt;
    if (repsAt) out.repsAt = repsAt;
    return out;
  });

  const out: WorkoutExercise = { exerciseId: x.exerciseId, sets };
  // An exercise that follows the default rest keeps following it.
  const follows = old && old.restSeconds === undefined && x.restSeconds === defaultRest;
  if (x.restSeconds != null && !follows) out.restSeconds = x.restSeconds;
  if (x.repsLeft) out.targetRir = { min: x.repsLeft[0], max: x.repsLeft[1] };
  if (old?.stepKg) out.stepKg = old.stepKg;
  if (!bodyweight && (x.findWeight || (noWeight && lastKg === undefined))) out.needsWeight = true;
  return out;
}

/** Everything about an exercise that the plan can change, in one line. */
function describe(x: WorkoutExercise, defaultRest: number, timed?: boolean): string {
  const rir = x.targetRir ? ` · ${x.targetRir.min === x.targetRir.max ? x.targetRir.min : `${x.targetRir.min}–${x.targetRir.max}`} left` : "";
  return `${exerciseSummary(x, timed)} · rest ${restLabel(x.restSeconds ?? defaultRest)}${rir}`;
}

/** Same training, whatever the text says (e.g. the order of warm-ups). */
function sameExercise(a: WorkoutExercise, b: WorkoutExercise, defaultRest: number): boolean {
  const key = (x: WorkoutExercise) =>
    JSON.stringify([
      x.sets.map((s) => [s.kg, s.reps, s.repsMax ?? null, s.type ?? "normal"]),
      x.restSeconds ?? defaultRest,
      x.targetRir ? [x.targetRir.min, x.targetRir.max] : null,
      !!x.needsWeight,
    ]);
  return key(a) === key(b);
}

/** What accepting the plan would do to each workout in it. */
export function planChanges(plan: Plan, ctx: PlanContext): WorkoutChange[] {
  return plan.workouts.map((w): WorkoutChange => {
    const current = w.id ? ctx.workouts.find((x) => x.id === w.id) : undefined;
    const rest = current?.restSeconds ?? ctx.defaultRest;
    const text = (x: WorkoutExercise) => describe(x, rest, ctx.exercises.get(x.exerciseId)?.timed);
    const now = (current?.exercises ?? []).map((x) => upToDate(x, ctx.completed));
    const left = [...now];
    const matched: WorkoutExercise[] = [];
    const lines: PlanLine[] = [];
    const exercises = w.exercises.map((x) => {
      const at = left.findIndex((o) => o.exerciseId === x.exerciseId);
      const old = at === -1 ? undefined : left.splice(at, 1)[0];
      const next = toWorkoutExercise(x, old, rest, ctx);
      if (old) matched.push(old);
      lines.push(
        !old
          ? { kind: "added", exerciseId: x.exerciseId, after: text(next) }
          : sameExercise(old, next, rest)
            ? { kind: "same", exerciseId: x.exerciseId, after: text(next) }
            : { kind: "changed", exerciseId: x.exerciseId, before: text(old), after: text(next) },
      );
      return next;
    });
    for (const old of left) lines.push({ kind: "removed", exerciseId: old.exerciseId, before: text(old) });

    const order = now.filter((x) => matched.includes(x));
    const reordered = order.some((x, i) => x !== matched[i]);
    if (!current) return { name: w.name, kind: "new", exercises, lines, reordered: false };
    const renamed = current.name !== w.name;
    const changed = renamed || reordered || lines.some((l) => l.kind !== "same");
    return {
      id: current.id,
      name: w.name,
      ...(renamed ? { oldName: current.name } : {}),
      kind: changed ? "changed" : "same",
      exercises,
      lines,
      reordered,
    };
  });
}
