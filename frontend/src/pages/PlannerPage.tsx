import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useCompletedSessions, useExerciseMap, useNotesMap, useWorkouts } from "../data/hooks";
import { applyPlan } from "../data/workouts";
import type { Exercise } from "../data/types";
import { settingsFor } from "../domain/machineWeights";
import { buildPrompt, parsePlan, planChanges, type Plan, type PlanLine, type WorkoutChange } from "../domain/planner";
import { useHoldReload } from "../lib/reloadGuard";
import { saveTextFile } from "../lib/saveFile";
import { getDefaultRest } from "../lib/workoutPrefs";
import { Button } from "../ui/Button";
import { Switch } from "../ui/controls";
import { ChevronLeftIcon } from "../ui/icons";
import { Screen, Section } from "../ui/layout";

const FIELD =
  "w-full resize-none rounded-[14px] bg-surface px-3.5 py-3 text-base text-ink outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent";

/** Plan with any AI chat: copy a prompt out, paste the answer in, review, accept. */
export function PlannerPage() {
  const navigate = useNavigate();
  const workouts = useWorkouts();
  const completed = useCompletedSessions();
  const exercises = useExerciseMap();
  const notes = useNotesMap();
  const fileRef = useRef<HTMLInputElement>(null);
  const [goal, setGoal] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [reviewedAt, setReviewedAt] = useState(0);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  useHoldReload(!!goal || !!answer);

  const changes = useMemo(
    () =>
      plan && workouts && completed && exercises && notes
        ? planChanges(plan, {
            workouts,
            completed,
            exercises,
            settingsFor: (id) => settingsFor(exercises.get(id), notes.get(id)),
            defaultRest: getDefaultRest(),
            now: reviewedAt,
          })
        : null,
    [plan, reviewedAt, workouts, completed, exercises, notes],
  );

  if (!workouts || !completed || !exercises || !notes) return <div className="min-h-dvh bg-bg" aria-busy="true" />;

  const prompt = () => buildPrompt({ goal, workouts, completed, exercises });

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt());
      setMessage("Copied. Paste it into your AI chat.");
    } catch {
      setMessage("Couldn't copy. Use “Save as file” instead.");
    }
  }

  async function saveFile() {
    try {
      const r = await saveTextFile("gym-plan-prompt.md", prompt(), "text/markdown");
      if (r === "unsure") setMessage("Sharing didn't work, so the file was sent to your downloads. Check that it's there.");
      else if (r !== "cancelled") setMessage(r === "shared" ? "Saved." : "File downloaded.");
    } catch {
      setMessage("Couldn't save the file. Please try again.");
    }
  }

  function review(text: string) {
    const r = parsePlan(text, exercises!);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    setSkipped(new Set());
    setReviewedAt(Date.now());
    setPlan(r.plan);
    window.scrollTo(0, 0);
  }

  async function accept(list: WorkoutChange[]) {
    setSaving(true);
    try {
      await applyPlan(list);
      navigate("/train");
    } catch {
      setError("Saving failed. Nothing was changed.");
    } finally {
      setSaving(false);
    }
  }

  if (plan && changes) {
    const accepted = changes.filter((c, i) => c.kind !== "same" && !skipped.has(i));
    return (
      <Screen withTabBar={false}>
        <Header back="Back" onBack={() => setPlan(null)} title="Review the plan" />
        {plan.notes ? <p className="-mt-2 text-[15px] leading-relaxed text-ink-2">{plan.notes}</p> : null}
        {changes.map((c, i) => (
          <ChangeBlock
            key={i}
            change={c}
            exercises={exercises}
            on={!skipped.has(i)}
            onToggle={(on) =>
              setSkipped((s) => {
                const next = new Set(s);
                if (on) next.delete(i);
                else next.add(i);
                return next;
              })
            }
          />
        ))}
        <p className="text-sm text-ink-3">Workouts that aren't listed here stay as they are. Your history isn't touched.</p>
        {error ? <ErrorText text={error} /> : null}
        <div className="sticky bottom-0 -mx-5 -mb-[calc(40px+env(safe-area-inset-bottom))] grid grid-cols-2 gap-2 border-t border-divider bg-bg px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <Button size="lg" variant="secondary" onClick={() => setPlan(null)}>
            Cancel
          </Button>
          <Button size="lg" disabled={saving || !accepted.length} onClick={() => void accept(accepted)}>
            {accepted.length ? "Save plan" : "Nothing to save"}
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen withTabBar={false}>
      <Header back="Train" title="Plan with AI" />
      <p className="-mt-2 text-[15px] leading-relaxed text-ink-2">
        Use any AI chat you like. The app writes the question, you bring back the answer, and you see every change before
        it's saved.
      </p>

      <Section title="1. Ask">
        <label htmlFor="goal" className="text-sm text-ink-2">
          What do you want to change?
        </label>
        <textarea
          id="goal"
          rows={3}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Two days a week instead of three, 45 minutes each, more legs…"
          className={FIELD}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => void copy()}>Copy prompt</Button>
          <Button variant="secondary" onClick={() => void saveFile()}>
            Save as file
          </Button>
        </div>
        {message ? (
          <p role="status" className="text-center text-[13px] font-semibold text-accent-text">
            {message}
          </p>
        ) : null}
        <p className="text-[13px] leading-snug text-ink-3">
          It holds your plans, the sets of your last 12 workouts and the exercise list. Your body weight, measurements and
          notes are left out.
        </p>
      </Section>

      <Section title="2. Bring back the answer">
        <label htmlFor="answer" className="text-sm text-ink-2">
          Paste the AI's whole answer.
        </label>
        <textarea
          id="answer"
          rows={6}
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setError(null);
          }}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={clsx(FIELD, "text-[16px]")}
        />
        {error ? <ErrorText text={error} /> : null}
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={!answer.trim()} onClick={() => review(answer)}>
            Review changes
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            Open a file
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.md,.txt,application/json,text/plain,text/markdown"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={async (e) => {
            const input = e.target;
            const file = input.files?.[0];
            if (!file) return;
            try {
              const text = await file.text();
              setAnswer(text);
              review(text);
            } catch {
              setError("The file couldn't be read. If it's in iCloud or Google Drive, download it to the phone first.");
            } finally {
              input.value = "";
            }
          }}
        />
      </Section>
    </Screen>
  );
}

function Header({ back, title, onBack }: { back: string; title: string; onBack?: () => void }) {
  const cls = "-ml-1 flex h-11 items-center gap-1 self-start text-base font-semibold text-accent-text";
  const body = (
    <>
      <ChevronLeftIcon size={20} />
      {back}
    </>
  );
  return (
    <header className="flex flex-col gap-1.5 pt-2">
      {onBack ? (
        <button type="button" onClick={onBack} className={cls}>
          {body}
        </button>
      ) : (
        <Link to="/train" className={cls}>
          {body}
        </Link>
      )}
      <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.02em]">{title}</h1>
    </header>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <p role="alert" className="text-sm font-semibold text-danger">
      {text}
    </p>
  );
}

const KIND_LABEL = { new: "New workout", changed: "Changed", same: "No changes" } as const;

function ChangeBlock({
  change: c,
  exercises,
  on,
  onToggle,
}: {
  change: WorkoutChange;
  exercises: Map<string, Exercise>;
  on: boolean;
  onToggle: (on: boolean) => void;
}) {
  return (
    <section aria-label={c.name} className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[21px] font-medium">{c.name}</h2>
          <p className="text-[13px] text-ink-3">
            {KIND_LABEL[c.kind]}
            {c.oldName ? ` · was “${c.oldName}”` : ""}
            {c.reordered ? " · new order" : ""}
          </p>
        </div>
        {c.kind !== "same" ? <Switch label={`Save ${c.name}`} checked={on} onChange={onToggle} /> : null}
      </div>
      <ul className={clsx("border-y border-divider [&>*+*]:border-t [&>*+*]:border-divider", !on && "opacity-40")}>
        {c.lines.map((l, i) => (
          <Line key={i} line={l} name={exercises.get(l.exerciseId)?.name ?? l.exerciseId} plain={c.kind === "new"} />
        ))}
      </ul>
    </section>
  );
}

const MARK: Record<PlanLine["kind"], { text: string; cls: string } | null> = {
  added: { text: "Added", cls: "text-accent-text" },
  changed: { text: "Changed", cls: "text-record-text" },
  removed: { text: "Removed", cls: "text-danger" },
  same: null,
};

/** One exercise: what it was (struck through) and what it becomes. `plain` drops the marks in a new workout. */
function Line({ line: l, name, plain }: { line: PlanLine; name: string; plain: boolean }) {
  const mark = plain ? null : MARK[l.kind];
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className={clsx("min-w-0 truncate text-[15px] font-medium", l.kind === "same" && "text-ink-3")}>{name}</span>
        {mark ? <span className={clsx("shrink-0 text-[13px] font-semibold", mark.cls)}>{mark.text}</span> : null}
      </div>
      {l.before ? <div className="mt-0.5 text-[13px] text-ink-3 line-through tabular">{l.before}</div> : null}
      {l.after ? <div className={clsx("mt-0.5 text-[13px] tabular", l.kind === "same" ? "text-ink-3" : "text-ink-2")}>{l.after}</div> : null}
    </li>
  );
}
