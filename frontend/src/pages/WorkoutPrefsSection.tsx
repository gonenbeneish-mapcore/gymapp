import { useState } from "react";
import { Section } from "../ui/layout";
import { Segmented, Switch } from "../ui/controls";
import { ChevronRightIcon } from "../ui/icons";
import { Sheet } from "../ui/Sheet";
import { ChoiceGrid } from "../ui/ChoiceGrid";
import { REST_CHOICES, restLabel } from "../domain/workout";
import type { WeightUnit } from "../domain/format";
import { applyDefaultRest } from "../data/workouts";
import { playRestOver, releaseSound, unlockSound } from "../lib/beep";
import { getDefaultRest, getRestSound, saveDefaultRest, saveRestSound } from "../lib/workoutPrefs";

/** Units, the default rest and the rest sound. */
export function WorkoutPrefsSection({ unit, onUnit }: { unit: WeightUnit; onUnit: (u: WeightUnit) => void }) {
  const [rest, setRest] = useState(getDefaultRest);
  const [sound, setSound] = useState(getRestSound);
  const [restOpen, setRestOpen] = useState(false);

  return (
    <Section title="Workout">
      <div className="border-y border-divider [&>*+*]:border-t [&>*+*]:border-divider">
        <div className="flex items-center justify-between gap-3 py-4">
          <span className="text-base font-medium">Weights in</span>
          <Segmented
            label="Weights in"
            value={unit}
            onChange={onUnit}
            options={[
              { value: "kg", label: "Kilograms" },
              { value: "lb", label: "Pounds" },
            ]}
          />
        </div>
        <button type="button" onClick={() => setRestOpen(true)} className="flex w-full items-center gap-3 py-4 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium">Default rest</span>
            <span className="mt-0.5 block text-[13px] text-ink-3">Exercises with their own rest time keep it</span>
          </span>
          <span className="text-[15px] font-semibold text-ink-2 tabular">{restLabel(rest)}</span>
          <ChevronRightIcon size={16} className="shrink-0 text-ink-3" />
        </button>
        <div className="flex items-center justify-between gap-3 py-4">
          <span className="min-w-0">
            <span className="block text-base font-medium">Sound when rest is over</span>
            <span className="mt-0.5 block text-[13px] text-ink-3">
              Plays over your music while the app is on screen. Turn silent mode off to hear it.
            </span>
          </span>
          <Switch
            label="Sound when rest is over"
            checked={sound}
            onChange={(on) => {
              setSound(on);
              saveRestSound(on);
              if (on) {
                // Let the user hear it.
                void unlockSound().then(playRestOver);
              } else {
                releaseSound();
              }
            }}
          />
        </div>
      </div>

      <Sheet open={restOpen} onClose={() => setRestOpen(false)} title="Default rest">
        <div className="flex flex-col gap-3">
          <h2 className="text-center text-[17px] font-bold">Default rest</h2>
          <ChoiceGrid
            choices={REST_CHOICES}
            value={rest}
            label={restLabel}
            onPick={(sec) => {
              setRestOpen(false);
              setRest(sec);
              saveDefaultRest(sec);
              void applyDefaultRest(sec);
            }}
          />
        </div>
      </Sheet>
    </Section>
  );
}
