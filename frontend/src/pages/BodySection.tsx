import { useState } from "react";
import { Section } from "../ui/layout";
import { GroupedList, ListRow } from "../ui/list";
import { NumberPadSheet } from "../ui/NumberPad";
import { useProfile } from "../data/hooks";
import { saveProfile } from "../data/measure";
import { fromUnit, num, toUnit, weightUnit } from "../domain/format";

type Field = "heightCm" | "goalKg";

type FieldSpec = { title: string; unit: string; min: number; max: number; decimals: number; step: number };

/** Limits and steps in the unit shown. */
function fields(): Record<Field, FieldSpec> {
  return {
    heightCm: { title: "Height", unit: "cm", min: 100, max: 250, decimals: 0, step: 1 },
    goalKg: { title: "Goal weight", unit: weightUnit(), min: Math.round(toUnit(30)), max: Math.round(toUnit(300)), decimals: 1, step: 0.5 },
  };
}

/** Height and goal weight, used by the Measure tab. */
export function BodySection() {
  const profile = useProfile();
  const [editing, setEditing] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);

  const FIELDS = fields();
  const shown = (f: Field) => {
    const v = profile?.[f];
    if (v == null) return undefined;
    return num(f === "goalKg" ? Math.round(toUnit(v) * 10) / 10 : v);
  };
  const value = (f: Field) => (shown(f) === undefined ? "Not set" : `${shown(f)} ${FIELDS[f].unit}`);

  return (
    <Section title="Body">
      <GroupedList>
        <ListRow title="Height" subtitle="For BMI and waist-to-height" trailing={<Value text={value("heightCm")} />} onClick={() => setEditing("heightCm")} chevron />
        <ListRow title="Goal weight" subtitle="For the goal bar on Measure" trailing={<Value text={value("goalKg")} />} onClick={() => setEditing("goalKg")} chevron />
      </GroupedList>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-record-text">
          {error}
        </p>
      ) : null}
      {editing ? (
        <NumberPadSheet
          open
          title={FIELDS[editing].title}
          unit={FIELDS[editing].unit}
          initial={shown(editing) ?? ""}
          options={{ decimals: FIELDS[editing].decimals, maxInt: 3, step: FIELDS[editing].step }}
          onClose={() => setEditing(null)}
          onDone={(raw) => {
            const f = editing;
            setEditing(null);
            const n = Number.parseFloat(raw);
            const { min, max, unit, title } = FIELDS[f];
            if (!Number.isFinite(n) || n < min || n > max) {
              setError(`${title} should be between ${min} and ${max} ${unit}.`);
              return;
            }
            setError(null);
            // Unchanged: keep the exact goal, not its rounded pounds.
            if (n === Number(shown(f))) return;
            void saveProfile({ [f]: f === "goalKg" ? fromUnit(n) : n });
          }}
        />
      ) : null}
    </Section>
  );
}

function Value({ text }: { text: string }) {
  return <span className="text-[15px] font-semibold text-ink-2 tabular">{text}</span>;
}
