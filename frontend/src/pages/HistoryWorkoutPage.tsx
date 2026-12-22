import { useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import clsx from "clsx";
import { useCompletedSessions, useExerciseMap, useSession } from "../data/hooks";
import { discardSession } from "../data/sessions";
import type { Exercise, SessionExercise, SessionSet } from "../data/types";
import { duration } from "../domain/history";
import { doneSetCount, findRecords, volume, workingSets } from "../domain/session";
import { FEEL_LABELS, SET_TYPE_LABEL, SET_TYPE_MARK } from "../domain/labels";
import { minutes, setText, thousands, toUnit, weight, weightUnit } from "../domain/format";
import { Button } from "../ui/Button";
import { HistoryEditor } from "./HistoryEditor";
import { Sheet } from "../ui/Sheet";
import { ChevronLeftIcon, ChevronRightIcon, TrophyIcon } from "../ui/icons";

export function HistoryWorkoutPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const session = useSession(id);
  const completed = useCompletedSessions();
  const exercises = useExerciseMap();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);

  const records = useMemo(() => {
    if (!session || !completed) return [];
    return findRecords(
      session,
      completed.filter((s) => s.id !== session.id && s.startedAt < session.startedAt),
    );
  }, [session, completed]);

  if (session === null) return <Navigate to="/history" replace />;
  if (!session || !exercises) return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  if (!session.endedAt) return <Navigate to="/session" replace />;

  const back = () => (location.key === "default" ? navigate("/history") : navigate(-1));
  const date = new Date(session.startedAt);
  const ms = duration(session);
  const vol = volume(session);
  const sets = doneSetCount(session);
  const logged = session.exercises.filter((x) => x.sets.some((s) => s.done));
  const skipped = session.exercises.filter((x) => !x.sets.some((s) => s.done));
  const recordFor = new Map(records.map((r) => [r.exerciseId, r]));
  // An exercise can have two rows (swapped out and back in): the record goes on the one that set it.
  const recordRow = new Map(
    records.map((r) => [
      r.exerciseId,
      session.exercises.find(
        (x) => x.exerciseId === r.exerciseId && workingSets(x).some((s) => s.kg === r.kg && s.reps === r.reps),
      )?.key,
    ]),
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 pb-[calc(40px+env(safe-area-inset-bottom))] pt-safe">
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={back}
          className="-ml-2 flex h-11 items-center gap-1 px-2 text-[15px] font-semibold text-accent-text"
        >
          <ChevronLeftIcon size={18} />
          History
        </button>
        {editing ? null : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="-mr-2 h-11 px-2 text-[15px] font-semibold text-accent-text"
          >
            Edit
          </button>
        )}
      </div>

      <header className="-mt-3 animate-rise">
        <div className="text-[13px] font-medium text-ink-3">
          {date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} ·{" "}
          {date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
        </div>
        <h1 className="mt-1 font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.02em]">{session.name}</h1>
      </header>

      {editing ? (
        <HistoryEditor session={session} exercises={exercises} onClose={() => setEditing(false)} />
      ) : (
        <>
          <section aria-label="Totals" className="grid animate-rise grid-cols-4 gap-3 border-y border-divider py-4">
            <Stat value={ms ? minutes(ms).replace(" min", "") : "—"} label="minutes" />
            <Stat value={thousands(toUnit(vol))} label={`${weightUnit()} lifted`} />
            <Stat value={String(sets)} label={sets === 1 ? "set" : "sets"} />
            <Stat value={session.feel != null ? FEEL_LABELS[session.feel - 1] ?? "—" : "—"} label="felt" small />
          </section>

          {records.length ? (
            <p className="-mt-2 flex items-center gap-2 text-sm font-semibold text-record-text">
              <TrophyIcon size={16} />
              {records.length} new record{records.length === 1 ? "" : "s"} in this workout
            </p>
          ) : null}

          <div className="flex flex-col gap-7">
            {logged.map((x) => (
              <ExerciseBlock
                key={x.key}
                entry={x}
                info={exercises.get(x.exerciseId)}
                record={recordRow.get(x.exerciseId) === x.key ? recordFor.get(x.exerciseId)?.kind : undefined}
              />
            ))}
          </div>

          {skipped.length ? (
            <p className="text-sm text-ink-3">
              Skipped: {skipped.map((x) => exercises.get(x.exerciseId)?.name ?? x.exerciseId).join(", ")}
            </p>
          ) : null}

          {session.notes ? (
            <section aria-labelledby="notes" className="flex flex-col gap-1.5 border-t border-divider pt-4">
              <h2 id="notes" className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                Notes
              </h2>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink-2">{session.notes}</p>
            </section>
          ) : null}

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-2 h-11 self-center px-3 text-sm font-semibold text-danger"
          >
            Delete this workout
          </button>
        </>
      )}

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete workout">
        <div className="flex flex-col gap-3 text-center">
          <h2 className="text-[17px] font-semibold">Delete {session.name} from {date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}?</h2>
          <p className="text-sm text-ink-2">
            Its sets are removed from your history, records and charts. This can't be undone, unless you restore a backup.
          </p>
          <Button
            size="lg"
            block
            className="!bg-danger !text-danger-ink"
            onClick={async () => {
              await discardSession(session.id);
              navigate("/history", { replace: true });
            }}
          >
            Delete workout
          </Button>
          <Button size="lg" block variant="secondary" onClick={() => setConfirmDelete(false)}>
            Keep it
          </Button>
        </div>
      </Sheet>
    </main>
  );
}

function Stat({ value, label, small }: { value: string; label: string; small?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={clsx("truncate font-display font-medium leading-none tabular", small ? "text-[20px]" : "text-[24px]")}>
        {value}
      </div>
      <div className="mt-1.5 text-xs text-ink-3">{label}</div>
    </div>
  );
}

function ExerciseBlock({
  entry,
  info,
  record,
}: {
  entry: SessionExercise;
  info: Exercise | undefined;
  record?: "heaviest" | "reps";
}) {
  const done = entry.sets.filter((s) => s.done);
  // Work sets are numbered 1, 2, 3…; warm-up, drop and failure sets show their letter.
  const labels = done.reduce<string[]>((out, s) => {
    const count = out.filter((l) => /^\d+$/.test(l)).length;
    out.push(s.type === "normal" ? String(count + 1) : SET_TYPE_MARK[s.type]);
    return out;
  }, []);
  return (
    <section aria-label={info?.name ?? entry.exerciseId} className="flex flex-col gap-1.5 animate-rise">
      <Link to={`/exercises/${entry.exerciseId}`} className="flex items-center gap-2 text-ink">
        <h2 className="min-w-0 flex-1 truncate font-display text-[20px] font-medium">{info?.name ?? entry.exerciseId}</h2>
        <ChevronRightIcon size={16} className="shrink-0 text-ink-3" />
        <span className="sr-only">Open exercise and progress chart</span>
      </Link>
      {entry.calibrating || entry.foundKg != null ? (
        <p className="text-[13px] text-ink-3">
          Finding the weight{entry.foundKg != null ? ` · found ${weight(entry.foundKg)}` : ""}
        </p>
      ) : null}
      {record ? (
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-record-text">
          <TrophyIcon size={14} />
          {record === "heaviest" ? "Heaviest set yet" : `${info?.timed ? "Longest" : "Most reps"} yet${done.some((s) => s.kg) ? " at this weight" : ""}`}
        </p>
      ) : null}
      <ol className="mt-1 border-y border-divider [&>*+*]:border-t [&>*+*]:border-divider">
        {done.map((s, i) => (
          <SetRow key={i} set={s} label={labels[i]} timed={info?.timed} />
        ))}
      </ol>
    </section>
  );
}

function SetRow({ set, label, timed }: { set: SessionSet; label: string; timed?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2.5 text-[15px]">
      <span
        className={clsx("w-6 shrink-0 text-center font-display tabular", set.type === "normal" ? "text-ink-3" : "text-accent-text")}
        aria-label={set.type === "normal" ? `Set ${label}` : SET_TYPE_LABEL[set.type]}
      >
        {label}
      </span>
      <span className={clsx("flex-1 tabular", set.type === "warmup" && "text-ink-3")}>{setText(set, timed)}</span>
      {set.rir != null ? (
        <span className="text-[13px] text-ink-3">
          {set.rir === 0 ? "no reps left" : `${set.rir}${set.rir >= 4 ? "+" : ""} ${set.rir === 1 ? "rep" : "reps"} left`}
        </span>
      ) : null}
    </li>
  );
}
