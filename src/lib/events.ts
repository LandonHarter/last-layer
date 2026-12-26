import type { TimerPuzzle } from "./scramble";

/**
 * Competition events: a puzzle plus how it's solved and ranked. A timer
 * session has one event. Ids of plain speed events are the puzzle's own id, so
 * sessions saved before events existed (they only had a puzzle) still read.
 */

export type TimerEvent = TimerPuzzle | "3x3-oh" | "3x3-bld" | "4x4-bld" | "5x5-bld" | "3x3-mbld" | "3x3-fm";

/** What a result is counted in. */
export type ResultUnit = "time" | "moves" | "multi";

export type EventInfo = {
  name: string;
  puzzle: TimerPuzzle;
  group: "Speed" | "One-handed and blind" | "Fewest moves";
  /** The WCA format of a full round. */
  format: "ao5" | "mo3" | "bo3" | "bo5";
  unit: ResultUnit;
  blind: boolean;
  /** Shown where an event is about to join or leave the WCA's list. */
  note?: string;
};

const speed = (name: string, puzzle: TimerPuzzle, format: EventInfo["format"] = "ao5", note?: string): EventInfo => ({ name, puzzle, group: "Speed", format, unit: "time", blind: false, note });
const blind = (name: string, puzzle: TimerPuzzle, format: EventInfo["format"], unit: ResultUnit = "time"): EventInfo => ({
  name,
  puzzle,
  group: "One-handed and blind",
  format,
  unit,
  blind: true,
});

export const EVENTS: Record<TimerEvent, EventInfo> = {
  "3x3": speed("3x3", "3x3"),
  "2x2": speed("2x2", "2x2"),
  "4x4": speed("4x4", "4x4"),
  "5x5": speed("5x5", "5x5"),
  "6x6": speed("6x6", "6x6", "mo3"),
  "7x7": speed("7x7", "7x7", "mo3"),
  megaminx: speed("Megaminx", "megaminx"),
  pyraminx: speed("Pyraminx", "pyraminx"),
  skewb: speed("Skewb", "skewb"),
  sq1: speed("Square-1", "sq1"),
  clock: speed("Clock", "clock", "ao5", "Retiring: Clock leaves the WCA's events after Worlds in July 2027."),
  fto: speed("FTO", "fto", "ao5", "A WCA event from January 2, 2027. Its official rules aren't published yet."),
  "3x3-oh": { ...speed("3x3 one-handed", "3x3"), group: "One-handed and blind" },
  "3x3-bld": blind("3x3 blind", "3x3", "bo5"),
  "4x4-bld": blind("4x4 blind", "4x4", "bo3"),
  "5x5-bld": blind("5x5 blind", "5x5", "bo3"),
  "3x3-mbld": blind("Multi-blind", "3x3", "bo3", "multi"),
  "3x3-fm": { name: "Fewest moves", puzzle: "3x3", group: "Fewest moves", format: "mo3", unit: "moves", blind: false },
};

export const EVENT_IDS = Object.keys(EVENTS) as TimerEvent[];
export const isTimerEvent = (v: unknown): v is TimerEvent => typeof v === "string" && Object.hasOwn(EVENTS, v);
export const eventName = (e: TimerEvent) => EVENTS[e].name;

/** Events by group, for menus. */
export const EVENT_GROUPS = (["Speed", "One-handed and blind", "Fewest moves"] as const).map((label) => ({
  label,
  events: EVENT_IDS.filter((e) => EVENTS[e].group === label),
}));

/** Whether a 3x3 smart cube can follow this event: one cube, eyes open. */
export const smartCubeEvent = (e: TimerEvent) => e === "3x3" || e === "3x3-oh";

// ---------------------------------------------------------------------------
// Multi-blind (WCA 9f12c, H1b)

/** Cubes solved minus cubes missed. */
export const multiPoints = (solved: number, tried: number) => solved - (tried - solved);

/** A multi-blind attempt counts when at least two cubes are solved and no more are missed than solved. */
export const multiCounts = (solved: number, tried: number) => solved >= 2 && multiPoints(solved, tried) >= 0;

/** What a result's fields are, as `Solve` has them. */
export type Result = { ms: number; penalty: string; moveCount?: number; cubesSolved?: number; cubesTried?: number };

/**
 * A result as one number, lower is better, DNF is Infinity. Times are ms with
 * +2 added. Fewest moves count a move as 1000, so averages keep their two
 * decimals in the same code that handles times. Multi-blind is `multiRank`,
 * good for sorting only.
 */
export function resultValue(s: Result): number {
  if (s.penalty === "dnf") return Infinity;
  if (s.cubesTried !== undefined) return multiRank(s.cubesSolved ?? 0, s.cubesTried, s.ms);
  if (s.moveCount !== undefined) return s.moveCount * 1000;
  return s.penalty === "+2" ? s.ms + 2000 : s.ms;
}

/** Ten minutes a cube, an hour at most. */
export const multiLimitMs = (tried: number) => Math.min(6, tried) * 10 * 60 * 1000;

/**
 * One number that sorts multi-blind results the way the WCA ranks them (lower
 * is better): more points, then less time, then fewer cubes missed.
 */
export function multiRank(solved: number, tried: number, ms: number): number {
  return (1000 - multiPoints(solved, tried)) * 1e7 + Math.floor(ms / 1000) * 1000 + (tried - solved);
}

export const MAX_MULTI_CUBES = 60;
/** Multi-blind scrambles are kept in one text, a line each. */
export const splitScrambles = (scramble: string) => scramble.split("\n").filter(Boolean);
