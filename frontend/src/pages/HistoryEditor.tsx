import { useState } from "react";
import clsx from "clsx";
import { useCompletedSessions, useNotesMap } from "../data/hooks";
import { updateSession } from "../data/sessions";
import { saveFoundWeight } from "../data/workouts";
import type { Exercise, Session } from "../data/types";
import { FEEL_LABELS, SET_TYPE_LABEL, SET_TYPE_MARK } from "../domain/labels";
import { num, padStep, typedWeight, weight, weightUnit, weightValue } from "../domain/format";
import { duration } from "../domain/history";
import { optionsFor } from "../domain/machineWeights";
import { useHoldReload } from "../lib/reloadGuard";
import { addDoneSet, addPastEntry, doneSetCount, fixSet, nextSetType, removeEntry, removeSet, settleCalibration, withMinutes } from "../domain/session";
import { Button } from "../ui/Button";
import { CheckIcon, PlusIcon } from "../ui/icons";
import { NumberPadSheet } from "../ui/NumberPad";
import { ExercisePicker } from "./ExercisePicker";

type PadTarget = { ex: number; set: number; field: "kg" | "reps" } | "minutes";

/** Fix a finished workout. Works on a copy: nothing changes until Save. */
export function HistoryEditor({
  session,
  exercises,
  onClose,
}: {
  session: Session;
  exercises: Map<string, Exercise>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(session);
  const [pad, setPad] = useState<PadTarget | null>(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const completed = useCompletedSessions();
  const notes = useNotesMap();

  useHoldReload(true);

  const minutes = Math.round((duration(draft) ?? 0) / 60_000);
  const padSet = pad && pad !== "minutes" ? draft.exercises[pad.ex]?.sets[pad.set] : undefined;
  const padInfo = pad && pad !== "minutes" ? exercises.get(draft.exercises[pad.ex].exerciseId) : undefined;
  const nothingDone = doneSetCount(draft) === 0;

  async function save() {
    setSaving(true);
    try {
      const { session: fixed, found } = settleCalibration(draft);
      const { exercises: list, endedAt, feel, notes: text } = fixed;
      await updateSession(session.id, (s) => ({ ...s, exercises: list, endedAt, feel, notes: text?.trim() || undefined }));
      for (const f of found) await saveFoundWeight(f.exerciseId, f.kg);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setPad("minutes")}
        className="flex h-14 items-center justify-between border-y border-divider text-left text-base font-medium"
      >
        How long it took
        <span className="font-display text-lg font-semibold tabular">{minutes} min</span>
      </button>

      <div className="flex flex-col gap-7">
        {draft.exercises.map((x, i) => {
          const info = exercises.get(x.exerciseId);
          const name = info?.name ?? x.exerciseId;
          return (
            <section key={x.key} aria-label={name} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate font-display text-[20px] font-medium">{name}</h2>
                {draft.exercises.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    onClick={() => setDraft((d) => removeEntry(d, i))}
                    className="h-11 shrink-0 pl-2 text-sm font-semibold text-danger"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
              <div className="grid grid-cols-[36px_1fr_1fr_44px_32px] gap-2 text-center text-[11px] font-bold uppercase tracking-[0.06em] text-ink-3">
                <span>Set</span>
                <span>{weightUnit()}</span>
                <span>{info?.timed ? "Secs" : "Reps"}</span>
                <span>Done</span>
                <span />
              </div>
              {x.sets.map((set, j) => {
                const label =
                  set.type === "normal"
                    ? String(x.sets.slice(0, j + 1).filter((s) => s.type === "normal").length)
                    : SET_TYPE_MARK[set.type];
                const cell = clsx(
                  "h-11 rounded-xl bg-surface font-display text-[17px] font-semibold tabular active:bg-surface-3",
                  !set.done && "text-ink-3",
                );
                return (
                  <div key={j} className="grid grid-cols-[36px_1fr_1fr_44px_32px] items-center gap-2 py-1">
                    <button
                      type="button"
                      aria-label={`Set ${label}, ${SET_TYPE_LABEL[set.type]}. Tap to change type`}
                      onClick={() => setDraft((d) => fixSet(d, i, j, { type: nextSetType(set.type) }))}
                      className={clsx("h-11 font-display text-base font-semibold", set.type === "normal" ? "text-ink-3" : "text-accent-text")}
                    >
                      {label}
                    </button>
                    <button type="button" aria-label={`Set ${label} weight ${weight(set.kg)}, edit`} onClick={() => setPad({ ex: i, set: j, field: "kg" })} className={cell}>
                      {weightValue(set.kg)}
                    </button>
                    <button type="button" aria-label={`Set ${label} ${set.reps} ${info?.timed ? "seconds" : "reps"}, edit`} onClick={() => setPad({ ex: i, set: j, field: "reps" })} className={cell}>
                      {set.reps}
                    </button>
                    <button
                      type="button"
                      aria-pressed={set.done}
                      aria-label={`Set ${label} done`}
                      onClick={() => setDraft((d) => fixSet(d, i, j, { done: !set.done }))}
                      className={clsx(
                        "flex h-11 w-11 items-center justify-center rounded-full",
                        set.done ? "bg-accent text-accent-ink" : "border-2 border-surface-3 text-ink-3",
                      )}
                    >
                      <CheckIcon size={18} />
                    </button>
                    {x.sets.length > 1 ? (
                      <button
                        type="button"
                        aria-label={`Remove set ${label}`}
                        onClick={() => setDraft((d) => removeSet(d, i, j))}
                        className="flex h-11 items-center justify-center text-lg text-ink-3"
                      >
                        ×
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setDraft((d) => addDoneSet(d, i))}
                className="h-11 text-sm font-semibold text-ink-2"
              >
                + Add set
              </button>
            </section>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setPicking(true)}
        className="flex h-[52px] items-center justify-center gap-2 rounded-2xl border border-dashed border-surface-3 text-[15px] font-bold text-accent-text"
      >
        <PlusIcon size={18} />
        Add exercise
      </button>

      <section aria-label="How it felt" className="flex flex-col gap-2.5">
        <h2 className="text-[13px] font-semibold text-ink-3">How it felt</h2>
        <div className="grid grid-cols-5 gap-2">
          {FEEL_LABELS.map((label, i) => {
            const on = draft.feel === i + 1;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => setDraft((d) => ({ ...d, feel: on ? undefined : i + 1 }))}
                className={clsx("h-12 rounded-full text-[13px]", on ? "bg-ink font-bold text-bg" : "bg-surface font-semibold text-ink-2")}
              >
                {label}
              </button>
            );
          })}
        </div>
        <label htmlFor="edit-notes" className="mt-1 text-[13px] font-semibold text-ink-3">
          Notes
        </label>
        <textarea
          id="edit-notes"
          rows={3}
          value={draft.notes ?? ""}
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
          className="resize-none rounded-[14px] bg-surface px-3.5 py-3 text-ink outline-none"
        />
      </section>

      <div className="sticky bottom-0 -mx-5 -mb-[calc(40px+env(safe-area-inset-bottom))] flex flex-col gap-2 border-t border-divider bg-bg px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        {nothingDone ? (
          <p className="text-center text-[13px] text-ink-2">Tick at least one set, or go back and delete the workout.</p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" disabled={saving || nothingDone} onClick={() => void save()}>
            Save changes
          </Button>
        </div>
      </div>

      {pad === "minutes" ? (
        <NumberPadSheet
          open
          title="How long it took"
          unit="min"
          initial={String(minutes)}
          options={{ decimals: 0, maxInt: 3, step: 5 }}
          onClose={() => setPad(null)}
          onDone={(v) => {
            setPad(null);
            const n = Number.parseFloat(v);
            // Keep the exact time when the number wasn't changed.
            if (n > 0 && n !== minutes) setDraft((d) => withMinutes(d, n));
          }}
        />
      ) : pad && padSet ? (
        <NumberPadSheet
          open
          title={pad.field === "kg" ? "Weight" : padInfo?.timed ? "Seconds" : "Reps"}
          unit={pad.field === "kg" ? weightUnit() : padInfo?.timed ? "s" : "reps"}
          initial={pad.field === "kg" ? weightValue(padSet.kg) : num(padSet.reps)}
          options={pad.field === "kg" ? { decimals: 2, maxInt: 3, step: padStep() } : { decimals: 0, maxInt: 3, step: 1 }}
          onClose={() => setPad(null)}
          onDone={(v) => {
            const { ex, set, field } = pad;
            setPad(null);
            const n = Number.parseFloat(v) || 0;
            const patch =
              field === "kg" ? { kg: typedWeight(n, optionsFor(padInfo, padInfo && notes?.get(padInfo.id)), padSet.kg) } : { reps: n };
            setDraft((d) => fixSet(d, ex, set, patch));
          }}
        />
      ) : null}

      {picking ? (
        <ExercisePicker
          inWorkout={new Set(draft.exercises.map((x) => x.exerciseId))}
          onClose={() => setPicking(false)}
          onPick={(e) => {
            setPicking(false);
            const before = (completed ?? []).filter((s) => s.startedAt < session.startedAt);
            setDraft((d) => addPastEntry(d, e, before, crypto.randomUUID()));
          }}
        />
      ) : null}
    </>
  );
}
