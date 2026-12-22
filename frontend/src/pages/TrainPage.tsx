import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Screen, ScreenHeader, Section } from "../ui/layout";
import { GroupedList, ListRow } from "../ui/list";
import { buttonClass } from "../ui/buttonClass";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { CheckIcon, PlayIcon, PlusIcon, SlidersIcon } from "../ui/icons";
import { useActiveSession, useCompletedSessions, useExerciseMap, useWorkouts } from "../data/hooks";
import { startWorkout } from "../data/sessions";
import { addProgram, createWorkout, deleteWorkout } from "../data/workouts";
import { BEGINNER_3DAY, programStatus, type ProgramStatus } from "../domain/program";
import { ProgramInfo } from "./ProgramInfo";
import type { Exercise, Session, Workout } from "../data/types";
import { doneSetCount, nextWorkout, sameDay, volume, weekDays } from "../domain/session";
import { getWeekStart } from "../lib/weekStart";
import { MUSCLE_LABEL } from "../domain/labels";
import { clock, shortDate, totalWeight } from "../domain/format";
import { exerciseSummary } from "../domain/workout";
import { useDay } from "../lib/useDay";
import { useNow } from "../lib/useNow";
import { BackupReminder } from "./BackupReminder";

function muscleLine(w: Workout, exercises: Map<string, Exercise>) {
  const counts = new Map<string, number>();
  for (const we of w.exercises) {
    for (const m of exercises.get(we.exerciseId)?.primary ?? []) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => MUSCLE_LABEL[m as keyof typeof MUSCLE_LABEL])
    .join(" · ");
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function setCount(w: Workout) {
  return w.exercises.reduce((n, x) => n + x.sets.length, 0);
}

/** Rough duration: each set ≈ 45 s of work plus its rest. */
function estimateMinutes(w: Workout) {
  const sec = w.exercises.reduce((t, x) => t + x.sets.length * (45 + (x.restSeconds ?? w.restSeconds)), 0);
  return Math.round(sec / 60 / 5) * 5;
}

function lastDone(w: Workout, completed: Session[]) {
  return completed.find((s) => s.workoutId === w.id)?.startedAt;
}

export function TrainPage() {
  const navigate = useNavigate();
  const workouts = useWorkouts();
  const exercises = useExerciseMap();
  const completed = useCompletedSessions();
  const active = useActiveSession();
  const [preview, setPreview] = useState<Workout | null>(null);
  const [starting, setStarting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [adding, setAdding] = useState(false);
  const now = useDay();

  const program = (workouts ?? []).filter((w) => w.programId === BEGINNER_3DAY.id);
  const others = (workouts ?? []).filter((w) => w.programId !== BEGINNER_3DAY.id);
  const status = program.length && completed ? programStatus(program, completed, now) : undefined;

  const next = useMemo(
    () => (workouts && completed ? nextWorkout(workouts, completed) : undefined),
    [workouts, completed],
  );

  const today = new Date(now);
  const days = weekDays(today, getWeekStart());
  const thisWeek = (completed ?? []).filter((s) => s.startedAt >= days[0].getTime());

  async function start(w: Workout) {
    setStarting(true);
    try {
      await startWorkout(w.id);
      navigate("/session");
    } finally {
      setStarting(false);
    }
  }

  const loading = !workouts || !exercises || !completed || active === undefined;

  return (
    <Screen>
      <ScreenHeader
        kicker={today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        title="Train"
        action={
          <Link
            to="/settings"
            aria-label="Settings"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink"
          >
            <SlidersIcon size={20} />
          </Link>
        }
      />

      {active ? null : <BackupReminder />}

      {loading ? (
        <div className="h-[260px]" aria-busy="true" />
      ) : active ? (
        <ResumeCard session={active} />
      ) : next ? (
        <section
          aria-label="Next workout"
          className="flex animate-rise flex-col gap-[18px] [animation-delay:.05s]"
        >
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-semibold uppercase tracking-[0.14em] text-accent-text">Next up</span>
            <span className="font-medium text-ink-3">
              {lastDone(next, completed) ? `Last: ${shortDate(lastDone(next, completed)!)}` : "Not done yet"}
            </span>
          </div>
          <div>
            <h2 className="font-display text-[40px] font-medium leading-[1.02] tracking-[-0.02em]">{next.name}</h2>
            <p className="mt-2 text-[15px] text-ink-2">{muscleLine(next, exercises)}</p>
          </div>
          <div className="flex gap-7 border-t border-divider pt-4">
            {[
              [String(next.exercises.length), "exercises"],
              [String(setCount(next)), "sets"],
              [`~${estimateMinutes(next)}`, "minutes"],
            ].map(([n, l]) => (
              <div key={l}>
                <div className="font-display text-[26px] font-medium leading-none tabular">{n}</div>
                <div className="mt-1 text-xs text-ink-3">{l}</div>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={starting}
            onClick={() => start(next)}
            className={buttonClass({ variant: "primary", size: "lg", block: true })}
          >
            <PlayIcon />
            Start workout
          </button>
        </section>
      ) : null}

      <Section
        title="This week"
        action={
          <span className="text-sm text-ink-2">
            <strong className="text-ink">{thisWeek.length}</strong> workout{thisWeek.length === 1 ? "" : "s"} ·{" "}
            {totalWeight(thisWeek.reduce((t, s) => t + volume(s), 0))}
          </span>
        }
        className="animate-rise [animation-delay:.12s]"
      >
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const trained = thisWeek.some((s) => sameDay(new Date(s.startedAt), d));
            const isToday = sameDay(d, today);
            const label = d.toLocaleDateString("en-GB", { weekday: "short" });
            return (
              <div key={d.getTime()} className="flex flex-col items-center gap-2">
                <div
                  aria-label={`${label}${trained ? ", trained" : ""}`}
                  className={clsx(
                    "flex h-8 w-8 items-center justify-center rounded-full",
                    trained && "bg-accent text-accent-ink",
                    !trained && isToday && "border-[1.5px] border-ink",
                    !trained && !isToday && "border border-divider",
                  )}
                >
                  {trained ? <CheckIcon size={16} /> : null}
                </div>
                <span className={clsx("text-xs", isToday ? "font-semibold text-ink" : "text-ink-3")}>{label}</span>
              </div>
            );
          })}
        </div>
      </Section>

      {program.length ? (
        <Section
          title={BEGINNER_3DAY.name}
          action={
            <button type="button" onClick={() => setInfoOpen(true)} className="h-11 text-[15px] font-semibold text-accent-text">
              How it works
            </button>
          }
          className="animate-rise [animation-delay:.16s]"
        >
          {status ? <p className="-mt-1 mb-2 text-sm text-ink-2">{statusLine(status)}</p> : null}
          <GroupedList>
            {program.map((w) => (
              <WorkoutRow key={w.id} w={w} completed={completed} onOpen={() => setPreview(w)} />
            ))}
          </GroupedList>
        </Section>
      ) : null}

      {workouts ? (
        <Section
          title={program.length ? "Other workouts" : "Your workouts"}
          action={
            <button
              type="button"
              onClick={async () => navigate(`/workouts/${await createWorkout()}`)}
              className="flex h-11 items-center gap-1 text-[15px] font-semibold text-accent-text"
            >
              <PlusIcon size={16} />
              New
            </button>
          }
          className="animate-rise [animation-delay:.19s]"
        >
          {workouts.length === 0 ? (
            <p className="border-y border-divider px-4 py-6 text-center text-[15px] text-ink-2">
              No workouts yet. Tap New to make your first plan.
            </p>
          ) : null}
          {others.length ? (
            <GroupedList>
              {others.map((w) => (
                <WorkoutRow key={w.id} w={w} completed={completed} onOpen={() => setPreview(w)} />
              ))}
            </GroupedList>
          ) : null}
        </Section>
      ) : null}

      {workouts ? (
        <GroupedList className="animate-rise [animation-delay:.22s]">
          <ListRow title="Plan with AI" subtitle="Ask any AI chat to change your workouts" to="/planner" chevron />
        </GroupedList>
      ) : null}

      {workouts && !program.length ? (
        <Section title="Programs" className="animate-rise [animation-delay:.24s]">
          <div className="flex flex-col gap-3 border-y border-divider py-4">
            <div>
              <h3 className="font-display text-xl font-semibold">{BEGINNER_3DAY.name}</h3>
              <p className="mt-1 text-sm text-ink-2">{BEGINNER_3DAY.summary}</p>
            </div>
            <div className="flex gap-2">
              <Button
                block
                disabled={adding}
                onClick={async () => {
                  setAdding(true);
                  try {
                    await addProgram(BEGINNER_3DAY);
                  } finally {
                    setAdding(false);
                  }
                }}
              >
                Add to my workouts
              </Button>
              <Button variant="secondary" onClick={() => setInfoOpen(true)}>
                How it works
              </Button>
            </div>
          </div>
        </Section>
      ) : null}

      <Sheet open={infoOpen} onClose={() => setInfoOpen(false)} title="How the program works">
        {infoOpen ? <ProgramInfo onDone={() => setInfoOpen(false)} /> : null}
      </Sheet>

      <Sheet
        open={!!preview}
        onClose={() => {
          setPreview(null);
          setConfirmDelete(false);
        }}
        title={confirmDelete ? "Delete workout" : (preview?.name ?? "Workout")}
      >
        {preview && confirmDelete ? (
          <div className="flex flex-col gap-3 text-center">
            <h2 className="text-[17px] font-bold">Delete “{preview.name}”?</h2>
            <p className="text-sm text-ink-2">The plan is removed. Workouts you already did from it stay in your history.</p>
            <Button
              size="lg"
              block
              className="!bg-danger !text-danger-ink"
              onClick={async () => {
                await deleteWorkout(preview.id);
                setConfirmDelete(false);
                setPreview(null);
              }}
            >
              Delete workout
            </Button>
            <Button size="lg" block variant="secondary" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
          </div>
        ) : preview && exercises ? (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-[28px] font-semibold tracking-[-0.02em]">{preview.name}</h2>
              <p className="mt-1 text-sm text-ink-2">
                {plural(preview.exercises.length, "exercise")} · {plural(setCount(preview), "set")} · ~{estimateMinutes(preview)} min
              </p>
            </div>
            <ol className="flex max-h-[45vh] flex-col overflow-y-auto rounded-panel bg-surface-2 [&>*+*]:border-t [&>*+*]:border-divider">
              {preview.exercises.map((x, i) => (
                <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="font-semibold">{exercises.get(x.exerciseId)?.name ?? x.exerciseId}</span>
                  <span className="text-right text-sm text-ink-2 tabular">{exerciseSummary(x, exercises?.get(x.exerciseId)?.timed)}</span>
                </li>
              ))}
            </ol>
            {active ? (
              <p className="text-center text-sm text-ink-2">Finish the workout in progress first.</p>
            ) : preview.exercises.length ? (
              <Button size="lg" block icon={<PlayIcon />} disabled={starting} onClick={() => start(preview)}>
                Start {preview.name}
              </Button>
            ) : null}
            <Button size="lg" block variant="secondary" onClick={() => navigate(`/workouts/${preview.id}`)}>
              Edit workout
            </Button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="h-11 self-center px-3 text-sm font-semibold text-danger"
            >
              Delete workout
            </button>
          </div>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function statusLine(st: ProgramStatus): string {
  const what = {
    find: `finding your weights, ${plural(st.toFind, "exercise")} to go`,
    settle: "settling the effort at your new weights",
    lighter: "time for a lighter week: about half the sets, 4+ reps left",
    progress: "add reps, then weight",
  }[st.phase];
  return st.week ? `Week ${st.week} · ${what}` : what.charAt(0).toUpperCase() + what.slice(1);
}

function WorkoutRow({ w, completed, onOpen }: { w: Workout; completed: Session[] | undefined; onOpen: () => void }) {
  const last = completed ? lastDone(w, completed) : undefined;
  return (
    <ListRow
      title={w.name}
      subtitle={`${plural(w.exercises.length, "exercise")} · ${last ? `last ${shortDate(last)}` : "not done yet"}`}
      chevron
      onClick={onOpen}
    />
  );
}

function ResumeCard({ session }: { session: Session }) {
  const now = useNow(1000);
  const total = session.exercises.reduce((n, x) => n + x.sets.length, 0);
  return (
    <section
      aria-label="Workout in progress"
      className="flex animate-rise flex-col gap-4"
    >
      <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">In progress</span>
      <div>
        <h2 className="font-display text-[40px] font-medium leading-[1.02] tracking-[-0.02em]">{session.name}</h2>
        <p className="mt-2 text-[15px] tabular text-ink-2">
          {clock((now - session.startedAt) / 1000)} · {doneSetCount(session)} of {total} sets
        </p>
      </div>
      <Link to="/session" className={buttonClass({ variant: "primary", size: "lg", block: true })}>
        <PlayIcon />
        Resume workout
      </Link>
    </section>
  );
}
