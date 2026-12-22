const REST_KEY = "gymapp.defaultRest";
const SOUND_KEY = "gymapp.restSound";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage unavailable: use the default
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): the choice just won't persist */
  }
}

/** Rest between sets, in seconds, for exercises without a rest of their own. */
export function getDefaultRest(): number {
  const n = Number(read(REST_KEY));
  return Number.isFinite(n) && n >= 10 && n <= 600 ? n : 90;
}

export function saveDefaultRest(seconds: number) {
  write(REST_KEY, String(seconds));
}

/** Beep when the rest is over. On unless turned off. */
export function getRestSound(): boolean {
  return read(SOUND_KEY) !== "off";
}

export function saveRestSound(on: boolean) {
  write(SOUND_KEY, on ? "on" : "off");
}
