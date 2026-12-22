import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Session } from "../data/types";
import { exerciseProgress, type ProgressPoint } from "../domain/history";
import { exerciseHistory, type SetRef } from "../domain/exerciseStats";
import { num, shortDate, thousands, toUnit, weight, weightUnit, weightValue } from "../domain/format";
import { Segmented } from "../ui/controls";
import { ChevronRightIcon } from "../ui/icons";

type Metric = "top" | "e1rm" | "volume" | "reps";

const METRIC: Record<Metric, { label: string; unit: () => string; value: (p: ProgressPoint) => number | undefined; about: string }> = {
  top: { label: "Heaviest", unit: weightUnit, value: (p) => Number(weightValue(p.topKg)), about: "Heaviest set each workout" },
  e1rm: {
    label: "Est. 1RM",
    unit: weightUnit,
    value: (p) => (p.e1rm === undefined ? undefined : toUnit(p.e1rm)),
    about: "Estimated one-rep max: what you could lift once, worked out from your sets of 12 reps or fewer",
  },
  volume: { label: "Volume", unit: weightUnit, value: (p) => toUnit(p.volume), about: "Total weight × reps each workout, warm-ups left out" },
  reps: { label: "Reps", unit: () => "reps", value: (p) => p.reps, about: "Total reps each workout, warm-ups left out" },
};

/** "Your history" on an exercise page: totals, a progress chart and the recent workouts. */
export function ExerciseProgress({ exerciseId, completed, timed }: { exerciseId: string; completed: Session[]; timed?: boolean }) {
  const points = useMemo(() => exerciseProgress(exerciseId, completed), [exerciseId, completed]);
  const summary = useMemo(() => exerciseHistory(exerciseId, completed), [exerciseId, completed]);
  const loaded = points.some((p) => p.topKg > 0);
  const metrics: Metric[] = loaded
    ? points.some((p) => p.e1rm !== undefined)
      ? ["top", "e1rm", "volume"]
      : ["top", "volume"]
    : ["reps"];
  const [picked, setPicked] = useState<Metric>(metrics[0]);
  const metric = metrics.includes(picked) ? picked : metrics[0];

  return (
    <section aria-labelledby="yours" className="flex flex-col gap-4 border-y border-divider py-4">
      <h2 id="yours" className="font-display text-[21px] font-medium">
        Your progress
      </h2>
      {summary.times === 0 || !summary.last || !summary.best ? (
        <p className="text-[15px] text-ink-2">Not logged yet. Your sets and a progress chart will show here.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Workouts" value={String(summary.times)} />
            <Stat label={`Last · ${shortDate(summary.last.at)}`} value={setText(summary.last, timed)} />
            <Stat label={`Best · ${shortDate(summary.best.at)}`} value={setText(summary.best, timed)} accent />
          </div>
          {points.length >= 2 ? (
            <>
              {metrics.length > 1 ? (
                <Segmented
                  label="Chart shows"
                  value={metric}
                  onChange={setPicked}
                  options={metrics.map((m) => ({ value: m, label: METRIC[m].label }))}
                  className="w-full"
                />
              ) : null}
              <Chart points={points} metric={metric} timed={timed} />
              <p className="-mt-2 text-xs text-ink-3">{METRIC[metric].about}.</p>
            </>
          ) : (
            <p className="text-sm text-ink-3">Do it in one more workout to see a chart.</p>
          )}
          <Recent points={points} timed={timed} />
        </>
      )}
    </section>
  );
}

function setText(s: SetRef, timed?: boolean) {
  if (timed) return s.kg ? `${weight(s.kg)} · ${s.reps}s` : `${s.reps}s`;
  return s.kg ? `${weightValue(s.kg)} × ${s.reps}` : `${s.reps} reps`;
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={`font-display text-[19px] font-medium tabular ${accent ? "text-accent-text" : ""}`}>{value}</div>
      <div className="mt-0.5 truncate text-xs text-ink-3">{label}</div>
    </div>
  );
}

function fmt(v: number, metric: Metric) {
  return metric === "volume" ? thousands(v) : num(Math.round(v * 10) / 10);
}

function Chart({ points, metric, timed }: { points: ProgressPoint[]; metric: Metric; timed?: boolean }) {
  const m = METRIC[metric];
  const pts = points.flatMap((p) => {
    const v = m.value(p);
    return v === undefined ? [] : [{ at: p.at, v }];
  });
  if (pts.length < 2) {
    return <p className="py-6 text-center text-sm text-ink-3">Not enough workouts with sets of 12 reps or fewer yet.</p>;
  }
  const W = 300;
  const H = 150;
  const vals = pts.map((p) => p.v);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.12, metric === "volume" ? 50 : 1);
  lo = Math.max(0, lo - pad);
  hi = hi + pad;
  const t0 = pts[0].at;
  const t1 = pts[pts.length - 1].at;
  // Evenly spaced when workouts are close together in time, so every dot stays readable.
  const x = (i: number, at: number) => 6 + (t1 > t0 ? ((at - t0) / (t1 - t0)) * 0.5 + (i / (pts.length - 1)) * 0.5 : i / (pts.length - 1)) * (W - 12);
  const y = (v: number) => 6 + ((hi - v) / (hi - lo)) * (H - 12);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(i, p.at).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const first = pts[0];
  const last = pts[pts.length - 1];
  const unit = metric === "reps" && timed ? "s" : m.unit();
  const date = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1.5">
        <div className="flex h-[150px] w-9 shrink-0 flex-col justify-between text-right text-[11px] text-ink-3 tabular" aria-hidden="true">
          <span>{fmt(hi, metric)}</span>
          <span>{fmt(lo, metric)}</span>
        </div>
        <div className="relative h-[150px] min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
            role="img"
            aria-label={`${m.label} over ${pts.length} workouts, from ${fmt(first.v, metric)} to ${fmt(last.v, metric)} ${unit}`}
          >
            <path d={`M0 6H${W}M0 ${H - 6}H${W}`} stroke="var(--divider)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
            <path d={path} stroke="var(--accent)" strokeWidth="2.25" fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* Dots as HTML so they stay round when the chart stretches. */}
          {pts.map((p, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-accent bg-bg"
              style={{ left: `${(x(i, p.at) / W) * 100}%`, top: `${(y(p.v) / H) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-between pl-[42px] text-[11px] text-ink-3" aria-hidden="true">
        <span>{date(first.at)}</span>
        <span>
          {date(last.at)} · <strong className="font-semibold text-ink">{fmt(last.v, metric)} {unit}</strong>
        </span>
      </div>
    </div>
  );
}

function Recent({ points, timed }: { points: ProgressPoint[]; timed?: boolean }) {
  const recent = [...points].reverse().slice(0, 5);
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-3">Recent workouts</h3>
      <ul className="border-y border-divider [&>*+*]:border-t [&>*+*]:border-divider">
        {recent.map((p) => (
          <li key={p.sessionId}>
            <Link to={`/history/${p.sessionId}`} className="flex min-h-[48px] items-center gap-3 py-2 text-[15px] text-ink">
              <span className="flex-1">{shortDate(p.at)}</span>
              <span className="tabular text-ink-2">
                {setText({ kg: p.topKg, reps: p.topReps, at: p.at }, timed)}
              </span>
              <ChevronRightIcon size={14} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
