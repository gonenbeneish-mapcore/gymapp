import type { Exercise, PlannedSet, Session, SessionExercise, SessionSet, SetType, Workout } from "../data/types";
import { calibrationStartKg, defaultStepKg } from "./calibrate";
import { gearKg } from "./format";
import { landKg, type Settings } from "./machineWeights";

export const DEFAULT_REST_SECONDS = 90;

/** Done sets that count toward volume and records (warm-ups don't). */
export function workingSets(ex: SessionExercise): SessionSet[] {
  return ex.sets.filter((s) => s.done && s.type !== "warmup");
}

/**
 * The exercises of a workout, each once. One that was swapped out and back in has two
 * rows, which count as a single performance with all their sets.
 */
export function mergedExercises(s: Session): SessionExercise[] {
  const out = new Map<string, SessionExercise>();
  for (const ex of s.exercises) {
    const seen = out.get(ex.exerciseId);
    if (!seen) {
      out.set(ex.exerciseId, ex);
      continue;
    }
    const merged: SessionExercise = { ...seen, ...ex, key: seen.key, sets: [...seen.sets, ...ex.sets] };
    // Still finding the weight only if neither row got past it.
    if (!seen.calibrating || !ex.calibrating) delete merged.calibrating;
    out.set(ex.exerciseId, merged);
  }
  return [...out.values()];
}

/**
 * How an exercise was done in one workout. If one row was still finding the weight and
 * another has real sets, only the real ones count: the light tries aren't a starting point.
 */
function performedIn(s: Session, exerciseId: string): SessionExercise | undefined {
  const rows = s.exercises.filter((e) => e.exerciseId === exerciseId && workingSets(e).length > 0);
  const real = rows.filter((e) => !e.calibrating);
  return mergedExercises({ ...s, exercises: real.length ? real : rows })[0];
}

export type Performance = { ex: SessionExercise; at: number };

/**
 * The last time this exercise was really done (newest first list), with work sets.
 * Weight-finding runs are skipped: their light sets aren't a starting point.
 */
export function lastPerformed(exerciseId: string, completedNewestFirst: Session[]): Performance | undefined {
  for (const s of completedNewestFirst) {
    const ex = performedIn(s, exerciseId);
    if (ex && !ex.calibrating) return { ex, at: s.startedAt };
  }
  return undefined;
}

export function lastPerformance(exerciseId: string, completedNewestFirst: Session[]): SessionExercise | undefined {
  return lastPerformed(exerciseId, completedNewestFirst)?.ex;
}

/**
 * The weight and reps each planned set starts from: what was done last time, or the
 * plan where it was changed since then. Work sets follow work sets and warm-ups
 * follow warm-ups, so light sets from finding the weight never stand in for real ones.
 */
export function startingSets(
  planned: PlannedSet[],
  last: Performance | undefined,
): { kg: number; reps: number; prev?: SessionSet }[] {
  const done = last?.ex.sets.filter((s) => s.done) ?? [];
  const warmups = done.filter((s) => s.type === "warmup");
  const work = done.filter((s) => s.type !== "warmup");
  const newer = (at: number | undefined) => at !== undefined && !!last && at > last.at;
  let w = 0;
  let n = 0;
  return planned.map((s) => {
    const prev = s.type === "warmup" ? warmups[w++] : work[n++];
    const newKg = newer(s.kgAt);
    return {
      kg: prev && !newKg ? prev.kg : s.kg,
      // A new weight starts from the plan's reps too.
      reps: prev && !newKg && !newer(s.repsAt) ? prev.reps : s.reps,
      prev,
    };
  });
}

/** Every time this exercise was done (weight-finding runs included), newest first. */
export function performances(exerciseId: string, completedNewestFirst: Session[]): Performance[] {
  return completedNewestFirst.flatMap((s) => {
    const ex = performedIn(s, exerciseId);
    return ex ? [{ ex, at: s.startedAt }] : [];
  });
}

/**
 * Build a new in-progress session from a workout plan. Each set starts with
 * what was actually done last time (so the user just ticks), falling back to
 * the plan; see `startingSets`. Last time's numbers are also kept for the
 * "Previous" column.
 */
export function createSessionFromWorkout(
  workout: Workout,
  completedNewestFirst: Session[],
  id: string,
  now: number,
  /** The real settings of each exercise's machine, when known: planned weights land on them. */
  settingsFor: (exerciseId: string) => Settings | undefined = () => undefined,
): Session {
  const exercises: SessionExercise[] = workout.exercises.map((we, index) => {
    const last = lastPerformed(we.exerciseId, completedNewestFirst);
    const settings = settingsFor(we.exerciseId);
    const base: SessionExercise = {
      key: entryKey(id, index),
      exerciseId: we.exerciseId,
      restSeconds: we.restSeconds ?? workout.restSeconds ?? DEFAULT_REST_SECONDS,
      sets: [],
    };
    if (we.targetRir) base.targetRir = we.targetRir;
    if (we.stepKg) base.stepKg = we.stepKg;
    if (we.needsWeight) {
      // Find the working weight: one light set at the bottom of the range, then more as needed.
      const planned = we.sets.find((s) => s.type !== "warmup") ?? we.sets[0];
      const lastKg = last ? Math.max(...workingSets(last.ex).map((x) => x.kg)) : undefined;
      return {
        ...base,
        calibrating: true,
        plannedSets: we.sets.filter((s) => s.type !== "warmup").length || 3,
        sets: [
          {
            kg: calibrationStartKg(lastKg, planned?.kg ?? 0, gearKg(we.stepKg ?? 2.5), settings?.pins),
            reps: planned?.reps ?? 10,
            type: "warmup" as const,
            done: false,
            targetReps: planned?.reps,
            targetRepsMax: planned?.repsMax,
          },
        ],
      };
    }
    const start = startingSets(we.sets, last);
    return {
      ...base,
      sets: we.sets.map((planned, i) => {
        const { kg, reps, prev: p } = start[i];
        return {
          kg: landKg(kg, settings),
          reps,
          type: planned.type ?? p?.type ?? "normal",
          done: false,
          prevKg: p?.kg,
          prevReps: p?.reps,
          targetKg: planned.kg,
          targetReps: planned.reps,
          targetRepsMax: planned.repsMax,
        };
      }),
    };
  });
  return {
    id,
    workoutId: workout.id,
    name: workout.name,
    startedAt: now,
    currentIndex: 0,
    restEndsAt: null,
    exercises,
  };
}

/** Key for the exercise at `index` when a session is first built. */
export function entryKey(sessionId: string, index: number): string {
  return `${sessionId}:${index}`;
}

/** Give exercises saved before keys existed (old sessions, old backups) a key. */
export function withEntryKeys<T extends { id: string; exercises: Array<{ key?: string }> }>(
  s: T,
): T & { exercises: Array<{ key: string }> } {
  const seen = new Set<string>();
  const exercises = s.exercises.map((ex, i) => {
    let key = ex.key && !seen.has(ex.key) ? ex.key : entryKey(s.id, i);
    while (seen.has(key)) key = `${key}'`;
    seen.add(key);
    return { ...ex, key };
  });
  return { ...s, exercises } as T & { exercises: Array<{ key: string }> };
}

/* ---------- edits (all return a new session) ---------- */

function mapSet(
  s: Session,
  exIndex: number,
  setIndex: number,
  fn: (set: SessionSet) => SessionSet,
): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) =>
      i !== exIndex ? ex : { ...ex, sets: ex.sets.map((set, j) => (j === setIndex ? fn(set) : set)) },
    ),
  };
}

/** Tick or un-tick a set. Ticking starts the rest timer (not before a drop set); undoing the last tick stops it. */
export function toggleSet(s: Session, exIndex: number, setIndex: number, now: number): Session {
  const ex = s.exercises[exIndex];
  const set = ex?.sets[setIndex];
  if (!ex || !set) return s;
  const done = !set.done;
  let next = mapSet(s, exIndex, setIndex, (x) => ({ ...x, done, doneAt: done ? now : undefined }));
  // After another set, "how many reps were left?" is worth asking again.
  if (ex.effortSkipped) {
    next = { ...next, exercises: next.exercises.map((x, i) => (i === exIndex ? { ...x, effortSkipped: undefined } : x)) };
  }
  if (done) {
    const following = ex.sets[setIndex + 1];
    if (following?.type === "drop") {
      next = { ...next, restEndsAt: null };
    } else {
      const ms = ex.restSeconds * 1000;
      next = { ...next, restEndsAt: now + ms, restTotalMs: ms };
    }
  } else if (!s.exercises.some((x) => x.sets.some((y) => y.done && y !== set && (y.doneAt ?? 0) > (set.doneAt ?? 0)))) {
    next = { ...next, restEndsAt: null };
  }
  return next;
}

/**
 * Change one set. A new weight also goes to the later sets of the exercise that
 * aren't done yet and still had the old weight, so it's fixed once, not set by set.
 */
export function editSet(
  s: Session,
  exIndex: number,
  setIndex: number,
  patch: Partial<Pick<SessionSet, "kg" | "reps" | "type">>,
): Session {
  const old = s.exercises[exIndex]?.sets[setIndex];
  const next = mapSet(s, exIndex, setIndex, (x) => ({ ...x, ...patch }));
  if (patch.kg === undefined || !old || old.kg === patch.kg) return next;
  const warm = old.type === "warmup";
  return {
    ...next,
    exercises: next.exercises.map((ex, i) =>
      i !== exIndex
        ? ex
        : {
            ...ex,
            sets: ex.sets.map((x, j) =>
              j > setIndex && !x.done && x.kg === old.kg && (x.type === "warmup") === warm ? { ...x, kg: patch.kg! } : x,
            ),
          },
    ),
  };
}

/** Move the sets of an exercise that aren't done yet onto the machine's real settings. */
export function snapExercise(s: Session, exIndex: number, settings: Settings | undefined): Session {
  if (!settings) return s;
  return {
    ...s,
    exercises: s.exercises.map((ex, i) =>
      i !== exIndex ? ex : { ...ex, sets: ex.sets.map((x) => (x.done ? x : { ...x, kg: landKg(x.kg, settings) })) },
    ),
  };
}

/** Record how many reps were left on the exercise's last done work set. */
export function setEffort(s: Session, exIndex: number, rir: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) => {
      if (i !== exIndex) return ex;
      let last = -1;
      ex.sets.forEach((x, j) => {
        if (x.done && x.type !== "warmup") last = j;
      });
      if (last === -1) return ex;
      return { ...ex, sets: ex.sets.map((x, j) => (j === last ? { ...x, rir } : x)) };
    }),
  };
}

/** Don't ask how many reps were left on this exercise. */
export function skipEffort(s: Session, exIndex: number): Session {
  return { ...s, exercises: s.exercises.map((ex, i) => (i === exIndex ? { ...ex, effortSkipped: true } : ex)) };
}

/** The effort logged on the exercise's last done work set, if any. */
export function loggedEffort(ex: SessionExercise): number | undefined {
  const work = ex.sets.filter((x) => x.done && x.type !== "warmup");
  return work[work.length - 1]?.rir;
}

/** Set the weight of every work set (not warm-ups) that hasn't been done yet. */
export function applyWeight(s: Session, exIndex: number, kg: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) =>
      i !== exIndex ? ex : { ...ex, sets: ex.sets.map((x) => (x.done || x.type === "warmup" ? x : { ...x, kg })) },
    ),
  };
}

const TYPE_CYCLE: SetType[] = ["normal", "warmup", "drop", "failure"];
export function nextSetType(t: SetType): SetType {
  return TYPE_CYCLE[(TYPE_CYCLE.indexOf(t) + 1) % TYPE_CYCLE.length];
}

/** Append a set that copies the last one's numbers. */
export function addSet(s: Session, exIndex: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) => {
      if (i !== exIndex) return ex;
      const last = ex.sets[ex.sets.length - 1];
      const set: SessionSet = { kg: last?.kg ?? 0, reps: last?.reps ?? 10, type: "normal", done: false };
      return { ...ex, sets: [...ex.sets, set] };
    }),
  };
}

export function removeSet(s: Session, exIndex: number, setIndex: number): Session {
  return {
    ...s,
    exercises: s.exercises.map((ex, i) =>
      i !== exIndex || ex.sets.length <= 1 ? ex : { ...ex, sets: ex.sets.filter((_, j) => j !== setIndex) },
    ),
  };
}

/* ---------- changing the exercises of a workout in progress ---------- */

/**
 * An exercise that wasn't in the plan, ready to do. Its sets start from last
 * time's numbers; a weighted exercise never done before finds its weight first.
 * When it stands in for another one (`like`), it keeps that one's rest, number
 * of sets still to do, rep target and effort target.
 */
export function newEntry(
  info: Exercise,
  completedNewestFirst: Session[],
  opts: { key: string; restSeconds: number; settings?: Settings; like?: SessionExercise; likeTimed?: boolean },
): SessionExercise {
  const { like, settings } = opts;
  const prev = lastPerformance(info.id, completedNewestFirst)?.sets.filter((x) => x.done && x.type !== "warmup") ?? [];
  const entry: SessionExercise = { key: opts.key, exerciseId: info.id, restSeconds: opts.restSeconds, sets: [] };

  // Seconds and reps don't translate, so a target only carries over between exercises of the same kind.
  const keepTarget = !!like && !!opts.likeTimed === !!info.timed;
  const work = like?.sets.filter((x) => x.type !== "warmup") ?? [];
  const model = work[0] ?? like?.sets[0];
  const lo = keepTarget ? model?.targetReps : undefined;
  const hi = keepTarget ? model?.targetRepsMax : undefined;
  if (keepTarget && like.targetRir) entry.targetRir = like.targetRir;

  const planned = like?.calibrating ? (like.plannedSets ?? 3) : work.filter((x) => !x.done).length;
  const count = like ? planned || 1 : prev.length || 3;

  if (!prev.length && info.equipment !== "bodyweight") {
    const kg = calibrationStartKg(undefined, 0, defaultStepKg(info.equipment), settings?.pins);
    const first: SessionSet = { kg, reps: lo ?? 10, type: "warmup", done: false, targetReps: lo ?? 10 };
    if (hi) first.targetRepsMax = hi;
    return { ...entry, calibrating: true, plannedSets: count, sets: [first] };
  }

  entry.sets = Array.from({ length: count }, (_, i) => {
    const p = prev[i] ?? prev[prev.length - 1];
    const set: SessionSet = {
      kg: landKg(p?.kg ?? 0, settings),
      reps: p?.reps ?? lo ?? (info.timed ? 30 : 10),
      type: "normal",
      done: false,
    };
    if (prev[i]) {
      set.prevKg = prev[i].kg;
      set.prevReps = prev[i].reps;
    }
    if (lo) set.targetReps = lo;
    if (hi) set.targetRepsMax = hi;
    return set;
  });
  return entry;
}

/** Add an exercise at the end and go to it. */
export function addEntry(s: Session, entry: SessionExercise): Session {
  return { ...s, exercises: [...s.exercises, entry], currentIndex: s.exercises.length };
}

/** Put `entry` in place of an exercise. Sets already done on the old one stay, in their own row before it. */
export function swapEntry(s: Session, exIndex: number, entry: SessionExercise): Session {
  const old = s.exercises[exIndex];
  if (!old) return s;
  const done = old.sets.filter((x) => x.done);
  const kept = done.length ? [{ ...old, sets: done }] : [];
  return {
    ...s,
    exercises: [...s.exercises.slice(0, exIndex), ...kept, entry, ...s.exercises.slice(exIndex + 1)],
    currentIndex: exIndex + kept.length,
  };
}

/** Take an exercise out; a workout always keeps at least one. */
export function removeEntry(s: Session, exIndex: number): Session {
  if (s.exercises.length <= 1 || !s.exercises[exIndex]) return s;
  const exercises = s.exercises.filter((_, i) => i !== exIndex);
  const at = s.currentIndex > exIndex ? s.currentIndex - 1 : s.currentIndex;
  return { ...s, exercises, currentIndex: Math.min(at, exercises.length - 1) };
}

/* ---------- fixing a finished workout ---------- */

/**
 * An exercise left while finding its weight counts as really done once real sets are
 * added to it afterwards. Returns the fixed workout and the weight each one was done at.
 */
export function settleCalibration(s: Session): { session: Session; found: { exerciseId: string; kg: number }[] } {
  const found: { exerciseId: string; kg: number }[] = [];
  const exercises = s.exercises.map((ex) => {
    const work = workingSets(ex);
    if (!ex.calibrating || !work.length) return ex;
    const next = { ...ex, foundKg: Math.max(...work.map((x) => x.kg)) };
    delete next.calibrating;
    delete next.plannedSets;
    found.push({ exerciseId: ex.exerciseId, kg: next.foundKg });
    return next;
  });
  return { session: found.length ? { ...s, exercises } : s, found };
}

/** Change just this set (unlike `editSet`, the other sets stay as they are). */
export function fixSet(
  s: Session,
  exIndex: number,
  setIndex: number,
  patch: Partial<Pick<SessionSet, "kg" | "reps" | "type" | "done">>,
): Session {
  return mapSet(s, exIndex, setIndex, (x) => ({ ...x, ...patch }));
}

/** Add a set that was done but not logged, copying the last one's numbers. */
export function addDoneSet(s: Session, exIndex: number): Session {
  const next = addSet(s, exIndex);
  return mapSet(next, exIndex, next.exercises[exIndex].sets.length - 1, (x) => ({ ...x, done: true }));
}

/** Add an exercise that was done but not logged: one set, starting from the numbers of the time before. */
export function addPastEntry(s: Session, info: Exercise, before: Session[], key: string): Session {
  const last = lastPerformance(info.id, before)?.sets.find((x) => x.done && x.type !== "warmup");
  const set: SessionSet = { kg: last?.kg ?? 0, reps: last?.reps ?? (info.timed ? 30 : 10), type: "normal", done: true };
  return { ...s, exercises: [...s.exercises, { key, exerciseId: info.id, restSeconds: DEFAULT_REST_SECONDS, sets: [set] }] };
}

/** Set how long a finished workout took, by moving its end. */
export function withMinutes(s: Session, minutes: number): Session {
  return { ...s, endedAt: s.startedAt + minutes * 60_000 };
}

/** Add or remove rest time. Once the rest has run out, added time counts from now. */
export function adjustRest(s: Session, deltaMs: number, now: number): Session {
  if (s.restEndsAt == null) return s;
  const end = Math.max(now, Math.max(s.restEndsAt, now) + deltaMs);
  return { ...s, restEndsAt: end, restTotalMs: Math.max(s.restTotalMs ?? 0, end - now) };
}

export function isExerciseComplete(ex: SessionExercise): boolean {
  return ex.sets.length > 0 && ex.sets.every((x) => x.done);
}

/** Next unfinished exercise after `from`, wrapping around; -1 when all are done. */
export function nextOpenExercise(s: Session, from: number): number {
  const n = s.exercises.length;
  for (let k = 1; k <= n; k++) {
    const j = (from + k) % n;
    if (j !== from && !isExerciseComplete(s.exercises[j])) return j;
  }
  return -1;
}

/* ---------- summary ---------- */

export function volume(s: Session): number {
  return s.exercises.reduce((sum, ex) => sum + workingSets(ex).reduce((a, x) => a + x.kg * x.reps, 0), 0);
}

export function doneSetCount(s: Session): number {
  return s.exercises.reduce((n, ex) => n + ex.sets.filter((x) => x.done).length, 0);
}

function bestSet(sets: SessionSet[]): SessionSet | undefined {
  return sets.reduce<SessionSet | undefined>(
    (best, x) => (!best || x.kg > best.kg || (x.kg === best.kg && x.reps > best.reps) ? x : best),
    undefined,
  );
}

export type RecordResult = {
  exerciseId: string;
  kind: "heaviest" | "reps";
  kg: number;
  reps: number;
  previous: { kg: number; reps: number };
};

/**
 * Personal records in `s` compared with all earlier completed sessions.
 * First time doing an exercise is not a record (nothing to beat).
 */
export function findRecords(s: Session, earlier: Session[]): RecordResult[] {
  const out: RecordResult[] = [];
  for (const ex of mergedExercises(s)) {
    const best = bestSet(workingSets(ex));
    if (!best) continue;
    const history = earlier.flatMap((e) =>
      e.exercises.filter((x) => x.exerciseId === ex.exerciseId).flatMap(workingSets),
    );
    const prevBest = bestSet(history);
    if (!prevBest) continue;
    if (best.kg > prevBest.kg) {
      out.push({ exerciseId: ex.exerciseId, kind: "heaviest", kg: best.kg, reps: best.reps, previous: { kg: prevBest.kg, reps: prevBest.reps } });
    } else if (best.kg === prevBest.kg && best.reps > prevBest.reps) {
      out.push({ exerciseId: ex.exerciseId, kind: "reps", kg: best.kg, reps: best.reps, previous: { kg: prevBest.kg, reps: prevBest.reps } });
    }
  }
  return out;
}

export type Comparison = { exerciseId: string; kg: number; reps: number; trend: "up" | "same" | "down" | "new" };

/** Best set per exercise vs the same exercise in `previous` (e.g. last time this workout was done). */
export function compareWith(s: Session, previous: Session | undefined): Comparison[] {
  const before = previous ? mergedExercises(previous) : [];
  return mergedExercises(s).flatMap((ex) => {
    const best = bestSet(workingSets(ex));
    if (!best) return [];
    const prevEx = before.find((x) => x.exerciseId === ex.exerciseId);
    const prev = prevEx ? bestSet(workingSets(prevEx)) : undefined;
    let trend: Comparison["trend"] = "new";
    if (prev) {
      const a = best.kg * 1000 + best.reps;
      const b = prev.kg * 1000 + prev.reps;
      trend = a > b ? "up" : a < b ? "down" : "same";
    }
    return [{ exerciseId: ex.exerciseId, kg: best.kg, reps: best.reps, trend }];
  });
}

/* ---------- planning ---------- */

/**
 * The workout after the one done most recently (in plan order); first plan if none done yet.
 * Workouts from a program rotate among themselves, and a program added since the
 * last workout comes up next.
 */
export function nextWorkout(workouts: Workout[], completedNewestFirst: Session[]): Workout | undefined {
  const sorted = [...workouts].sort((a, b) => a.order - b.order);
  // A workout without exercises can't be done, so it never comes up.
  const ready = (w: Workout) => w.exercises.length > 0;
  const lastWithPlan = completedNewestFirst.find((s) => s.workoutId && sorted.some((w) => w.id === s.workoutId));
  if (!lastWithPlan) return sorted.find(ready);
  const added = sorted.find((w) => ready(w) && w.programId && w.createdAt > lastWithPlan.startedAt);
  if (added) return added;
  const last = sorted.find((w) => w.id === lastWithPlan.workoutId)!;
  const group = sorted.filter((w) => w.programId === last.programId);
  const at = group.indexOf(last) + 1;
  return [...group.slice(at), ...group.slice(0, at)].find(ready) ?? sorted.find(ready);
}

/** The week containing `now`, starting on `firstDay` (0 Sunday, 1 Monday), as local midnights. */
export function weekDays(now: Date, firstDay = 1): Date[] {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() - firstDay + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
