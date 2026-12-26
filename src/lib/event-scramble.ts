import Cube from "@/vendor/cubejs";
import { EVENTS, type TimerEvent } from "./events";
import { padScramble } from "./fmc";
import { applyMoves, identityState } from "./nxn";
import { PYRA_STICKERS, PYRA_TURNS } from "./pyraminx";
import { orientationTurns, pyraTips, scrambleFor, type TimerPuzzle } from "./scramble";
import { SKEWB_STICKERS, SKEWB_TURNS } from "./skewb";
import { powerOf, smallPuzzle, smallScramble, type SmallPuzzle, type Turn } from "./small-solver";

/**
 * Scrambles the way the WCA makes them (Regulations 4b3), for the solver
 * worker: a random state for 2x2, 3x3, pyraminx, skewb, Square-1 and Clock,
 * random turns for 5x5 and up and megaminx. 4x4 and FTO are random turns too,
 * where the WCA uses (or will likely use) a random state. Tables are built on
 * first use; the 3x3's take about a second.
 */

const built = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
  if (!built.has(key)) built.set(key, make());
  return built.get(key) as T;
}

const thirds = (perms: Record<string, Int32Array>, names: string[]): Turn[] =>
  names.flatMap((name, group) => [
    { name, group, perm: perms[name] },
    { name: `${name}'`, group, perm: powerOf(perms[name], 2) },
  ]);

/** Stickers that share a piece with none of the ones before, among slots a set of turns moves. */
function piecesOf(size: number, turns: Turn[], groupOf: (slot: number) => string | null): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (let i = 0; i < size; i++) {
    if (turns.every((t) => t.perm[i] === i)) continue;
    const kind = groupOf(i);
    if (kind !== null) out.set(kind, [...(out.get(kind) ?? []), i]);
  }
  return out;
}

/** One sticker of each piece: stickers that every turn moves together belong to one piece. */
function onePerPiece(turns: Turn[], slots: number[]): number[] {
  const seen = new Map<string, number>();
  for (const s of slots) {
    const key = turns.map((t) => (t.perm[s] === s ? 0 : 1)).join("");
    if (!seen.has(key)) seen.set(key, s);
  }
  return [...seen.values()];
}

export const twoByTwo = (): SmallPuzzle =>
  once("2x2", () => {
    const turns = ["R", "U", "F"].flatMap((face, group) =>
      ["", "2", "'"].map((suffix): Turn => {
        // applyMoves says which sticker ends in each slot; a turn is where each sticker goes.
        const perm = new Int32Array(24);
        applyMoves(identityState(2), face + suffix, 2).forEach((sticker, slot) => (perm[sticker] = slot));
        return { name: face + suffix, group, perm };
      }),
    );
    const corners = onePerPiece(turns, [...piecesOf(24, turns, () => "corner").values()].flat());
    return smallPuzzle(24, turns, [corners.slice(0, 4), corners.slice(3)]);
  });

export const pyraminxCore = (): SmallPuzzle =>
  once("pyraminx", () => {
    const turns = thirds(PYRA_TURNS, ["U", "L", "R", "B"]);
    const kinds = piecesOf(PYRA_STICKERS.length, turns, (i) => PYRA_STICKERS[i].kind);
    const centers = onePerPiece(turns, kinds.get("center")!);
    const edges = onePerPiece(turns, kinds.get("edge")!);
    return smallPuzzle(PYRA_STICKERS.length, turns, [[...centers, ...edges.slice(0, 3)], edges.slice(1)]);
  });

export const skewbCore = (): SmallPuzzle =>
  once("skewb", () => {
    const turns = thirds(SKEWB_TURNS, ["R", "U", "L", "B"]);
    const kinds = piecesOf(SKEWB_STICKERS.length, turns, (i) => (i % 5 === 0 ? "center" : "corner"));
    return smallPuzzle(SKEWB_STICKERS.length, turns, [kinds.get("center")!, onePerPiece(turns, kinds.get("corner")!)]);
  });

function randomState333(random: () => number): string {
  once("3x3", () => Cube.initSolver());
  // cubejs draws from Math.random; other generators (tests) get random turns.
  return random === Math.random ? Cube.scramble().trim() : scrambleFor("3x3", random);
}

/** A scramble for a puzzle, without an event's extras. */
export function puzzleScramble(puzzle: TimerPuzzle, random: () => number = Math.random): string {
  switch (puzzle) {
    case "3x3":
      return randomState333(random);
    case "2x2":
      return smallScramble(twoByTwo(), { min: 4, length: 11 }, random).join(" ");
    case "skewb":
      return smallScramble(skewbCore(), { min: 7, length: 11 }, random).join(" ");
    case "pyraminx": {
      const tips = pyraTips(random);
      // At least six turns with the tips; eleven written in all, or as near as the state allows.
      return [...smallScramble(pyraminxCore(), { min: Math.max(0, 6 - tips.length), length: 11 - tips.length }, random), ...tips].join(" ");
    }
    default:
      return scrambleFor(puzzle, random);
  }
}

/** A scramble for an event: blind ones end with turns that set the hold at random, fewest moves ones are padded. */
export function eventScramble(event: TimerEvent, random: () => number = Math.random): string {
  const { puzzle, blind } = EVENTS[event];
  if (event === "3x3-fm") {
    // Rarely the padding would merge with the first or last turn; draw again.
    for (;;) {
      const padded = padScramble(puzzleScramble("3x3", random));
      if (padded) return padded;
    }
  }
  const scramble = puzzleScramble(puzzle, random);
  if (!blind) return scramble;
  return `${scramble} ${orientationTurns(puzzle, random)}`.trim();
}

