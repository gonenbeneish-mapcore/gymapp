/** First day of the week: 0 = Sunday, 1 = Monday (as Date.getDay()). */
export type WeekStart = 0 | 1;

const KEY = "gymapp.weekStart";

/** Israel's week starts on Sunday; everywhere else defaults to Monday. */
export function defaultWeekStart(
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  languages: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages,
): WeekStart {
  if (timeZone === "Asia/Jerusalem" || timeZone === "Asia/Tel_Aviv") return 0;
  if (languages.some((l) => /^(he|iw)\b/i.test(l) || /-IL$/i.test(l))) return 0;
  return 1;
}

export function getWeekStart(): WeekStart {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "0" || v === "1") return Number(v) as WeekStart;
  } catch {
    /* storage unavailable: use the default */
  }
  return defaultWeekStart();
}

export function saveWeekStart(day: WeekStart) {
  try {
    localStorage.setItem(KEY, String(day));
  } catch {
    /* storage unavailable (private mode): the choice just won't persist */
  }
}
