/**
 * The "rest is over" sound: three short beeps made on the spot, so there's no
 * file to load. iOS only lets a page make sound after a tap, and stops it while
 * the app is in the background, so `unlockSound` runs on every tap in a workout.
 */
let ctx: AudioContext | null = null;

export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  } catch {
    /* no Web Audio here: the on-screen message still shows */
  }
}

export function playRestOver() {
  navigator.vibrate?.([200, 100, 200]);
  if (!ctx || ctx.state !== "running") return;
  const start = ctx.currentTime + 0.02;
  [660, 660, 990].forEach((hz, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    const at = start + i * 0.22;
    const length = i === 2 ? 0.4 : 0.14;
    osc.type = "triangle";
    osc.frequency.value = hz;
    // Fade in and out, or the beep clicks.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.7, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(at);
    osc.stop(at + length + 0.05);
  });
}
