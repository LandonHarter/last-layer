import { expect, test } from "bun:test";
import { cleanSlow, DEFAULT_SLOW, onBeatShare, pausesOf, rampedBpm, turnsPerBeat } from "./slow";

const moves = (ts: number[]) => ts.map((t) => ({ move: "R", t }));

test("pauses are gaps over the threshold", () => {
  const p = pausesOf(moves([0, 500, 1000, 3000, 3500, 6000]), 1500);
  expect(p.count).toBe(2);
  expect(p.longestMs).toBe(2500);
  expect(p.totalMs).toBe(4500);
  expect(p.pauses[0]).toEqual({ at: 1000, ms: 2000 });
  expect(pausesOf([], 1500).count).toBe(0);
});

test("on beat counts turns near a beat, beat one at zero", () => {
  // 60 bpm: beats every second, 150 ms either side counts.
  expect(onBeatShare(moves([0, 1000, 2100, 2900]), 60)).toBe(1);
  expect(onBeatShare(moves([0, 500, 1000, 1700]), 60)).toBe(0.5);
  expect(onBeatShare([], 60)).toBeNull();
  // 240 bpm: 250 ms beats, 50 ms either side.
  expect(onBeatShare(moves([0, 260, 430]), 240)).toBe(2 / 3);
});

test("turns per beat", () => {
  expect(turnsPerBeat(moves([0, 1000, 2000, 3000]), 60)).toBe(1);
  expect(turnsPerBeat(moves([0, 500, 1000]), 60)).toBe(2);
  expect(turnsPerBeat(moves([0]), 60)).toBeNull();
});

test("the ramp goes up a step after a clean solve, up to the max", () => {
  const s = { ...DEFAULT_SLOW, rampOn: true, bpm: 60, rampStep: 5, rampMax: 62, maxPauses: 1 };
  expect(rampedBpm(s, 0)).toBe(62);
  expect(rampedBpm(s, 1)).toBe(62);
  expect(rampedBpm(s, 2)).toBeNull();
  expect(rampedBpm(s, null)).toBe(62);
  expect(rampedBpm({ ...s, bpm: 62 }, 0)).toBeNull();
  expect(rampedBpm({ ...s, rampOn: false }, 0)).toBeNull();
});

test("settings are checked and defaulted", () => {
  expect(cleanSlow(undefined)).toEqual(DEFAULT_SLOW);
  expect(cleanSlow({ bpm: 9999, sound: "yes", accent: 3 })).toMatchObject({ bpm: 300, sound: true, accent: 3 });
});
