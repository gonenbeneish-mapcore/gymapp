import { useState } from "react";
import type { Exercise, ExerciseNote } from "../data/types";
import { saveHasSwitch, saveMachineWeights, savePlateKg } from "../data/sessions";
import { MUSCLE_LABEL } from "../domain/labels";
import { fromUnit, padStep, switchWeight, toUnit, typedWeight, weight, weightUnit, weightValue } from "../domain/format";
import { addOnFor, evenStack, parseWeights, poundStack, stackFor, stackLabel, SWITCH_KG, typedStack } from "../domain/machineWeights";
import { NumberPadSheet } from "../ui/NumberPad";
import { Sheet } from "../ui/Sheet";
import { Button } from "../ui/Button";
import { Switch } from "../ui/controls";
import { PlayIcon } from "../ui/icons";

/** Everything about doing an exercise, for the sheet that opens during a workout. */
export function ExerciseGuide({ exercise: e, note, onSettingsSaved }: { exercise: Exercise; note?: ExerciseNote; onSettingsSaved?: (patch: Partial<ExerciseNote>) => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3.5">
        {e.image && !broken ? (
          // Product photos have a white background, so they sit on a light panel in both themes.
          <div className="flex h-[112px] w-[112px] shrink-0 items-center justify-center rounded-[18px] bg-[#f4f5f6] p-1.5">
            <img src={e.image} alt={`${e.name} machine`} onError={() => setBroken(true)} className="h-full w-full object-contain" />
          </div>
        ) : null}
        <div className="min-w-0">
          <h2 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.01em]">{e.name}</h2>
          <p className="mt-1 text-[13px] font-semibold text-ink-3">
            {e.primary.map((m) => MUSCLE_LABEL[m]).join(", ")}
            {e.secondary.length ? ` · also ${e.secondary.map((m) => MUSCLE_LABEL[m]).join(", ").toLowerCase()}` : ""}
          </p>
          <p className="mt-2 text-[14px] leading-snug text-ink-2">{e.description}</p>
        </div>
      </div>

      {e.videoUrl ? (
        <a
          href={e.videoUrl}
          target="_blank"
          rel="noreferrer"
          className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2 font-semibold text-accent-text"
        >
          <PlayIcon size={16} />
          Watch how it's done
        </a>
      ) : null}

      <HowTo steps={e.steps} />
      <Mistakes items={e.mistakes} />
      {e.equipment === "machine" || e.equipment === "cable" ? (
        <MachineInfo exercise={e} note={note} onSettingsSaved={onSettingsSaved} tone="sheet" />
      ) : null}
    </div>
  );
}

export function HowTo({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return (
    <section aria-labelledby="howto" className="flex flex-col gap-3">
      <h2 id="howto" className="text-[15px] font-bold">
        How to do it
      </h2>
      <ol className="flex flex-col gap-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-snug text-ink-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-[13px] font-bold text-accent-text">
              {i + 1}
            </span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Mistakes({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="mistakes" className="flex flex-col gap-2 rounded-panel bg-record-soft p-4">
      <h2 id="mistakes" className="text-[15px] font-bold text-record-text">
        Common mistakes
      </h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-[18px] text-[14px] leading-snug text-ink-2">
        {items.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </section>
  );
}

/** The machine's settings, and the weights on its stack, which the user can correct. */
export function MachineInfo({
  exercise: e,
  note,
  onSettingsSaved,
  tone = "page",
}: {
  exercise: Exercise;
  note?: ExerciseNote;
  /** Told what changed about the machine, so a running workout can follow. */
  onSettingsSaved?: (patch: Partial<ExerciseNote>) => void;
  tone?: "page" | "sheet";
}) {
  const [editingPlate, setEditingPlate] = useState(false);
  const [editingStack, setEditingStack] = useState(false);
  const spec = e.machine ?? {};
  const stack = stackFor(e, note);
  const addOn = addOnFor(e, note);
  const saveSwitch = async (on: boolean) => {
    // The same as the app's own answer: nothing to remember.
    const hasSwitch = on === !!spec.addOnKg ? undefined : on;
    await saveHasSwitch(e.id, hasSwitch);
    onSettingsSaved?.({ hasSwitch });
  };
  const rows: [string, string][] = [];
  if (spec.plateLoaded)
    rows.push(["Loading", spec.oneHorn ? "Weight plates on one horn; log the plates you add" : "Weight plates on each arm; log the plates you add"]);
  if (spec.emptyKgPerSide)
    rows.push([
      "Empty machine",
      spec.oneHorn ? `About ${weight(spec.emptyKgPerSide)} before plates` : `About ${weight(spec.emptyKgPerSide)} per arm before plates`,
    ]);
  if (spec.adjust) rows.push(["Adjust", spec.adjust.length ? spec.adjust.join(" · ") : "Nothing to adjust, just sit and go"]);
  const plate = note?.plateKg ?? spec.plateKg;

  return (
    <section aria-labelledby="machine" className={tone === "sheet" ? "flex flex-col gap-2.5 rounded-panel bg-surface-2 p-4" : "flex flex-col gap-2.5 border-y border-divider py-4"}>
      <h2 id="machine" className="text-[15px] font-bold">
        The machine
      </h2>
      {spec.plateLoaded ? (
        <button type="button" onClick={() => setEditingPlate(true)} className="flex items-baseline gap-3 text-left text-[15px]">
          <span className="w-[104px] shrink-0 text-[13px] font-semibold text-ink-3">Smallest plate</span>
          {plate ? (
            <span className="text-ink">
              {weight(plate)} <span className="text-[13px] font-semibold text-accent-text">· change</span>
            </span>
          ) : (
            <span className="font-semibold text-accent-text">Add it ({padStep()} {weightUnit()} is assumed until then)</span>
          )}
        </button>
      ) : (
        <button type="button" onClick={() => setEditingStack(true)} className="flex items-baseline gap-3 text-left text-[15px]">
          <span className="w-[104px] shrink-0 text-[13px] font-semibold text-ink-3">Weights</span>
          {stack ? (
            <span className="text-ink">
              {stackLabel(stack)} <span className="text-[13px] font-semibold text-accent-text">· fix</span>
            </span>
          ) : (
            <span className="font-semibold text-accent-text">Add the numbers on the stack</span>
          )}
        </button>
      )}
      {spec.plateLoaded ? null : (
        <div className="flex items-center gap-3 text-[15px]">
          <span className="w-[104px] shrink-0 text-[13px] font-semibold text-ink-3">Extra weight</span>
          <span className="min-w-0 flex-1 text-ink">
            +{switchWeight(spec.addOnKg ?? SWITCH_KG)} switch on top
            <span className="block text-[13px] text-ink-3">{addOn ? "Used for small steps between two pins." : "Turn on if this machine has one."}</span>
          </span>
          <Switch label="This machine has an extra-weight switch" checked={!!addOn} onChange={(on) => void saveSwitch(on)} />
        </div>
      )}
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-3 text-[15px]">
          <span className="w-[104px] shrink-0 text-[13px] font-semibold text-ink-3">{label}</span>
          <span className="text-ink">{value}</span>
        </div>
      ))}
      <p className="text-xs text-ink-3">
        {spec.plateLoaded
          ? "The plate size sets how the app adds weight."
          : note?.weights
            ? "Your own list from the gym. Suggested weights always land on one of these."
            : "Suggested weights always land on one of these. If the stack at your gym says something else, fix it once here."}
      </p>

      {editingPlate ? (
        <NumberPadSheet
          open
          title="Smallest plate you use"
          unit={weightUnit()}
          initial={plate ? weightValue(plate) : ""}
          options={{ decimals: 2, maxInt: 2, step: 0.5 }}
          onClose={() => setEditingPlate(false)}
          onDone={(v) => {
            setEditingPlate(false);
            const n = typedWeight(Number.parseFloat(v), undefined, plate);
            void savePlateKg(e.id, Number.isFinite(n) && n > 0 && n <= 25 ? n : undefined);
          }}
        />
      ) : null}
      <MachineWeightsSheet
        open={editingStack}
        exercise={e}
        note={note}
        onClose={() => setEditingStack(false)}
        onSaved={(w) => {
          setEditingStack(false);
          onSettingsSaved?.({ weights: w });
        }}
      />
    </section>
  );
}

/** Type the weights printed next to each pin hole, or fill them in from the plate size. */
export function MachineWeightsSheet({
  open,
  exercise: e,
  note,
  onClose,
  onSaved,
}: {
  open: boolean;
  exercise: Exercise;
  note?: ExerciseNote;
  onClose: () => void;
  onSaved?: (weights: number[] | undefined) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Weights on this machine">
      {open ? <WeightsForm exercise={e} note={note} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function WeightsForm({ exercise: e, note, onSaved }: { exercise: Exercise; note?: ExerciseNote; onSaved?: (weights: number[] | undefined) => void }) {
  const current = stackFor(e, note);
  const addOn = addOnFor(e, note);
  const [text, setText] = useState(current ? current.map(weightValue).join(", ") : "");
  const parsed = parseWeights(text);
  const unit = weightUnit();
  const topKg = e.machine?.stackKg ?? (parsed.length ? fromUnit(parsed[parsed.length - 1]) : 100);
  // In kg, a pound stack is labelled in rounded kg (5, 9, 14 …); in lb it's the plates themselves.
  const poundPlates = unit === "kg" ? poundStack(topKg) : evenStack(Math.round(toUnit(topKg) / 10) * 10, 10);
  const kiloPlates = unit === "kg" ? evenStack(topKg, 5) : evenStack(topKg, 5).map(weightValue);
  const save = async (w: number[] | undefined) => {
    await saveMachineWeights(e.id, w);
    onSaved?.(w);
  };
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-[17px] font-bold">Weights on the {e.name.toLowerCase()}</h2>
        <p className="mt-1 text-sm text-ink-2">
          Type the {unit} printed next to each pin hole, lightest first. The app then only suggests weights this machine has, and fixes the sets of today's workout.
        </p>
      </div>
      <textarea
        aria-label={`Weights on the stack, in ${unit}`}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        rows={3}
        placeholder="5, 9, 14, 18, 23 …"
        className="w-full resize-none rounded-[14px] bg-surface-2 px-3.5 py-3 font-display text-[17px] font-semibold tabular text-ink outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-accent"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setText(poundPlates.join(", "))}
          className="h-9 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold text-ink"
        >
          10 lb plates ({poundPlates.slice(0, 3).join(", ")} …)
        </button>
        <button
          type="button"
          onClick={() => setText(kiloPlates.join(", "))}
          className="h-9 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold text-ink"
        >
          5 kg plates ({kiloPlates.slice(0, 3).join(", ")} …)
        </button>
      </div>
      <p className="text-[13px] text-ink-3">
        {parsed.length ? `${parsed.length} settings, ${parsed[0]} to ${parsed[parsed.length - 1]} ${unit}.` : "No weights yet."}
        {addOn ? ` The +${switchWeight(addOn)} switch is counted on top.` : ""}
      </p>
      <Button size="lg" block disabled={parsed.length < 2} onClick={() => void save(typedStack(parsed, e, note))}>
        Save
      </Button>
      {note?.weights ? (
        <Button size="lg" block variant="secondary" onClick={() => void save(undefined)}>
          Go back to the app's list
        </Button>
      ) : null}
    </div>
  );
}
