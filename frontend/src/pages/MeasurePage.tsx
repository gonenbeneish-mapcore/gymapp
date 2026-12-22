import clsx from "clsx";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Screen, ScreenHeader, Section } from "../ui/layout";
import { GroupedList, ListRow } from "../ui/list";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/controls";
import { MeasureIcon, PlusIcon } from "../ui/icons";
import { NumberPadSheet } from "../ui/NumberPad";
import { Sheet } from "../ui/Sheet";
import { DateField } from "../ui/DateField";
import { fromUnit, toUnit, weightUnit } from "../domain/format";
import { fromDateInput, toDateInput } from "../domain/dates";
import { useMeasurements, useProfile } from "../data/hooks";
import { useDay } from "../lib/useDay";
import { addMeasurement, deleteMeasurement, updateMeasurement } from "../data/measure";
import type { MeasureKind, Measurement, Profile } from "../data/types";
import {
  DAY,
  averageSince,
  fittingRange,
  bmi,
  bmiCategory,
  changeOver,
  goalEta,
  goalProgress,
  lowestSince,
  readingChangeOver,
  signed,
  trendSeries,
  waistToHeight,
  weeklyRate,
  type TrendPoint,
} from "../domain/measure";

type Range = "1M" | "3M" | "6M" | "1Y";
const RANGE_DAYS: Record<Range, number> = { "1M": 30, "3M": 90, "6M": 180, "1Y": 365 };

/** Values outside these are refused as typos. */
const LIMITS: Record<MeasureKind, { min: number; max: number }> = {
  weight: { min: 20, max: 350 },
  waist: { min: 40, max: 200 },
};
const unitOf = (kind: MeasureKind) => (kind === "weight" ? weightUnit() : "cm");

const r1 = (n: number) => n.toFixed(1);
/** Body weight in the unit in use, one decimal. */
const bw = (kg: number) => r1(toUnit(kg));

/** What the number pad is logging: a kind, the chosen day ("2026-11-12") and, when editing, the entry. */
type PadTarget = { kind: MeasureKind; date: string; edit?: Measurement };

/** When to timestamp an entry for `date`: now for today, its own time if the day didn't change, else 08:00. */
function timeFor(target: PadTarget): number {
  if (target.edit && toDateInput(target.edit.at) === target.date) return target.edit.at;
  if (target.date === toDateInput(Date.now())) return Date.now();
  const d = fromDateInput(target.date);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

export function MeasurePage() {
  const weights = useMeasurements("weight");
  const waists = useMeasurements("waist");
  const profile = useProfile();
  const [pad, setPad] = useState<PadTarget | null>(null);
  const [editing, setEditing] = useState<Measurement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // null until the user taps a range; until then the range fits the data.
  const [pickedRange, setPickedRange] = useState<Range | null>(null);
  // Changes only with the day, so the numbers don't shift while the page is open.
  const now = useDay();

  const series = useMemo(() => (weights ? trendSeries(weights) : undefined), [weights]);
  const range: Range =
    pickedRange ??
    (series?.length
      ? ((Object.keys(RANGE_DAYS) as Range[]).find(
          (r) => RANGE_DAYS[r] === fittingRange(series[0].at, now, Object.values(RANGE_DAYS)),
        ) ?? "1Y")
      : "3M");
  const lastWeight = weights?.[weights.length - 1];
  const lastWaist = waists?.[waists.length - 1];

  async function save(target: PadTarget, raw: string) {
    const typed = Number.parseFloat(raw);
    // Unchanged: keep the exact weight, not its rounded pounds.
    const same = target.edit && Number(bw(target.edit.value)) === typed ? target.edit.value : undefined;
    const value = target.kind === "weight" ? (same ?? fromUnit(typed)) : typed;
    const { min, max } = LIMITS[target.kind];
    if (!Number.isFinite(value) || value < min || value > max) {
      setError(`${raw || "0"} ${unitOf(target.kind)} doesn't look right, so it wasn't saved.`);
      return;
    }
    setError(null);
    const at = timeFor(target);
    if (target.edit) await updateMeasurement(target.edit.id, value, at);
    else await addMeasurement(target.kind, value, at);
  }

  // The latest day you can pick; refreshed whenever a sheet opens.
  const [today, setToday] = useState(() => toDateInput(now));
  const openPad = (kind: MeasureKind) => {
    const d = toDateInput(Date.now());
    setToday(d);
    setPad({ kind, date: d });
  };
  const openWeighIn = () => openPad("weight");

  return (
    <Screen className="gap-4">
      <ScreenHeader
        title="Measure"
        action={
          <Button size="sm" icon={<PlusIcon size={16} />} onClick={openWeighIn}>
            Weigh-in
          </Button>
        }
      />

      {error ? (
        <p role="alert" className="rounded-2xl bg-record-soft px-4 py-3 text-sm font-semibold text-record-text">
          {error}
        </p>
      ) : null}

      {!series || !profile ? (
        <div className="h-[260px] rounded-panel bg-surface" aria-busy="true" />
      ) : series.length === 0 ? (
        <FirstWeighIn onWeighIn={openWeighIn} />
      ) : (
        <>
          <TrendCard series={series} profile={profile} now={now} />
          <Segmented
            label="Chart range"
            value={range}
            onChange={setPickedRange}
            className="w-full"
            options={(Object.keys(RANGE_DAYS) as Range[]).map((r) => ({ value: r, label: r }))}
          />
          <WeightChart series={series} days={RANGE_DAYS[range]} now={now} goalKg={profile.goalKg} />
          <BmiCard weightKg={series[series.length - 1].trend} heightCm={profile.heightCm} />
          <Tiles
            series={series}
            waists={waists ?? []}
            heightCm={profile.heightCm}
            now={now}
            onWaist={(last) => (last ? setEditing(last) : openPad("waist"))}
          />
          <RecentWeighIns series={series} entries={weights ?? []} now={now} onPick={setEditing} />
        </>
      )}

      {pad ? (
        <NumberPadSheet
          open
          title={pad.kind === "weight" ? (pad.edit ? "Edit weigh-in" : "Weigh-in") : pad.edit ? "Edit waist" : "Waist"}
          unit={unitOf(pad.kind)}
          initial={(pad.kind === "weight" ? bw(pad.edit?.value ?? lastWeight?.value ?? 0) : r1(pad.edit?.value ?? lastWaist?.value ?? 0)).replace(/\.0$/, "")}
          options={{ decimals: 1, maxInt: 3, step: pad.kind === "weight" ? 0.1 : 0.5 }}
          header={
            <DateField
              label={pad.kind === "weight" ? "Weigh-in date" : "Measurement date"}
              value={pad.date}
              max={today}
              onChange={(date) => setPad((p) => (p ? { ...p, date } : p))}
              marked={new Set((pad.kind === "weight" ? weights : waists)?.map((m) => toDateInput(m.at)))}
            />
          }
          onClose={() => setPad(null)}
          onDone={(v) => {
            const target = pad;
            setPad(null);
            void save(target, v);
          }}
        />
      ) : null}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.kind === "waist" ? "Waist" : "Weigh-in"}>
        {editing ? (
          <div className="flex flex-col gap-3">
            <div className="text-center">
              <div className="font-display text-[44px] font-semibold leading-none tabular">
                {editing.kind === "waist" ? r1(editing.value) : bw(editing.value)}
                <span className="ml-1 text-lg text-ink-3">{unitOf(editing.kind)}</span>
              </div>
              <div className="mt-2 text-sm text-ink-2">{whenLong(editing.at)}</div>
            </div>
            {editing.kind === "waist" ? (
              <Button
                size="lg"
                block
                onClick={() => {
                  setEditing(null);
                  openPad("waist");
                }}
              >
                Log a new one
              </Button>
            ) : null}
            <Button
              size="lg"
              block
              variant="secondary"
              onClick={() => {
                const m = editing;
                setEditing(null);
                setPad({ kind: m.kind, date: toDateInput(m.at), edit: m });
              }}
            >
              Change {editing.kind === "waist" ? "size" : "weight"} or date
            </Button>
            <Button
              size="lg"
              block
              variant="ghost"
              className="text-record-text"
              onClick={() => {
                const id = editing.id;
                setEditing(null);
                void deleteMeasurement(id);
              }}
            >
              Delete {editing.kind === "waist" ? "this measurement" : "weigh-in"}
            </Button>
          </div>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function FirstWeighIn({ onWeighIn }: { onWeighIn: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 border-y border-divider px-6 py-10 text-center animate-rise">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
        <MeasureIcon size={28} />
      </span>
      <h2 className="font-display text-xl font-semibold">Log your first weigh-in</h2>
      <p className="max-w-[280px] text-[15px] text-ink-2">
        Weigh yourself in the morning, after the toilet and before eating. After a few days you'll see your trend
        weight, which smooths out the day-to-day ups and downs.
      </p>
      <Button size="md" icon={<PlusIcon size={16} />} onClick={onWeighIn}>
        Weigh-in
      </Button>
    </div>
  );
}

function TrendCard({ series, profile, now }: { series: TrendPoint[]; profile: Profile; now: number }) {
  const last = series[series.length - 1];
  const rate = weeklyRate(series, now);
  const change30 = changeOver(series, now, 30);
  const goal = profile.goalKg;
  const start = series[0].trend;
  const eta = goal != null ? goalEta(last.trend, goal, rate, now) : null;

  return (
    <section aria-label="Weight trend" className="flex flex-col gap-4 border-y border-divider py-[18px] animate-rise">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.08em] text-ink-3">
            Weight · {whenShort(last.at, now)}
          </div>
          <div className="mt-1 font-display text-[44px] font-semibold leading-none tabular">
            {bw(last.value)}
            <span className="text-lg text-ink-3"> {weightUnit()}</span>
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">Trend {bw(last.trend)} {weightUnit()}, smoothed over recent days</div>
        </div>
        <div className="text-right">
          {rate !== null ? (
            <span className="inline-block whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-1 text-[13px] font-bold text-accent-text">
              {signed(toUnit(rate), 2)} {weightUnit()}/wk
            </span>
          ) : (
            <span className="inline-block max-w-[120px] text-xs text-ink-3">Weekly rate after 2 weeks of weigh-ins</span>
          )}
          {change30 !== null ? (
            <div className="mt-1.5 whitespace-nowrap text-xs text-ink-3">{signed(toUnit(change30))} {weightUnit()} in 30 days</div>
          ) : null}
        </div>
      </div>

      {goal != null ? (
        <div>
          <div className="flex justify-between text-xs font-semibold text-ink-3">
            <span>Start {bw(start)}</span>
            <span>Goal {bw(goal)} {weightUnit()}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded bg-surface-3">
            <div className="h-2 rounded bg-accent" style={{ width: `${goalProgress(start, last.trend, goal)}%` }} />
          </div>
          <div className="mt-2 text-[13px] text-ink-2">
            {Math.abs(last.trend - goal) < 0.25
              ? "You're at your goal."
              : eta !== null
                ? `At this pace you reach ${bw(goal)} ${weightUnit()} around ${new Date(eta).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}.`
                : rate === null
                  ? "A goal date shows once there are two weeks of weigh-ins."
                  : "Not heading toward your goal right now."}
          </div>
        </div>
      ) : (
        <Link to="/settings" className="text-[13px] font-semibold text-accent-text">
          Set a goal weight in Settings
        </Link>
      )}
    </section>
  );
}

function WeightChart({
  series,
  days,
  now,
  goalKg,
}: {
  series: TrendPoint[];
  days: number;
  now: number;
  goalKg?: number;
}) {
  const W = 300;
  const H = 170;
  const start = now - days * DAY;
  const inRange = series.filter((p) => p.at >= start);
  // Include the reading just before the range so the trend line runs in from the left edge.
  const before = series.filter((p) => p.at < start).at(-1);
  const linePoints = before ? [before, ...inRange] : inRange;

  if (!inRange.length) {
    return (
      <div className="border-y border-divider px-4 py-8 text-center text-sm text-ink-2">
        No weigh-ins in this period.
      </div>
    );
  }

  const last = inRange[inRange.length - 1];
  // Forecast: the current weekly rate carried forward for a fifth of the range (about 2 weeks on 3M).
  const rate = weeklyRate(series, now);
  const forecastDays = rate !== null ? Math.max(7, Math.round(days / 5)) : 0;
  const end = now + forecastDays * DAY;
  const forecastEnd = rate !== null ? last.trend + (rate * (end - last.at)) / (7 * DAY) : null;

  const values = inRange.flatMap((p) => [p.value, p.trend]);
  if (forecastEnd !== null) values.push(forecastEnd);
  let lo = Math.min(...values) - 0.3;
  let hi = Math.max(...values) + 0.3;
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2;
    lo = mid - 0.5;
    hi = mid + 0.5;
  }
  // Stretch the range to show the goal when it is close; otherwise point to it from the edge.
  let goalEdge: "above" | "below" | null = null;
  if (goalKg != null) {
    const span = hi - lo;
    if (goalKg < lo) {
      if (lo - goalKg <= span * 0.5) lo = goalKg - 0.3;
      else goalEdge = "below";
    } else if (goalKg > hi) {
      if (goalKg - hi <= span * 0.5) hi = goalKg + 0.3;
      else goalEdge = "above";
    }
  }
  const showGoalLine = goalKg != null && goalEdge === null;

  const x = (t: number) => 4 + ((t - start) / (end - start)) * (W - 8);
  const y = (v: number) => 4 + ((hi - v) / (hi - lo)) * (H - 8);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const r = days > 120 ? 1.8 : 2.6;
  const trendPath = linePoints.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)} ${y(p.trend).toFixed(1)}`).join(" ");
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <section aria-label="Weight chart" className="flex flex-col gap-2 border-y border-divider pb-3 pt-4">
      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs font-semibold text-ink-2" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded bg-[var(--muscle-hit)]" />
          Trend
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[7px] w-[7px] rounded-full bg-ink-3" />
          Weigh-ins
        </span>
        {forecastEnd !== null ? (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-[3px] border-dotted border-[var(--muscle-hit)]" />
            Forecast
          </span>
        ) : null}
        {goalKg != null ? (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-record" />
            Goal
          </span>
        ) : null}
      </div>
      <div className="flex gap-1.5">
        <div className="flex h-[170px] w-8 shrink-0 flex-col justify-between text-right text-[11px] text-ink-3 tabular" aria-hidden="true">
          <span>{bw(hi)}</span>
          <span>{bw((hi + lo) / 2)}</span>
          <span>{bw(lo)}</span>
        </div>
        <div className="relative h-[170px] min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-full w-full"
            role="img"
            aria-label={
              `Trend weight over the last ${days} days, from ${bw(linePoints[0].trend)} to ${bw(last.trend)} ${weightUnit()}` +
              (forecastEnd !== null ? `, heading for ${bw(forecastEnd)} ${weightUnit()} in ${forecastDays} days` : "") +
              (goalKg != null ? `. Goal ${bw(goalKg)} ${weightUnit()}` : "")
            }
          >
            <defs>
              <clipPath id="chart-area">
                <rect x="0" y="0" width={W} height={H} />
              </clipPath>
            </defs>
            <path d={`M0 4H${W}M0 ${H / 2}H${W}M0 ${H - 4}H${W}`} stroke="var(--divider)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
            {forecastDays ? (
              <path d={`M${x(now)} 0V${H}`} stroke="var(--divider)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
            ) : null}
            {showGoalLine ? (
              <path
                d={`M0 ${y(goalKg!)}H${W}`}
                stroke="var(--record)"
                strokeWidth="1.5"
                strokeDasharray="6 5"
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            <g fill="var(--text-3)">
              {inRange.map((p) => (
                <ellipse key={p.at} cx={x(p.at)} cy={y(p.value)} rx={r} ry={r} />
              ))}
            </g>
            <path
              d={trendPath}
              clipPath="url(#chart-area)"
              fill="none"
              stroke="var(--muscle-hit)"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {forecastEnd !== null ? (
              <path
                d={`M${x(last.at)} ${y(last.trend)}L${x(end)} ${y(forecastEnd)}`}
                stroke="var(--muscle-hit)"
                strokeWidth="3"
                strokeDasharray="1 6"
                strokeLinecap="round"
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {showGoalLine ? (
            <span
              className="absolute right-1 -translate-y-full rounded bg-surface px-1 text-[11px] font-bold text-record-text"
              style={{ top: pct(y(goalKg!) - 2, H) }}
              aria-hidden="true"
            >
              Goal {bw(goalKg!)}
            </span>
          ) : null}
          {goalEdge ? (
            <span
              className={clsx(
                // Bottom-left when the goal is below (the line starts high there), top-left when above.
                "absolute left-1 rounded bg-surface px-1 text-[11px] font-bold text-record-text",
                goalEdge === "below" ? "bottom-0" : "top-0",
              )}
              aria-hidden="true"
            >
              Goal {bw(goalKg!)} {weightUnit()} {goalEdge === "below" ? "↓" : "↑"}
            </span>
          ) : null}
        </div>
      </div>
      <div className="relative ml-[38px] h-4 text-[11px] text-ink-3" aria-hidden="true">
        <span className="absolute left-0">{fmt(start)}</span>
        {forecastDays ? (
          <>
            <span className="absolute left-1/2 -translate-x-1/2">{fmt((start + now) / 2)}</span>
            <span className="absolute -translate-x-1/2" style={{ left: pct(x(now), W) }}>
              Today
            </span>
          </>
        ) : (
          <>
            <span className="absolute left-1/2 -translate-x-1/2">{fmt((start + now) / 2)}</span>
            <span className="absolute right-0">Today</span>
          </>
        )}
      </div>
    </section>
  );
}

/** Bar from BMI 15 to 35; each band's share of that width. */
const BMI_BANDS = [
  { from: 15, upTo: 18.5, color: "#5C7FA8" },
  { from: 18.5, upTo: 25, color: "#8FB33A" },
  { from: 25, upTo: 30, color: "#D98A3D" },
  { from: 30, upTo: 35, color: "#B85C4A" },
].map((b) => ({ ...b, width: ((b.upTo - b.from) / 20) * 100 }));

function BmiCard({ weightKg, heightCm }: { weightKg: number; heightCm?: number }) {
  if (!heightCm) {
    return (
      <Link to="/settings" className="flex flex-col gap-1 border-y border-divider py-4">
        <span className="text-[15px] font-bold">BMI and waist-to-height</span>
        <span className="text-[13px] text-accent-text">Add your height in Settings to see them</span>
      </Link>
    );
  }
  const value = bmi(weightKg, heightCm);
  const pos = Math.max(0, Math.min(100, ((value - 15) / 20) * 100));
  return (
    <section aria-label="BMI" className="flex flex-col gap-2.5 border-y border-divider py-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-bold">BMI</h2>
        <div>
          <span className="font-display text-2xl font-semibold tabular">{r1(value)}</span>
          <span className="ml-2 text-[13px] font-bold text-record-text">{bmiCategory(value)}</span>
        </div>
      </div>
      <div className="relative pt-1.5">
        <div className="flex h-2.5 overflow-hidden rounded-[5px]" aria-hidden="true">
          {BMI_BANDS.map((b) => (
            <div key={b.upTo} style={{ width: `${b.width}%`, background: b.color }} />
          ))}
        </div>
        <div
          className="absolute top-0 h-[22px] w-1 -translate-x-1/2 rounded-sm bg-ink"
          style={{ left: `${pos}%`, boxShadow: "0 0 0 2px var(--surface)" }}
          aria-hidden="true"
        />
        <div className="mt-2 flex text-[11px] text-ink-3" aria-hidden="true">
          <span className="w-[17.5%]">18.5</span>
          <span className="w-[32.5%] text-right">25</span>
          <span className="w-[25%] text-right">30</span>
        </div>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-2">
        BMI can't tell muscle from fat, so it reads high for people who lift. Waist-to-height is the better check.
      </p>
      <Link to="/settings" className="text-[13px] font-semibold text-accent-text">
        Based on height {heightCm} cm · change in Settings
      </Link>
    </section>
  );
}

function Tiles({
  series,
  waists,
  heightCm,
  now,
  onWaist,
}: {
  series: TrendPoint[];
  waists: Measurement[];
  heightCm?: number;
  now: number;
  /** Tapped the waist tile; `last` is the latest reading, if there is one. */
  onWaist: (last?: Measurement) => void;
}) {
  const lastWaist = waists[waists.length - 1];
  const waistChange = readingChangeOver(waists, now, 30);
  const avg7 = averageSince(series, now, 7);
  const low90 = lowestSince(series, now, 90);

  return (
    <section aria-label="Body numbers" className="grid grid-cols-2 gap-2.5">
      {heightCm && lastWaist ? (
        <Tile
          label="Waist ÷ height"
          value={waistToHeight(lastWaist.value, heightCm).toFixed(2)}
          sub="Healthy is under 0.50"
        />
      ) : null}
      <button type="button" onClick={() => onWaist(lastWaist)} className="text-left">
        {lastWaist ? (
          <Tile
            label="Waist"
            value={r1(lastWaist.value).replace(/\.0$/, "")}
            unit="cm"
            sub={waistChange !== null ? `${signed(waistChange)} cm in 30 days · tap to log or fix` : "Tap to log or fix it"}
          />
        ) : (
          <Tile label="Waist" value="—" sub="Tap to log it. Measure at the belly button." />
        )}
      </button>
      {avg7 !== null ? <Tile label="7-day average" value={bw(avg7)} unit={weightUnit()} sub="Of your recent weigh-ins" /> : null}
      {low90 ? (
        <Tile
          label="Lowest, 90 days"
          value={bw(low90.value)}
          unit={weightUnit()}
          sub={new Date(low90.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        />
      ) : null}
    </section>
  );
}

function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub: string }) {
  return (
    <div className="h-full border-t border-divider pt-3">
      <div className="text-xs font-bold uppercase tracking-[0.06em] text-ink-3">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold tabular">
        {value}
        {unit ? <span className="text-[13px] text-ink-3"> {unit}</span> : null}
      </div>
      <div className="mt-0.5 text-xs text-ink-2">{sub}</div>
    </div>
  );
}

function RecentWeighIns({
  series,
  entries,
  now,
  onPick,
}: {
  series: TrendPoint[];
  entries: Measurement[];
  now: number;
  onPick: (m: Measurement) => void;
}) {
  const recent = [...series].reverse().slice(0, 6);
  const byAt = new Map(entries.map((e) => [e.at, e]));
  return (
    <Section title="Recent weigh-ins">
      <GroupedList>
        {recent.map((p, i) => {
          const older = recent[i + 1];
          const entry = byAt.get(p.at);
          return (
            <ListRow
              key={p.at}
              title={whenShort(p.at, now)}
              trailing={
                <span className="flex items-baseline gap-3 tabular">
                  {older ? <span className="text-[13px] text-ink-3">{signed(toUnit(p.value - older.value))}</span> : null}
                  <span className="font-display text-base font-semibold">{bw(p.value)}</span>
                </span>
              }
              onClick={entry ? () => onPick(entry) : undefined}
            />
          );
        })}
      </GroupedList>
    </Section>
  );
}

function whenShort(at: number, now: number): string {
  const d = new Date(at);
  const n = new Date(now);
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOfDay(n) - startOfDay(d)) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function whenLong(at: number): string {
  return new Date(at).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}
