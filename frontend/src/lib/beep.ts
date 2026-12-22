/**
 * The "rest is over" sound: three short beeps made on the spot, so there's no file
 * to load.
 *
 * On iPhone, a page that holds the audio can stop the music playing in another app.
 * So audio is asked to mix with other apps, and is only switched on for the beep
 * itself. iOS also needs a tap before a page may make sound: `unlockSound` runs on
 * taps in a workout, switches audio on once, and straight off again.
 */
let ctx: AudioContext | null = null;
let unlocked = false;
let playing = false;
let offTimer: ReturnType<typeof setTimeout> | undefined;

/** How long the three beeps last, with a little room at the end. */
const BEEP_MS = 1100;

/** Play along with other apps' sound instead of replacing it (iOS 16.4 and later). */
function mixWithOtherApps() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "ambient";
}

export async function unlockSound(): Promise<void> {
  if (unlocked) return;
  try {
    mixWithOtherApps(); // before the audio starts, or it starts by taking over
    ctx ??= new AudioContext();
    const c = ctx;
    await c.resume();
    if (c !== ctx) return;
    unlocked = true;
    if (!playing) await c.suspend();
  } catch {
    /* no sound here: the on-screen message still shows */
  }
}

function switchOffIn(c: AudioContext, ms: number) {
  clearTimeout(offTimer);
  offTimer = setTimeout(() => {
    playing = false;
    void c.suspend().catch(() => {});
  }, ms);
}

export async function playRestOver(): Promise<void> {
  navigator.vibrate?.([200, 100, 200]);
  const c = ctx;
  if (!c) return;
  playing = true;
  switchOffIn(c, BEEP_MS + 1000); // in case the audio never starts
  try {
    await c.resume();
    // Too late, or the workout is over: don't leave a beep waiting for next time.
    if (c !== ctx || !playing) return;
    beeps(c);
    switchOffIn(c, BEEP_MS);
  } catch {
    /* couldn't start: the timer above switches it off */
  }
}

/** Let go of the audio, when the workout is over or the sound is turned off. */
export function releaseSound() {
  clearTimeout(offTimer);
  const c = ctx;
  ctx = null;
  unlocked = false;
  playing = false;
  void c?.close().catch(() => {});
}

function beeps(c: AudioContext) {
  const start = c.currentTime + 0.02;
  [660, 660, 990].forEach((hz, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    const at = start + i * 0.22;
    const length = i === 2 ? 0.4 : 0.14;
    osc.type = "triangle";
    osc.frequency.value = hz;
    // Fade in and out, or the beep clicks.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.7, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(c.destination);
    osc.start(at);
    osc.stop(at + length + 0.05);
  });
}
