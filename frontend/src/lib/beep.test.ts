import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playRestOver, releaseSound, unlockSound } from "./beep";

/** Stands in for the phone's audio and notes when it is switched on. */
const session = { type: "auto" };
const log: string[] = [];
let beeps = 0;

class FakeAudio {
  state = "suspended";
  currentTime = 0;
  destination = {};
  constructor() {
    log.push(`created as ${session.type}`);
  }
  async resume() {
    this.state = "running";
    log.push("on");
  }
  async suspend() {
    this.state = "suspended";
    log.push("off");
  }
  async close() {
    this.state = "closed";
    log.push("closed");
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x };
  }
  createOscillator() {
    return { frequency: {}, connect: (x: unknown) => x, start: () => beeps++, stop() {} };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { audioSession: session });
  vi.stubGlobal("AudioContext", FakeAudio);
  session.type = "auto";
  beeps = 0;
});
afterEach(() => {
  releaseSound();
  log.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks to mix with other apps before any audio starts", async () => {
  await unlockSound();
  expect(log[0]).toBe("created as ambient");
});

it("doesn't hold the audio between taps, so music in another app can play", async () => {
  await unlockSound();
  expect(log).toEqual(["created as ambient", "on", "off"]);
  await unlockSound();
  await unlockSound();
  expect(log).toHaveLength(3);
});

it("switches audio on only for the beep", async () => {
  await unlockSound();
  log.length = 0;
  await playRestOver();
  expect(beeps).toBe(3);
  expect(log).toEqual(["on"]);
  await vi.advanceTimersByTimeAsync(1100);
  expect(log).toEqual(["on", "off"]);
});

it("lets go of the audio when the workout is over", async () => {
  await unlockSound();
  releaseSound();
  expect(log.at(-1)).toBe("closed");
  await playRestOver();
  expect(beeps).toBe(0);
});
