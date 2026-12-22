import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Screen, Section } from "../ui/layout";
import { Segmented } from "../ui/controls";
import { ChevronLeftIcon } from "../ui/icons";
import {
  ACCENTS,
  getAccent,
  getTheme,
  saveAccent,
  saveTheme,
  type AccentId,
  type ThemePref,
} from "../lib/appearance";
import { getUnit, saveUnit } from "../lib/units";
import type { WeightUnit } from "../domain/format";
import { getWeekStart, saveWeekStart, type WeekStart } from "../lib/weekStart";
import { BackupSection } from "./BackupSection";
import { BodySection } from "./BodySection";
import { WorkoutPrefsSection } from "./WorkoutPrefsSection";

export function SettingsPage() {
  const [theme, setTheme] = useState<ThemePref>(getTheme);
  const [accent, setAccent] = useState<AccentId>(getAccent);
  const [weekStart, setWeekStart] = useState<WeekStart>(getWeekStart);
  // Kept here so the whole page redraws in the new unit.
  const [unit, setUnit] = useState<WeightUnit>(getUnit);

  return (
    <Screen withTabBar={false}>
      <header className="flex flex-col gap-1.5 pt-2">
        <Link to="/train" className="-ml-1 flex h-11 items-center gap-1 self-start text-base font-semibold text-accent-text">
          <ChevronLeftIcon size={20} />
          Train
        </Link>
        <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.02em]">Settings</h1>
      </header>

      <WorkoutPrefsSection
        unit={unit}
        onUnit={(u) => {
          saveUnit(u);
          setUnit(u);
        }}
      />

      <BodySection />

      <BackupSection />

      <Section title="Calendar">
        <div className="flex items-center justify-between gap-3 border-y border-divider py-4">
          <span className="text-base font-medium">Week starts on</span>
          <Segmented
            label="Week starts on"
            value={String(weekStart) as "0" | "1"}
            onChange={(v) => {
              const day = Number(v) as WeekStart;
              setWeekStart(day);
              saveWeekStart(day);
            }}
            options={[
              { value: "0", label: "Sunday" },
              { value: "1", label: "Monday" },
            ]}
          />
        </div>
      </Section>

      <Section title="Look">
        <div className="flex flex-col gap-4 border-y border-divider py-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-base font-medium">Theme</span>
            <Segmented
              label="Theme"
              value={theme}
              onChange={(v) => {
                setTheme(v);
                saveTheme(v);
              }}
              options={[
                { value: "system", label: "System" },
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
              ]}
            />
          </div>
          <div>
            <div id="accent-label" className="text-base font-medium">
              Accent colour
            </div>
            <div role="radiogroup" aria-labelledby="accent-label" className="mt-3 flex gap-3">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={accent === a.id}
                  aria-label={a.name}
                  onClick={() => {
                    setAccent(a.id);
                    saveAccent(a.id);
                  }}
                  className={clsx(
                    "h-11 w-11 rounded-full border-[3px] outline outline-2 transition",
                    accent === a.id ? "border-bg outline-ink" : "border-transparent outline-transparent",
                  )}
                  style={{ background: `linear-gradient(135deg, ${a.light} 50%, ${a.dark} 50%)` }}
                />
              ))}
            </div>
          </div>
        </div>
      </Section>
    </Screen>
  );
}
