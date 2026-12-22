import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useActiveSession, useCompletedSessions, useExerciseMap, useNotesMap, useWorkout } from "../data/hooks";
import { discardSession, finishSession, saveSetup, updateSession } from "../data/sessions";
import { saveFoundWeight } from "../data/workouts";
import { advise, stepsFor, targetOf } from "../domain/coach";
import { adviceText, rirLabel } from "../domain/coachText";
import {
  answerCalibration,
  awaitingCalibrationAnswer,
  calibrationStartKg,
  defaultStepKg,
  startFindingWeight,
  type Effort,
} from "../domain/calibrate";
import type { Exercise, ExerciseNote, Session, SessionSet } from "../data/types";
import {
  addEntry,
  addSet,
  adjustRest,
  applyWeight,
  doneSetCount,
  loggedEffort,
  performances,
  setEffort,
  skipEffort,
  editSet,
  snapExercise,
  isExerciseComplete,
  nextOpenExercise,
  newEntry,
  nextSetType,
  removeEntry,
  removeSet,
  swapEntry,
  toggleSet,
} from "../domain/session";
import { EQUIPMENT_LABEL, MUSCLE_LABEL, SET_TYPE_LABEL, SET_TYPE_MARK } from "../domain/labels";
import { clock, gearKg, padStep, setText, switchWeight, typedWeight, weight, weightUnit, weightValue } from "../domain/format";
import { useNow } from "../lib/useNow";
import { useWakeLock } from "../lib/useWakeLock";
import { CheckIcon, ChevronDownIcon, InfoIcon, PlusIcon, SlidersIcon, SwapIcon } from "../ui/icons";
import { ExerciseThumb } from "../ui/ExerciseThumb";
import { getDefaultRest } from "../lib/workoutPrefs";
import { ExercisePicker } from "./ExercisePicker";
import { SwapSheet } from "./SwapSheet";
import { ExerciseGuide, MachineWeightsSheet } from "./ExerciseGuide";
import { addOnFor, settingsFor, stackFor, switchPin } from "../domain/machineWeights";
import { NumberPadSheet } from "../ui/NumberPad";
import { Sheet } from "../ui/Sheet";
import { Button } from "../ui/Button";

type PadTarget = { exIndex: number; setIndex: number; field: "kg" | "reps" };

const CALIBRATION_REST_MS = 60_000;

export function SessionPage() {
  const session = useActiveSession();
  const exercises = useExerciseMap();
  const notes = useNotesMap();
  useWakeLock(!!session);

  if (session === null) return <Navigate to="/train" replace />;
  if (!session || !exercises || !notes) return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  return <ActiveSession session={session} exercises={exercises} notes={notes} />;
}

/** A workout without exercises: nothing to log, so the only way on is to drop it. */
function EmptySession({ session }: { session: Session }) {
  const navigate = useNavigate();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-5 text-center">
      <h1 className="font-display text-[28px] font-semibold">{session.name} has no exercises</h1>
      <p className="mb-2 text-[15px] text-ink-2">Discard it, add exercises to the workout, then start it again.</p>
      <Button
        size="lg"
        block
        onClick={async () => {
          await discardSession(session.id);
          navigate("/train", { replace: true });
        }}
      >
        Discard workout
      </Button>
    </main>
  );
}

function ActiveSession({
  session,
  exercises,
  notes,
}: {
  session: Session;
  exercises: NonNullable<ReturnType<typeof useExerciseMap>>;
  notes: NonNullable<ReturnType<typeof useNotesMap>>;
}) {
  const navigate = useNavigate();
  const now = useNow(250);
  const [pad, setPad] = useState<PadTarget | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [picking, setPicking] = useState<"add" | "swap" | null>(null);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const cur = Math.min(session.currentIndex, session.exercises.length - 1);
  const ex = session.exercises[cur];
  const info = ex ? exercises.get(ex.exerciseId) : undefined;
  const note = ex ? notes.get(ex.exerciseId) : undefined;
  const setup = note?.mySetup;
  // The machine's real settings, when known: its pins, and what they make with the extra-weight switch.
  const settings = settingsFor(info, note);
  const addOn = addOnFor(info, note);
  const stack = stackFor(info, note);
  const completed = useCompletedSessions();
  const plan = useWorkout(session.workoutId);
  const inPlan = !!plan?.exercises.some((x) => x.exerciseId === ex?.exerciseId);
  // The plan's target for this exercise ("8–12" reps, 1–2 left), and what to do this time.
  const tgt = ex ? targetOf(ex) : null;
  const unit = info?.timed ? "s" : "reps";
  const target = tgt ? (tgt.hi ? `${tgt.lo}–${tgt.hi}` : String(tgt.lo)) : null;
  const effortTarget = ex?.targetRir ? rirLabel(ex.targetRir) : null;
  const todayKg = ex ? Math.max(0, ...ex.sets.filter((x) => x.type !== "warmup").map((x) => x.kg)) : 0;
  const advice =
    ex && info && completed && tgt && !ex.calibrating
      ? advise(
          tgt,
          performances(ex.exerciseId, completed.filter((c) => c.id !== session.id)),
          stepsFor(info, notes.get(ex.exerciseId), ex.stepKg),
          todayKg,
        )
      : null;
  const tip = advice
    ? adviceText(advice, { timed: info?.timed, plateLoaded: info?.machine?.plateLoaded, oneHorn: info?.machine?.oneHorn, target: tgt })
    : null;
  const askCalibration = !!ex?.calibrating && ex.foundKg == null && awaitingCalibrationAnswer(ex.sets);
  const askEffort =
    !!ex && !ex.calibrating && !!ex.targetRir && !ex.effortSkipped && isExerciseComplete(ex) && loggedEffort(ex) === undefined &&
    ex.sets.some((x) => x.type !== "warmup");
  const firstOpen = ex ? ex.sets.findIndex((s) => !s.done) : -1;
  // A weight that isn't printed on the stack needs the switch: say how to set it.
  const openKg = firstOpen !== -1 ? ex.sets[firstOpen].kg : 0;
  const pinKg = switchPin(openKg, settings, addOn);
  const completeCount = session.exercises.filter(isExerciseComplete).length;
  const totalSets = session.exercises.reduce((n, x) => n + x.sets.length, 0);
  const update = (fn: (s: Session) => Session) => updateSession(session.id, fn);

  useEffect(() => {
    chipRefs.current[cur]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [cur]);

  const restLeftMs = session.restEndsAt != null ? session.restEndsAt - now : null;
  const resting = restLeftMs != null && restLeftMs > 0;
  const restOver = restLeftMs != null && restLeftMs <= 0;

  const nextUp = (() => {
    if (!ex) return "";
    if (firstOpen !== -1) {
      const s = ex.sets[firstOpen];
      return `set ${setLabel(ex.sets, firstOpen)} · ${setText(s, info?.timed)}`;
    }
    const n = nextOpenExercise(session, cur);
    return n === -1 ? "all done — tap Finish" : (exercises.get(session.exercises[n].exerciseId)?.name ?? "next exercise");
  })();

  function onToggle(setIndex: number) {
    void update((s) => {
      const now = Date.now();
      let next = toggleSet(s, cur, setIndex, now);
      const nowDone = next.exercises[cur].sets[setIndex].done;
      // Light weight-finding sets need about a minute's rest, not the full rest.
      if (nowDone && next.exercises[cur].calibrating && next.restEndsAt != null) {
        const ms = Math.min(CALIBRATION_REST_MS, next.exercises[cur].restSeconds * 1000);
        next = { ...next, restEndsAt: now + ms, restTotalMs: ms };
      }
      // Exercises that ask "how did that feel?" move on once it's answered.
      const asks = next.exercises[cur].calibrating || next.exercises[cur].targetRir;
      if (nowDone && !asks && isExerciseComplete(next.exercises[cur])) {
        const n = nextOpenExercise(next, cur);
        if (n !== -1) next = { ...next, currentIndex: n };
      }
      return next;
    });
  }

  function onCalibrate(answer: Effort) {
    if (!ex || !info) return;
    const step = ex.stepKg ? gearKg(ex.stepKg) : defaultStepKg(info.equipment);
    const exerciseId = ex.exerciseId;
    let found: number | undefined;
    void update((s) => {
      const r = answerCalibration(s, cur, answer, step, settings?.pins, Date.now());
      found = r.found;
      return r.session;
    }).then(() => (found !== undefined ? saveFoundWeight(exerciseId, found, session.workoutId) : undefined));
  }

  const inWorkout = new Set(session.exercises.map((x) => x.exerciseId));

  function onAdd(e: Exercise) {
    const opts = { key: crypto.randomUUID(), restSeconds: plan?.restSeconds ?? getDefaultRest(), settings: settingsFor(e, notes.get(e.id)) };
    void update((s) => addEntry(s, newEntry(e, completed ?? [], opts)));
  }

  function onSwap(e: Exercise) {
    const { key } = ex;
    const opts = { key: crypto.randomUUID(), settings: settingsFor(e, notes.get(e.id)), likeTimed: info?.timed };
    void update((s) => {
      const at = s.exercises.findIndex((x) => x.key === key);
      if (at === -1) return s;
      const like = s.exercises[at];
      return swapEntry(s, at, newEntry(e, completed ?? [], { ...opts, restSeconds: like.restSeconds, like }));
    });
  }

  // Before the first set, any weighted exercise can switch to finding its weight.
  const canFind = !!ex && !!info && !ex.calibrating && info.equipment !== "bodyweight" && !ex.sets.some((x) => x.done);
  function onFindWeight() {
    if (!ex || !info) return;
    const step = ex.stepKg ? gearKg(ex.stepKg) : defaultStepKg(info.equipment);
    const lastKg = Math.max(0, ...ex.sets.filter((x) => x.type !== "warmup").map((x) => x.prevKg ?? x.kg));
    const startKg = calibrationStartKg(lastKg, 0, step, settings?.pins);
    void update((s) => startFindingWeight(s, cur, startKg));
  }

  // Correcting the machine moves today's open sets of this exercise onto its real settings.
  function onSettingsSaved(patch: Partial<ExerciseNote>) {
    if (!ex || !info) return;
    const n = { ...note, ...patch, exerciseId: ex.exerciseId };
    void update((s) => snapExercise(s, cur, settingsFor(info, n)));
  }

  function onEffort(rir: number | undefined) {
    void update((s) => {
      const next = rir === undefined ? skipEffort(s, cur) : setEffort(s, cur, rir);
      const n = nextOpenExercise(next, cur);
      return n === -1 ? next : { ...next, currentIndex: n };
    });
  }

  if (!ex) return <EmptySession session={session} />;

  return (
    <div className="mx-auto min-h-dvh max-w-md pb-[calc(200px+env(safe-area-inset-bottom))] pt-safe">
      <header className="flex items-center justify-between gap-2 px-4 pt-2">
        <Link
          to="/train"
          aria-label="Minimise workout"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink"
        >
          <ChevronDownIcon size={20} />
        </Link>
        <div className="text-center">
          <div className="font-display text-[22px] font-semibold tabular tracking-[-0.01em]">
            {clock((now - session.startedAt) / 1000)}
          </div>
          <div className="text-xs font-semibold text-ink-3">
            {session.name} · {completeCount} of {session.exercises.length} done
          </div>
        </div>
        <Button size="sm" onClick={() => setFinishOpen(true)}>
          Finish
        </Button>
      </header>

      <nav aria-label="Exercises in this workout" className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-4">
        {session.exercises.map((x, i) => {
          const name = exercises.get(x.exerciseId)?.name ?? x.exerciseId;
          const n = x.sets.filter((s) => s.done).length;
          const complete = isExerciseComplete(x);
          const isCur = i === cur;
          return (
            <button
              key={x.key}
              ref={(el) => {
                chipRefs.current[i] = el;
              }}
              type="button"
              aria-current={isCur ? "step" : undefined}
              aria-label={`${name}, ${n} of ${x.sets.length} sets done`}
              onClick={() => void update((s) => ({ ...s, currentIndex: i }))}
              className={clsx(
                "flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm",
                isCur ? "bg-ink font-bold text-bg" : "bg-surface font-semibold",
                !isCur && complete ? "text-ink-3" : !isCur && "text-ink",
              )}
            >
              {complete && !isCur ? <CheckIcon size={15} className="text-accent-text" /> : null}
              {name}
              {!complete || isCur ? (
                <span className={clsx("text-xs", isCur ? "text-bg opacity-60" : "text-ink-3")}>
                  {n}/{x.sets.length}
                </span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setPicking("add")}
          className="flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-accent-text"
        >
          <PlusIcon size={16} />
          Add exercise
        </button>
      </nav>

      <div className="mt-[18px] flex flex-col gap-4 px-4">
        <section>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em]">
                {info?.name ?? ex.exerciseId}
              </h1>
              {info ? (
                <div className="mt-1.5 text-sm text-ink-2">
                  {EQUIPMENT_LABEL[info.equipment]} · {info.primary.map((m) => MUSCLE_LABEL[m]).join(", ")}
                </div>
              ) : null}
            </div>
            {info ? (
              <button type="button" aria-label={`How to do the ${info.name}`} onClick={() => setGuideOpen(true)} className="shrink-0 scale-[1.35] origin-top-right">
                <ExerciseThumb exercise={info} />
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {info ? (
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface pl-2.5 pr-3 text-[13px] font-semibold text-ink"
              >
                <InfoIcon size={14} className="text-accent-text" />
                How to &amp; tips
              </button>
            ) : null}
            {info ? (
              <button
                type="button"
                onClick={() => setSwapOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface pl-2.5 pr-3 text-[13px] font-semibold text-ink"
              >
                <SwapIcon size={14} className="text-accent-text" />
                Swap
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-surface pl-2.5 pr-3 text-[13px] font-semibold text-ink"
            >
              <SlidersIcon size={14} className="shrink-0 text-ink-3" />
              <span className="truncate">{setup ?? <span className="text-ink-3">Add my setup (seat, pads…)</span>}</span>
            </button>
          </div>
          {target && !ex.calibrating ? (
            <div className="mt-2 text-sm text-ink-2">
              Aim for{" "}
              <strong className="font-semibold text-ink">
                {target} {unit}
              </strong>{" "}
              a set
              {effortTarget ? (
                <>
                  {" "}
                  · stop with <strong className="font-semibold text-ink">{effortTarget} left</strong>
                </>
              ) : null}
            </div>
          ) : null}
          {canFind ? (
            <button type="button" onClick={onFindWeight} className="mt-1 h-9 text-sm font-semibold text-accent-text">
              Not sure of the weight? Find it
            </button>
          ) : null}
        </section>

        {ex.calibrating || ex.foundKg != null ? (
          <section aria-label="Find your working weight" className="rounded-[18px] bg-accent-soft px-4 py-3 text-sm animate-rise">
            {ex.foundKg != null ? (
              <>
                <div className="font-bold text-accent-text">Working weight: {weight(ex.foundKg)}</div>
                <div className="mt-0.5 text-ink-2">
                  {inPlan ? "Saved to your plan. " : ""}That set counts as your first; do the rest at {weight(ex.foundKg)}
                  {tgt?.hi ? `, aiming for ${tgt.lo}–${tgt.hi} reps` : ""}.
                </div>
              </>
            ) : (
              <>
                <div className="font-bold text-accent-text">Find your working weight</div>
                <div className="mt-0.5 text-ink-2">
                  Do {tgt?.lo ?? "a few"} reps at a light weight, tick the set, and say how it felt. Go up until{" "}
                  {tgt?.lo ?? "those"} clean reps leave about 3–4 more in the tank.
                </div>
              </>
            )}
          </section>
        ) : tip ? (
          <section
            aria-label="What to do this time"
            className={clsx(
              "flex items-center gap-3 rounded-[18px] px-4 py-3 animate-rise",
              tip.tone === "careful" ? "bg-surface" : "bg-accent-soft",
            )}
          >
            <div className="min-w-0 flex-1 text-sm text-ink">
              <div className={clsx("font-bold", tip.tone === "careful" ? "text-record-text" : "text-accent-text")}>{tip.title}</div>
              <div className="mt-0.5 text-ink-2">{tip.body}</div>
            </div>
            {tip.useKg !== undefined ? (
              <button
                type="button"
                disabled={todayKg === tip.useKg}
                onClick={() => {
                  const useKg = tip.useKg!;
                  void update((s) => applyWeight(s, cur, useKg));
                }}
                className="h-11 shrink-0 rounded-[14px] bg-accent px-3.5 text-sm font-bold text-accent-ink disabled:bg-surface-3 disabled:text-ink-2"
              >
                {todayKg === tip.useKg ? "Using" : "Use"} {weight(tip.useKg)}
              </button>
            ) : null}
          </section>
        ) : null}

        {askCalibration ? (
          <section aria-label="How did that set feel" className="flex flex-col gap-2 border-y border-divider py-4 animate-rise">
            <div className="text-[15px] font-bold">
              How many more reps could you have done at {weight(ex.sets[ex.sets.length - 1].kg)}?
            </div>
            {(
              [
                ["light", "5 or more", "Too light, go up"],
                ["right", "3 or 4", "That's my weight"],
                ["heavy", "2 or fewer", "Too heavy, come down"],
              ] as const
            ).map(([answer, label, hint]) => (
              <button
                key={answer}
                type="button"
                onClick={() => onCalibrate(answer)}
                className={clsx(
                  "flex h-12 items-center justify-between rounded-[14px] px-4 text-left text-[15px] font-bold",
                  answer === "right" ? "bg-accent text-accent-ink" : "bg-surface-3 text-ink",
                )}
              >
                {label}
                <span className="text-[13px] font-semibold opacity-70">{hint}</span>
              </button>
            ))}
          </section>
        ) : null}

        {askEffort ? (
          <section aria-label="How hard was the last set" className="flex flex-col gap-2.5 border-y border-divider py-4 animate-rise">
            <div>
              <div className="text-[15px] font-bold">How many more reps could you have done on the last set?</div>
              {effortTarget ? <div className="mt-0.5 text-[13px] text-ink-2">The aim was {effortTarget}.</div> : null}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[0, 1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onEffort(n)}
                  className="h-12 rounded-[14px] bg-surface-3 font-display text-lg font-semibold"
                >
                  {n === 4 ? "4+" : n}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => onEffort(undefined)} className="h-9 text-[13px] font-semibold text-ink-3">
              Skip
            </button>
          </section>
        ) : null}

        <section aria-label="Sets" className="flex flex-col gap-1">
          <div className="grid grid-cols-[34px_1fr_74px_58px_48px] gap-2 px-2 pb-1 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-3">
            <span className="text-center">Set</span>
            <span>Previous</span>
            <span className="text-center">{weightUnit()}</span>
            <span className="text-center">{info?.timed ? "Secs" : "Reps"}</span>
            <span />
          </div>
          {pinKg !== undefined ? (
            <p className="px-2 pb-1 text-[13px] text-ink-2">
              For {weight(openKg)}, put the pin at {weight(pinKg)} and turn on the +{switchWeight(addOn!)} switch.
            </p>
          ) : null}
          {ex.sets.map((set, i) => (
            <SetRow
              key={i}
              label={ex.calibrating ? String(i + 1) : setLabel(ex.sets, i)}
              set={set}
              state={set.done ? "done" : i === firstOpen ? "active" : "later"}
              onType={() => void update((s) => editSet(s, cur, i, { type: nextSetType(set.type) }))}
              onKg={() => setPad({ exIndex: cur, setIndex: i, field: "kg" })}
              onReps={() => setPad({ exIndex: cur, setIndex: i, field: "reps" })}
              onToggle={() => onToggle(i)}
            />
          ))}
          {ex.calibrating ? null : (
            <div className="mt-0.5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void update((s) => addSet(s, cur))}
                className="h-11 rounded-[14px] px-4 text-sm font-semibold text-ink-2"
              >
                + Add set
              </button>
              {ex.sets.length > 1 && !ex.sets[ex.sets.length - 1].done ? (
                <button
                  type="button"
                  onClick={() => void update((s) => removeSet(s, cur, s.exercises[cur].sets.length - 1))}
                  className="h-11 rounded-[14px] px-4 text-sm font-semibold text-ink-3"
                >
                  Remove last set
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>

      {resting ? (
        <div
          role="timer"
          aria-label="Rest timer"
          className="fixed inset-x-3 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-[calc(28rem-24px)] animate-slideup flex-col gap-3.5 rounded-[26px] bg-surface-2 p-4 shadow-float"
        >
          <div className="flex items-center gap-3.5">
            <RestRing fraction={session.restTotalMs ? restLeftMs! / session.restTotalMs : 0} />
            <div className="min-w-0 flex-1">
              <div className="font-display text-[40px] font-semibold leading-none tabular tracking-[-0.02em]">
                {clock(Math.ceil(restLeftMs! / 1000))}
              </div>
              <div className="mt-1 truncate text-[13px] text-ink-2">Then {nextUp}</div>
            </div>
          </div>
          <div className="grid grid-cols-[1fr_1fr_1.3fr] gap-2">
            <button
              type="button"
              aria-label="Remove 15 seconds"
              onClick={() => void update((s) => adjustRest(s, -15000, Date.now()))}
              className="h-12 rounded-[14px] bg-surface-3 text-base font-bold"
            >
              −15s
            </button>
            <button
              type="button"
              aria-label="Add 15 seconds"
              onClick={() => void update((s) => adjustRest(s, 15000, Date.now()))}
              className="h-12 rounded-[14px] bg-surface-3 text-base font-bold"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => void update((s) => ({ ...s, restEndsAt: null }))}
              className="h-12 rounded-[14px] bg-ink text-base font-bold text-bg"
            >
              Skip rest
            </button>
          </div>
        </div>
      ) : restOver ? (
        <div
          role="status"
          className="fixed inset-x-3 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-[calc(28rem-24px)] animate-restpulse items-center gap-3 rounded-[26px] bg-record p-[18px] text-record-ink"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-extrabold uppercase tracking-[0.06em]">Rest's over — go</div>
            <div className="mt-1 truncate font-display text-[22px] font-semibold">
              {nextUp.charAt(0).toUpperCase() + nextUp.slice(1)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void update((s) => ({ ...s, restEndsAt: null }))}
            className="h-[52px] rounded-2xl bg-record-ink px-[18px] text-base font-semibold text-record"
          >
            OK
          </button>
        </div>
      ) : null}

      {pad ? (
        <NumberPadSheet
          open
          title={pad.field === "kg" ? "Weight" : info?.timed ? "Seconds" : "Reps"}
          unit={pad.field === "kg" ? weightUnit() : info?.timed ? "s" : "reps"}
          initial={
            pad.field === "kg"
              ? weightValue(session.exercises[pad.exIndex].sets[pad.setIndex].kg)
              : String(session.exercises[pad.exIndex].sets[pad.setIndex].reps)
          }
          options={pad.field === "kg" ? { decimals: 2, maxInt: 3, step: padStep() } : { decimals: 0, maxInt: 3, step: 1 }}
          header={
            pad.field === "kg" && info && (info.equipment === "machine" || info.equipment === "cable") && !info.machine?.plateLoaded ? (
              <StackChips
                weights={stack}
                addOnKg={addOn}
                pin={switchPin(session.exercises[pad.exIndex].sets[pad.setIndex].kg, settings, addOn)}
                current={session.exercises[pad.exIndex].sets[pad.setIndex].kg}
                onPick={(w) => {
                  const target = pad;
                  setPad(null);
                  void update((s) => editSet(s, target.exIndex, target.setIndex, { kg: w }));
                }}
                onFix={() => {
                  setPad(null);
                  setWeightsOpen(true);
                }}
              />
            ) : undefined
          }
          onClose={() => setPad(null)}
          onDone={(v) => {
            const n = Number.parseFloat(v) || 0;
            const target = pad;
            setPad(null);
            const patch = target.field === "kg" ? { kg: typedWeight(n, settings?.all, session.exercises[target.exIndex].sets[target.setIndex].kg) } : { reps: n };
            void update((s) => editSet(s, target.exIndex, target.setIndex, patch));
          }}
        />
      ) : null}

      {info ? (
        <Sheet open={guideOpen} onClose={() => setGuideOpen(false)} title={`How to do the ${info.name}`}>
          {guideOpen ? <ExerciseGuide exercise={info} note={note} onSettingsSaved={onSettingsSaved} /> : null}
        </Sheet>
      ) : null}
      {info ? (
        <MachineWeightsSheet
          open={weightsOpen}
          exercise={info}
          note={note}
          onClose={() => setWeightsOpen(false)}
          onSaved={(w) => {
            setWeightsOpen(false);
            onSettingsSaved({ weights: w });
          }}
        />
      ) : null}

      {info ? (
        <SwapSheet
          open={swapOpen}
          current={info}
          exercises={exercises}
          inWorkout={inWorkout}
          doneSets={ex.sets.filter((x) => x.done).length}
          onClose={() => setSwapOpen(false)}
          onPick={(e) => {
            setSwapOpen(false);
            onSwap(e);
          }}
          onBrowse={() => {
            setSwapOpen(false);
            setPicking("swap");
          }}
          onRemove={
            session.exercises.length > 1 && !ex.sets.some((x) => x.done)
              ? () => {
                  setSwapOpen(false);
                  void update((s) => removeEntry(s, cur));
                }
              : undefined
          }
        />
      ) : null}
      {picking ? (
        <ExercisePicker
          title={picking === "add" ? "Add exercise" : "Swap for"}
          inWorkout={inWorkout}
          onClose={() => setPicking(null)}
          onPick={(e) => {
            setPicking(null);
            if (picking === "add") onAdd(e);
            else onSwap(e);
          }}
        />
      ) : null}

      <Sheet
        open={finishOpen}
        onClose={() => {
          setFinishOpen(false);
          setConfirmDiscard(false);
        }}
        title="Finish workout"
      >
        {confirmDiscard ? (
          <div className="flex flex-col gap-3">
            <h2 className="font-display text-2xl font-semibold">Discard this workout?</h2>
            <p className="text-sm text-ink-2">All sets logged in this workout will be deleted. This can't be undone.</p>
            <Button
              size="lg"
              block
              className="!bg-danger !text-danger-ink"
              onClick={async () => {
                await discardSession(session.id);
                navigate("/train", { replace: true });
              }}
            >
              Discard workout
            </Button>
            <Button size="lg" variant="secondary" block onClick={() => setConfirmDiscard(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <h2 className="font-display text-2xl font-semibold">Finish {session.name}?</h2>
            <p className="text-sm text-ink-2">
              {doneSetCount(session)} of {totalSets} sets logged. Unticked sets won't be saved.
            </p>
            <Button
              size="lg"
              block
              disabled={doneSetCount(session) === 0}
              onClick={async () => {
                await finishSession(session.id);
                navigate(`/session/${session.id}/done`, { replace: true });
              }}
            >
              Finish workout
            </Button>
            <Button size="lg" variant="secondary" block onClick={() => setFinishOpen(false)}>
              Keep going
            </Button>
            <button
              type="button"
              onClick={() => setConfirmDiscard(true)}
              className="h-11 text-sm font-semibold text-danger"
            >
              Discard workout
            </button>
          </div>
        )}
      </Sheet>

      <SetupSheet
        open={setupOpen}
        exerciseName={info?.name ?? ""}
        initial={setup ?? ""}
        onClose={() => setSetupOpen(false)}
        onSave={async (v) => {
          await saveSetup(ex.exerciseId, v);
          setSetupOpen(false);
        }}
      />
    </div>
  );
}

/** "W", "D", "F" for special sets; normal sets are numbered 1, 2, 3 skipping warm-ups. */
function setLabel(sets: SessionSet[], i: number): string {
  const t = sets[i].type;
  if (t !== "normal") return SET_TYPE_MARK[t];
  return String(sets.slice(0, i + 1).filter((s) => s.type === "normal").length);
}

function SetRow({
  label,
  set,
  state,
  onType,
  onKg,
  onReps,
  onToggle,
}: {
  label: string;
  set: SessionSet;
  state: "done" | "active" | "later";
  onType: () => void;
  onKg: () => void;
  onReps: () => void;
  onToggle: () => void;
}) {
  const prev = set.prevKg != null && set.prevReps != null ? `${weightValue(set.prevKg)} × ${set.prevReps}` : "—";
  const valueCls = clsx(
    "h-12 rounded-[14px] font-display text-xl font-semibold tabular",
    state === "active" ? "bg-surface-3 text-ink" : "bg-transparent",
    state === "done" && "text-ink",
    state === "later" && "text-ink-3",
  );
  return (
    <div
      className={clsx(
        "grid grid-cols-[34px_1fr_74px_58px_48px] items-center gap-2 rounded-[18px] px-2",
        state === "active" ? "bg-surface py-2.5" : "py-1.5",
        state === "done" && "animate-flash",
      )}
    >
      <button
        type="button"
        onClick={onType}
        aria-label={`Set ${label}, ${SET_TYPE_LABEL[set.type]}. Tap to change type`}
        className={clsx(
          "h-11 rounded-xl font-display text-base font-semibold",
          set.type === "normal" ? (state === "active" ? "text-ink" : "text-ink-3") : "text-record-text",
        )}
      >
        {label}
      </button>
      <span className="truncate text-[13px] text-ink-3 tabular">{prev}</span>
      <button type="button" aria-label={`Weight ${weight(set.kg)}, edit`} onClick={onKg} className={valueCls}>
        {weightValue(set.kg)}
      </button>
      <button type="button" aria-label={`${set.reps} reps, edit`} onClick={onReps} className={valueCls}>
        {set.reps}
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={set.done ? `Undo set ${label}` : `Log set ${label}`}
        aria-pressed={set.done}
        className={clsx(
          "flex h-12 w-12 items-center justify-center rounded-full",
          set.done && "animate-pop bg-accent text-accent-ink",
          state === "active" && "border-2 border-accent text-accent-text",
          state === "later" && "border-2 border-surface-3 text-ink-3",
        )}
      >
        <CheckIcon size={22} strokeWidth={set.done ? 3 : 2.6} />
      </button>
    </div>
  );
}

function RestRing({ fraction }: { fraction: number }) {
  const C = 169.6;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <circle cx="32" cy="32" r="27" fill="none" stroke="var(--surface-3)" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r="27"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - f)}
        transform="rotate(-90 32 32)"
        style={{ transition: "stroke-dashoffset .25s linear" }}
      />
    </svg>
  );
}

function SetupSheet({
  open,
  exerciseName,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  exerciseName: string;
  initial: string;
  onClose: () => void;
  onSave: (v: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="My setup">
      {open ? <SetupForm exerciseName={exerciseName} initial={initial} onSave={onSave} /> : null}
    </Sheet>
  );
}

function SetupForm({ exerciseName, initial, onSave }: { exerciseName: string; initial: string; onSave: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value);
      }}
    >
      <h2 className="font-display text-2xl font-semibold">My setup</h2>
      <label htmlFor="setup" className="text-sm text-ink-2">
        How you set up {exerciseName || "this machine"} — shown every time you do it.
      </label>
      <input
        id="setup"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Seat 4 · Back pad 2 · Wide grip"
        className="h-12 rounded-[14px] bg-surface-2 px-4 text-ink outline-none placeholder:text-ink-3"
      />
      <Button size="lg" block type="submit">
        Save
      </Button>
    </form>
  );
}

/** The weights printed on the machine's stack, to pick with one tap. */
function StackChips({
  weights,
  addOnKg,
  pin,
  current,
  onPick,
  onFix,
}: {
  weights?: number[];
  addOnKg?: number;
  /** The pin behind the current weight when it needs the switch. */
  pin?: number;
  current: number;
  onPick: (kg: number) => void;
  onFix: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {weights ? (
        <div role="group" aria-label="Weights on this machine" className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5">
          {weights.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={w === (pin ?? current)}
              onClick={() => onPick(w)}
              className={clsx(
                "h-10 min-w-[48px] shrink-0 rounded-xl px-2.5 font-display text-[16px] font-semibold tabular",
                w === (pin ?? current) ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
              )}
            >
              {weightValue(w)}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2 text-[12px] text-ink-3">
        {weights && addOnKg && (pin !== undefined || weights.includes(current)) ? (
          <button
            type="button"
            aria-pressed={pin !== undefined}
            onClick={() => onPick(pin ?? Math.round((current + addOnKg) * 100) / 100)}
            className={clsx("h-9 rounded-full px-3 text-[13px] font-semibold", pin !== undefined ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink")}
          >
            +{switchWeight(addOnKg)} switch {pin !== undefined ? "on" : "off"}
          </button>
        ) : (
          <span>{weights ? "The weights on this machine" : "The app doesn't know this stack yet"}</span>
        )}
        <button type="button" onClick={onFix} className="h-8 shrink-0 font-semibold text-accent-text">
          {weights ? "Not what the machine says?" : "Add its weights"}
        </button>
      </div>
    </div>
  );
}
