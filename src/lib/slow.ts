/**
 * Slow practice: a timer session marked slow gets a metronome and pause
 * tracking. Turning slowly and steadily (to the beat, without stopping to
 * look) trains look-ahead. Pure, so the server's input checks can use it.
 *
 * Beat one falls on the clock start, or on the first turn when a smart cube
 * records the solve (a solve's turn times count from its first turn), so a
 * solve only needs its tempo to line its turns up with the beats.
 */

import type { TimedMove } from "./smartcube/moves";

export type SlowSettings = {
  /** The metronome runs during inspection and the solve. */
  metronome: boolean;
  /** Beats per minute. */
  bpm: number;
  /** Beats per bar; the first of each is accented. 1 is no accent. */
  accent: number;
  /** Click on each beat. */
  sound: boolean;
  /** Flash the clock on each beat. */
  pulse: boolean;
  /** Speed up after a solve without too many pauses. */
  rampOn: boolean;
  /** How much faster each time, in beats per minute. */
  rampStep: number;
  /** The ramp stops here. */
  rampMax: number;
  /** A gap between turns longer than this is a pause. */
  pauseMs: number;
  /** Smart cube solves ramp up only with this many pauses or fewer. */
  maxPauses: number;
  /** Beep when no turn comes for `alertMs` (smart cube). */
  alert: boolean;
  alertMs: number;
};

export const MIN_BPM = 20;
export const MAX_BPM = 300;

export const DEFAULT_SLOW: SlowSettings = {
  metronome: true,
  bpm: 60,
  accent: 4,
  sound: true,
  pulse: true,
  rampOn: false,
  rampStep: 5,
  rampMax: 180,
  pauseMs: 1500,
  maxPauses: 0,
  alert: false,
  alertMs: 3000,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Settings from storage or a backup, every field checked and defaulted. */
export function cleanSlow(v: unknown): SlowSettings {
  const s = (typeof v === "object" && v !== null ? v : {}) as Partial<Record<keyof SlowSettings, unknown>>;
  const d = DEFAULT_SLOW;
  return {
    metronome: bool(s.metronome, d.metronome),
    bpm: clampInt(s.bpm, MIN_BPM, MAX_BPM, d.bpm),
    accent: clampInt(s.accent, 1, 8, d.accent),
    sound: bool(s.sound, d.sound),
    pulse: bool(s.pulse, d.pulse),
    rampOn: bool(s.rampOn, d.rampOn),
    rampStep: clampInt(s.rampStep, 1, 30, d.rampStep),
    rampMax: clampInt(s.rampMax, MIN_BPM, MAX_BPM, d.rampMax),
    pauseMs: clampInt(s.pauseMs, 300, 10000, d.pauseMs),
    maxPauses: clampInt(s.maxPauses, 0, 20, d.maxPauses),
    alert: bool(s.alert, d.alert),
    alertMs: clampInt(s.alertMs, 500, 20000, d.alertMs),
  };
}

export const beatMs = (bpm: number) => 60000 / bpm;

export type Pause = { /** Time of the turn before it, ms from the first turn. */ at: number; ms: number };

export type PauseStats = { count: number; longestMs: number; totalMs: number; pauses: Pause[] };

/** Gaps between turns longer than `pauseMs`. */
export function pausesOf(moves: TimedMove[], pauseMs: number): PauseStats {
  const pauses: Pause[] = [];
  for (let i = 1; i < moves.length; i++) {
    const gap = moves[i].t - moves[i - 1].t;
    if (gap > pauseMs) pauses.push({ at: moves[i - 1].t, ms: gap });
  }
  return {
    count: pauses.length,
    longestMs: pauses.reduce((m, p) => Math.max(m, p.ms), 0),
    totalMs: pauses.reduce((s, p) => s + p.ms, 0),
    pauses,
  };
}

/** How far from a beat a turn may land and still count as on it: a fifth of a beat, at most 150 ms. */
export const beatTolerance = (bpm: number) => Math.min(150, beatMs(bpm) / 5);

/** The share of turns that land on a beat (beat one at time 0), from 0 to 1; null with no turns. */
export function onBeatShare(moves: TimedMove[], bpm: number): number | null {
  if (!moves.length) return null;
  const beat = beatMs(bpm);
  const tol = beatTolerance(bpm);
  const on = moves.filter((m) => {
    const off = m.t % beat;
    return Math.min(off, beat - off) <= tol;
  }).length;
  return on / moves.length;
}

/** Turns per beat: 1 is a turn on every beat. */
export function turnsPerBeat(moves: TimedMove[], bpm: number): number | null {
  if (moves.length < 2) return null;
  const span = moves.at(-1)!.t - moves[0].t;
  return span > 0 ? (moves.length - 1) / (span / beatMs(bpm)) : null;
}

/**
 * The tempo after a solve when the ramp is on: one step faster (up to the
 * max) if the solve had few enough pauses. `pauses` is null for a solve with
 * no turns recorded, which always ramps. Returns null when it stays the same.
 */
export function rampedBpm(s: SlowSettings, pauses: number | null): number | null {
  if (!s.rampOn || !s.metronome || s.bpm >= s.rampMax) return null;
  if (pauses !== null && pauses > s.maxPauses) return null;
  return Math.min(s.rampMax, s.bpm + s.rampStep);
}
