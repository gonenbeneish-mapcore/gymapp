import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Screen, ScreenHeader, Section } from "../ui/layout";
import { EmptyState } from "../ui/EmptyState";
import { HistoryIcon, ChevronRightIcon, TrophyIcon } from "../ui/icons";
import { useCompletedSessions } from "../data/hooks";
import type { Session } from "../data/types";
import { byMonth, duration, recordCounts } from "../domain/history";
import { doneSetCount, volume } from "../domain/session";
import { minutes, thousands } from "../domain/format";

export function HistoryPage() {
  const completed = useCompletedSessions();
  const groups = useMemo(() => (completed ? byMonth(completed) : []), [completed]);
  const records = useMemo(() => (completed ? recordCounts(completed) : new Map<string, number>()), [completed]);

  return (
    <Screen>
      <ScreenHeader
        kicker={completed?.length ? `${completed.length} workout${completed.length === 1 ? "" : "s"}` : undefined}
        title="History"
      />
      {!completed ? (
        <div className="h-[300px]" aria-busy="true" />
      ) : completed.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon size={28} />}
          title="No workouts yet"
          body="Finished workouts show up here, with the sets you did and your records."
        />
      ) : (
        groups.map((g) => (
          <Section
            key={g.key}
            title={g.label}
            action={<span className="text-sm text-ink-3">{monthLine(g.sessions)}</span>}
            className="animate-rise"
          >
            <ul className="border-y border-divider [&>*+*]:border-t [&>*+*]:border-divider">
              {g.sessions.map((s) => (
                <li key={s.id}>
                  <WorkoutRow session={s} records={records.get(s.id) ?? 0} />
                </li>
              ))}
            </ul>
          </Section>
        ))
      )}
    </Screen>
  );
}

function monthLine(sessions: Session[]): string {
  const kg = sessions.reduce((t, s) => t + volume(s), 0);
  return `${sessions.length} workout${sessions.length === 1 ? "" : "s"}${kg ? ` · ${thousands(kg)} kg` : ""}`;
}

function WorkoutRow({ session: s, records }: { session: Session; records: number }) {
  const d = new Date(s.startedAt);
  const sets = doneSetCount(s);
  const kg = volume(s);
  const ms = duration(s);
  const parts = [ms ? minutes(ms) : null, `${sets} set${sets === 1 ? "" : "s"}`, kg ? `${thousands(kg)} kg` : null].filter(Boolean);
  return (
    <Link to={`/history/${s.id}`} className="flex min-h-[64px] items-center gap-4 py-3 text-ink">
      <div className="w-10 shrink-0 text-center" aria-hidden="true">
        <div className="font-display text-[24px] font-medium leading-none tabular">{d.getDate()}</div>
        <div className="mt-1 text-[11px] uppercase tracking-[0.08em] text-ink-3">
          {d.toLocaleDateString("en-GB", { weekday: "short" })}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-medium">
          <span className="sr-only">{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, </span>
          {s.name}
        </div>
        <div className="mt-0.5 truncate text-[13px] text-ink-3">{parts.join(" · ")}</div>
      </div>
      {records ? (
        <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-record-text">
          <TrophyIcon size={15} />
          {records}
          <span className="sr-only"> record{records === 1 ? "" : "s"}</span>
        </span>
      ) : null}
      <ChevronRightIcon size={16} className="shrink-0 text-ink-3" />
    </Link>
  );
}
