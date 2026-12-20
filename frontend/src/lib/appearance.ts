export type ThemePref = "system" | "dark" | "light";

/** Each accent has a deeper shade for paper (light) and a softer one for charcoal (dark). */
export const ACCENTS = [
  { id: "clay", name: "Terracotta", light: "#b4532f", dark: "#e08a62" },
  { id: "moss", name: "Moss", light: "#4f6b3a", dark: "#9dbb7e" },
  { id: "ink", name: "Ink blue", light: "#2f5277", dark: "#8fb0d6" },
  { id: "plum", name: "Plum", light: "#7d3f62", dark: "#d197b6" },
  { id: "ochre", name: "Ochre", light: "#9a6a12", dark: "#dcae55" },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

const THEME_KEY = "gymapp.theme";
const ACCENT_KEY = "gymapp.accent";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) — the choice just won't persist */
  }
}

export function getTheme(): ThemePref {
  const v = read(THEME_KEY);
  return v === "dark" || v === "light" ? v : "system";
}

export function getAccent(): AccentId {
  const v = read(ACCENT_KEY);
  return ACCENTS.some((a) => a.id === v) ? (v as AccentId) : "clay";
}

/** Apply saved appearance to <html>. Call once at startup and after changes. */
export function applyAppearance(theme = getTheme(), accent = getAccent()) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);

  // tokens.css derives every accent shade from these two.
  const a = ACCENTS.find((x) => x.id === accent) ?? ACCENTS[0];
  root.style.setProperty("--accent-l", a.light);
  root.style.setProperty("--accent-d", a.dark);
}

export function saveTheme(theme: ThemePref) {
  write(THEME_KEY, theme);
  applyAppearance(theme, getAccent());
}

export function saveAccent(accent: AccentId) {
  write(ACCENT_KEY, accent);
  applyAppearance(getTheme(), accent);
}
