"use client";

import type { Face } from "./cube";
import { isTimerPuzzle, type TimerPuzzle } from "./scramble";
import { EVENTS, eventName, isTimerEvent, multiCounts, resultValue, type ResultUnit, type TimerEvent } from "./events";
import { cleanSlow, type SlowSettings } from "./slow";
import { createStore } from "./store";

export type Penalty = "none" | "+2" | "dnf";

export type Solve = {
  id: string;
  /** Raw time on the clock, in ms, before any penalty. */
  ms: number;
  penalty: Penalty;
  scramble: string;
  /** When the solve finished (epoch ms). */
  at: number;
  session: string;
  /** Inspection used, in ms, when inspection was on. */
  inspectionMs?: number;
  /** OLL case you solved it with, like `oll-21`. Optional. */
  oll?: string;
  /** PLL case you solved it with, like `pll-t`. Optional. */
  pll?: string;
  /** Old daily averages, before the Daily session: counted toward that day's average of this many. Read, never written. */
  daily?: number;
  /** Smart cube solves: every turn with its time from the start, encoded by `encodeMoves` (`smartcube/moves.ts`). */
  moves?: string;
  /** Slow practice: the metronome's tempo, beats per minute, with beat one on the clock start. */
  bpm?: number;
  /** Blind solves: from the start to the end of the memo. */
  memoMs?: number;
  /** Fewest moves: the solution's length. The result, instead of the time. */
  moveCount?: number;
  /** Multi-blind: cubes solved out of cubes tried. */
  cubesSolved?: number;
  cubesTried?: number;
};

/** The last-layer steps a solve can be tagged with. */
export type SolveStep = "oll" | "pll";

/** A group of solves of one event. Sessions saved before events have only a puzzle, and the oldest neither (3x3). */
export type Session = {
  id: string;
  name: string;
  puzzle?: TimerPuzzle;
  event?: TimerEvent;
  /** A slow practice session: its metronome and pause settings (see `slow.ts`). */
  slow?: SlowSettings;
  /** The Daily session of its event: the Timer shows only today's solves (see `daily.ts`). */
  daily?: true;
};

export const sessionEvent = (s: Session | undefined): TimerEvent => (isTimerEvent(s?.event) ? s.event : isTimerPuzzle(s?.puzzle) ? s.puzzle : "3x3");
export const sessionPuzzle = (s: Session | undefined): TimerPuzzle => EVENTS[sessionEvent(s)].puzzle;
export const sessionUnit = (s: Session | undefined): ResultUnit => EVENTS[sessionEvent(s)].unit;

type TimerData = { solves: Solve[]; sessions: Session[]; current: string };

const MAIN: Session = { id: "main", name: "Main" };
const timerStore = createStore<TimerData>("last-layer:timer:v1", { solves: [], sessions: [MAIN], current: MAIN.id });

export const useTimerData = timerStore.use;
export const getTimerData = timerStore.read;

export type TimerSettings = {
  /** How long Space must be held before the timer is ready. */
  holdMs: number;
  /** WCA inspection: 15 s, +2 after 15, DNF after 17. */
  inspection: boolean;
  /** Blind events: the first tap ends the memo, the next one stops the clock. */
  memoSplit: boolean;
  /** Multi-blind: how many cubes the next attempt has. */
  multiCubes: number;
  /** Show the running time, or just "Solving". */
  showRunning: boolean;
  /** Start and stop with Space (or a tap), read a Stackmat plugged into an audio input, or type each time in. */
  input: "keyboard" | "stackmat" | "typing" | "cube";
  /** The audio input the Stackmat is on; empty for the default one. */
  stackmatDevice: string;
  /** Film each solve from inspection (or hold) until `videoTailMs` after it stops. */
  videoOn: boolean;
  /** The camera to film with; empty for the default one. */
  videoDevice: string;
  /** How long to keep filming after the clock stops. */
  videoTailMs: number;
  /** Which clips are saved to the account without asking (see `video/rules.ts`). */
  videoSave: VideoSaveRule;
  /** For `under`: save solves faster than this. */
  videoUnderMs: number;
  /** For `top`: save solves among the session's best this many. */
  videoTopN: number;
  /** Cross colours you solve on, for the solve review: one, it and its opposite, or any. */
  crossColors: "fixed" | "dual" | "full";
  /** Your cross colour, cube frame (white is U, see `review/review.ts` `COLOUR_NAME`). */
  crossColor: Face;
};

export type VideoSaveRule = "none" | "all" | "under" | "top" | "pb";

const settingsStore = createStore<TimerSettings>("last-layer:timer-settings:v1", {
  holdMs: 300,
  inspection: false,
  memoSplit: true,
  multiCubes: 3,
  showRunning: true,
  input: "keyboard",
  stackmatDevice: "",
  videoOn: false,
  videoDevice: "",
  videoTailMs: 3000,
  videoSave: "none",
  videoUnderMs: 10000,
  videoTopN: 5,
  crossColors: "fixed",
  crossColor: "U",
});
export const useTimerSettings = settingsStore.use;
export const updateTimerSettings = (change: Partial<TimerSettings>) => settingsStore.update((s) => ({ ...s, ...change }));

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function addSolve(solve: Omit<Solve, "id" | "session">): Solve {
  const full = { ...solve, id: newId(), session: timerStore.read().current };
  timerStore.update((d) => ({ ...d, solves: [...d.solves, full] }));
  return full;
}

export function setPenalty(id: string, penalty: Penalty) {
  timerStore.update((d) => ({ ...d, solves: d.solves.map((s) => (s.id === id ? { ...s, penalty } : s)) }));
}

/** Set how many cubes of a multi-blind attempt were solved. Too few makes it a DNF. */
export function setCubesSolved(id: string, solved: number) {
  timerStore.update((d) => ({
    ...d,
    solves: d.solves.map((s) => (s.id === id && s.cubesTried ? { ...s, cubesSolved: solved, penalty: multiCounts(solved, s.cubesTried) ? "none" : "dnf" } : s)),
  }));
}

/** Tag a solve with the OLL or PLL case it had, or clear it with undefined. */
export function setSolveCase(id: string, step: SolveStep, caseId: string | undefined) {
  timerStore.update((d) => ({ ...d, solves: d.solves.map((s) => (s.id === id ? { ...s, [step]: caseId } : s)) }));
}

export function deleteSolve(id: string) {
  timerStore.update((d) => ({ ...d, solves: d.solves.filter((s) => s.id !== id) }));
}

/** Put a deleted solve back where it was, for undo. */
export function restoreSolve(solve: Solve) {
  timerStore.update((d) => ({ ...d, solves: [...d.solves, solve].sort((a, b) => a.at - b.at) }));
}

export function setCurrentSession(id: string) {
  timerStore.update((d) => ({ ...d, current: id }));
}

/** An event's Daily session. The id is fixed, so two devices that both start one end up with the same one. */
const dailySession = (event: TimerEvent): Session => ({ id: `daily-${event}`, name: `Daily ${eventName(event)}`, puzzle: EVENTS[event].puzzle, event, daily: true });

/** Switch to Daily: the given event's, or the one you last did (at first, the event you're on). Makes its session if it's new. */
export function openDaily(event?: TimerEvent) {
  timerStore.update((d) => {
    const byId = new Map(d.sessions.map((s) => [s.id, s]));
    const lastDone = d.solves.findLast((s) => byId.get(s.session)?.daily);
    const session = dailySession(event ?? sessionEvent(byId.get(lastDone?.session ?? d.current)));
    return { ...d, sessions: byId.has(session.id) ? d.sessions : [...d.sessions, session], current: session.id };
  });
}

/** Every solve that counts for an event's Daily: its Daily session, plus old daily averages in any session of the event. */
export function dailySolves({ solves, sessions }: Pick<TimerData, "solves" | "sessions">, event: TimerEvent): Solve[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  return solves.filter((s) => {
    const session = byId.get(s.session);
    return (s.daily || session?.daily) && sessionEvent(session) === event;
  });
}

/** Save a solve into a given session rather than the current one. */
export function addSolveTo(session: string, solve: Omit<Solve, "id" | "session">): Solve {
  const full = { ...solve, id: newId(), session };
  timerStore.update((d) => ({ ...d, solves: [...d.solves, full] }));
  return full;
}

export function addSession(name: string, event: TimerEvent = "3x3", slow?: SlowSettings): Session {
  const session: Session = { id: newId(), name, puzzle: EVENTS[event].puzzle, event, ...(slow && { slow }) };
  timerStore.update((d) => ({ ...d, sessions: [...d.sessions, session], current: session.id }));
  return session;
}

/** Mark a session as slow practice (with its settings), or back to a normal one with undefined. */
export function setSessionSlow(id: string, slow: SlowSettings | undefined) {
  timerStore.update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, slow } : s)) }));
}

/** Change some of a slow session's settings. */
export function updateSessionSlow(id: string, change: Partial<SlowSettings>) {
  timerStore.update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id && s.slow ? { ...s, slow: { ...s.slow, ...change } } : s)) }));
}

/** A session's slow practice settings with defaults filled in, or null for a normal session. */
export const sessionSlow = (s: Session | undefined): SlowSettings | null => (s?.slow ? cleanSlow(s.slow) : null);

export function renameSession(id: string, name: string) {
  timerStore.update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, name } : s)) }));
}

/** Change the event a session is for. Its solves stay. */
export function setSessionEvent(id: string, event: TimerEvent) {
  timerStore.update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, event, puzzle: EVENTS[event].puzzle } : s)) }));
}

/**
 * Removes a session and its solves. Removing the last one (Daily aside) leaves
 * a fresh, empty session in its place; its id is returned so undo can drop it again.
 */
export function deleteSession(id: string): string | null {
  let standIn: string | null = null;
  timerStore.update((d) => {
    let sessions = d.sessions.filter((s) => s.id !== id);
    if (sessions.every((s) => s.daily)) {
      standIn = newId();
      sessions = [{ id: standIn, name: MAIN.name, puzzle: "3x3" }, ...sessions];
    }
    return { solves: d.solves.filter((s) => s.session !== id), sessions, current: d.current === id ? sessions.find((s) => !s.daily)!.id : d.current };
  });
  return standIn;
}

/** Put a deleted session and its solves back, for undo. */
export function restoreSession(session: Session, solves: Solve[], wasCurrent: boolean, standIn: string | null) {
  timerStore.update((d) => {
    const unused = (id: string) => id === standIn && !d.solves.some((s) => s.session === id);
    const sessions = [...d.sessions.filter((s) => s.id !== session.id && !unused(s.id)), session];
    return {
      sessions,
      solves: [...d.solves, ...solves].sort((a, b) => a.at - b.at),
      current: wasCurrent || !sessions.some((s) => s.id === d.current) ? session.id : d.current,
    };
  });
}

/** Merge solves from an export, skipping ids already present. */
export function importTimerData(data: Partial<TimerData>) {
  timerStore.update((d) => {
    const ids = new Set(d.solves.map((s) => s.id));
    const sessionIds = new Set(d.sessions.map((s) => s.id));
    return {
      ...d,
      sessions: [...d.sessions, ...(data.sessions ?? []).filter((s) => !sessionIds.has(s.id))],
      solves: [...d.solves, ...(data.solves ?? []).filter((s) => !ids.has(s.id))].sort((a, b) => a.at - b.at),
    };
  });
}

/** Time that counts, in ms: +2 adds two seconds, DNF is Infinity. Fewest moves and multi-blind: see `resultValue`. */
export const effectiveMs = (s: Pick<Solve, "ms" | "penalty" | "moveCount" | "cubesSolved" | "cubesTried">): number => resultValue(s);

/** A result value (or an average of them) as text: times as clock times, moves as 28 or 27.33. */
export function formatValue(value: number | null | undefined, unit: ResultUnit = "time"): string {
  if (unit !== "moves" || value === null || value === undefined || !Number.isFinite(value)) return formatMs(value);
  const moves = value / 1000;
  return Number.isInteger(moves) ? String(moves) : moves.toFixed(2);
}

/** Minutes and whole seconds, the way multi-blind times are written: 32:10, 1:00:00. */
function formatLong(ms: number): string {
  const s = Math.floor(ms / 1000);
  const mm = Math.floor(s / 60) % 60;
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(mm)}:${two(s % 60)}` : `${mm}:${two(s % 60)}`;
}

/** 12.34, 1:02.34, DNF. Pass decimals 1 while the clock runs if you like. */
export function formatMs(ms: number | null | undefined, decimals = 2): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "–";
  if (!Number.isFinite(ms)) return "DNF";
  const scale = 10 ** decimals;
  // Truncate like a stackmat rather than rounding up.
  const total = Math.floor(ms / (1000 / scale) + 1e-9) / scale;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  const s = seconds.toFixed(decimals);
  return minutes ? `${minutes}:${seconds < 10 ? "0" : ""}${s}` : s;
}

export function formatSolve(s: Pick<Solve, "ms" | "penalty" | "moveCount" | "cubesSolved" | "cubesTried">): string {
  // A multi-blind DNF still says how many cubes, so a slip in the count can be spotted.
  if (s.cubesTried !== undefined) return s.penalty === "dnf" ? `DNF (${s.cubesSolved ?? 0}/${s.cubesTried})` : `${s.cubesSolved ?? 0}/${s.cubesTried} ${formatLong(s.ms)}`;
  if (s.moveCount !== undefined && s.penalty !== "dnf") return String(s.moveCount);
  if (s.penalty === "dnf") return "DNF";
  return s.penalty === "+2" ? `${formatMs(s.ms + 2000)}+` : formatMs(s.ms);
}

// ---------------------------------------------------------------------------
// Drill log: one entry per Missed / Got it in a drill, for Analyze.

export type DrillAttempt = {
  /** Case id, like `pll-t`. */
  id: string;
  ok: boolean;
  /** From the case appearing to the answer, in ms. Timed drills: from "Set up" to "Done", recognition plus execution. */
  ms: number;
  /** Whether the algorithm was revealed before answering. */
  revealed: boolean;
  /** Whether your notes were shown as a hint before answering. */
  hinted?: boolean;
  /** Whether it was a timed drill, with the case image hidden. */
  timed?: boolean;
  /** Answered by turning a smart cube: case shown to first turn, and first turn to solved (or given up). */
  recogMs?: number;
  execMs?: number;
  /** Turns made, with consecutive turns of one face merged. */
  moveCount?: number;
  cube?: boolean;
  at: number;
};

const drillStore = createStore<DrillAttempt[]>("last-layer:drill-log:v1", []);
export const useDrillLog = drillStore.use;
export const logDrillAttempt = (a: DrillAttempt) => drillStore.update((log) => [...log, a]);
export const clearDrillLog = () => drillStore.write([]);
