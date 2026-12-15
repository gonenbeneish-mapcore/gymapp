/** "2026-11-12" for a local date. */
export function toDateInput(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local date from "2026-11-12". */
export function fromDateInput(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "Today · Thu 12 Nov", "Yesterday · Wed 11 Nov", "Mon 3 Nov", or "3 Nov 2025" for another year. */
export function dateLabel(value: string, today: string): string {
  const date = fromDateInput(value);
  const t = fromDateInput(today);
  const yesterday = toDateInput(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1).getTime());
  const pretty = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (value === today) return `Today · ${pretty}`;
  if (value === yesterday) return `Yesterday · ${pretty}`;
  if (date.getFullYear() !== t.getFullYear()) {
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  return pretty;
}

/**
 * "2026-11" → the weeks of that month, starting on `firstDay` (0 Sunday, 1 Monday);
 * days outside the month are null.
 */
export function monthGrid(year: number, month: number, firstDay = 1): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - firstDay + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(toDateInput(new Date(year, month, d).getTime()));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Year and month (0–11) moved by `delta` months. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}
