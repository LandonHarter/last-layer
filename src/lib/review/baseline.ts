import { splitsOf } from "../smartcube/splits";
import type { Solve } from "../solves";

/** Your usual step times (medians, ms), from recent smart cube solves, to judge one solve against. */
export type Baseline = {
  count: number;
  cross: number;
  /** Per pair, first to fourth: look, and look plus turning. */
  pairLook: number[];
  pair: number[];
  ollLook: number;
  oll: number;
  pllLook: number;
  pll: number;
};

const LATEST = 50;
const MIN = 5;

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Medians over the latest 50 smart cube solves (not DNF, not `except`), or null with fewer than 5. */
export function baselineFrom(solves: Solve[], except?: string): Baseline | null {
  const picked = solves
    .filter((s) => s.moves && s.penalty !== "dnf" && s.id !== except)
    .sort((a, b) => b.at - a.at)
    .slice(0, LATEST);
  const all = picked.map(splitsOf).filter((s) => s !== null);
  if (all.length < MIN) return null;
  const step = (name: string) => all.map((s) => s.steps.find((x) => x.name === name)).filter((x) => x && !x.skipped);
  const pairs = [0, 1, 2, 3].map((i) => all.map((s) => s.pairs[i]).filter((p) => p && !p.skipped));
  const oll = step("oll");
  const pll = step("pll");
  return {
    count: all.length,
    cross: median(step("cross").map((s) => s!.execMs)),
    pairLook: pairs.map((ps) => median(ps.map((p) => p.recogMs))),
    pair: pairs.map((ps) => median(ps.map((p) => p.recogMs + p.execMs))),
    ollLook: median(oll.map((s) => s!.recogMs)),
    oll: median(oll.map((s) => s!.recogMs + s!.execMs)),
    pllLook: median(pll.map((s) => s!.recogMs)),
    pll: median(pll.map((s) => s!.recogMs + s!.execMs)),
  };
}

export { median };
