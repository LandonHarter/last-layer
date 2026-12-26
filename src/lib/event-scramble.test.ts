import { describe, expect, test } from "bun:test";
import { clockApply, clockIsSolved, clockScramble, clockSolved } from "./clock";
import { clockSteps } from "./clock-method";
import { EVENT_IDS, EVENTS, multiCounts, multiLimitMs, multiRank } from "./events";
import { eventScramble, pyraminxCore, skewbCore, twoByTwo } from "./event-scramble";
import { FTO_FACES, FTO_OPPOSITE, FTO_STICKERS, ftoApply, ftoIsSolved, ftoScramble, ftoSolved } from "./fto";
import { applyMoves, solvedState } from "./nxn";
import { pyraApply, pyraSolved } from "./pyraminx";
import { orientationTurns, scrambledNetN } from "./scramble";
import { skewbApply, skewbSolved } from "./skewb";
import { smallDistance, type SmallPuzzle } from "./small-solver";

/** A repeatable random generator (mulberry32). */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("small puzzle solver", () => {
  // Sizes that only come out right when every followed sticker is on its own piece.
  test("tables cover the whole puzzle", () => {
    const sizes = (p: SmallPuzzle) => p.tables.map((t) => t.dist.length);
    expect(sizes(twoByTwo())).toEqual([7 * 6 * 5 * 4 * 81, 7 * 6 * 5 * 4 * 81]);
    expect(sizes(pyraminxCore())).toEqual([81 * 12 * 10 * 8, 12 * 10 * 8 * 6 * 2]);
    // Together 360 x 8748 = 3,149,280, every state of a skewb.
    expect(sizes(skewbCore())).toEqual([360, 8748]);
  });

  test("scrambles are long enough, need enough turns, and have the usual length", () => {
    const random = seeded(7);
    for (let i = 0; i < 40; i++) {
      const two = eventScramble("2x2", random).split(" ");
      expect(two.length).toBeGreaterThanOrEqual(11);
      expect(smallDistance(twoByTwo(), two)).toBeGreaterThanOrEqual(4);
      const skewb = eventScramble("skewb", random).split(" ");
      expect(skewb.length).toBeGreaterThanOrEqual(11);
      expect(smallDistance(skewbCore(), skewb)).toBeGreaterThanOrEqual(7);
      const pyra = eventScramble("pyraminx", random).split(" ");
      const tips = pyra.filter((m) => /^[a-z]/.test(m)).length;
      expect(pyra.length).toBeGreaterThanOrEqual(11);
      expect(smallDistance(pyraminxCore(), pyra.slice(0, pyra.length - tips)) + tips).toBeGreaterThanOrEqual(6);
    }
  });

  test("a solution undoes its scramble on the real simulators", () => {
    // Distance zero in the solver must be a solved puzzle in the simulator.
    expect(smallDistance(twoByTwo(), "R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'".split(" "))).toBe(0);
    const p = pyraminxCore();
    expect(smallDistance(p, ["U", "L", "L'", "U'"])).toBe(0);
    expect(pyraApply(pyraSolved(), "U L L' U'")).toEqual(pyraSolved());
    expect(skewbApply(skewbSolved(), "R L L' R'")).toEqual(skewbSolved());
  });

  // Random-state means common properties turn up as often as they do among all states.
  test("2x2 scrambles are spread evenly", () => {
    const random = seeded(3);
    const n = 1500;
    let home = 0;
    for (let i = 0; i < n; i++) {
      const s = applyMoves(solvedState(2), eventScramble("2x2", random), 2);
      // The back-left-down corner never moves; up-right-front holds one of 21 stickerings at that spot (7 pieces, 3 twists).
      if (s[3] === 0 && s[2 * 4] === 2) home++;
    }
    const p = 1 / 21;
    expect(Math.abs(home / n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n));
  });
});

describe("clock", () => {
  test("pins drive their dials, and corners turn the other side back", () => {
    const s = clockApply(clockSolved(), "UR3+");
    expect(s.sides[0]).toEqual([0, 3, 3, 0, 3, 3, 0, 0, 0]);
    expect(s.sides[1]).toEqual([9, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(clockApply(clockSolved(), "ALL1- y2").sides[1]).toEqual([1, 0, 1, 0, 0, 0, 1, 0, 1]);
  });

  test("turns undo", () => {
    expect(clockIsSolved(clockApply(clockSolved(), "U4+ y2 L5- y2 y2 L5+ y2 U4-"))).toBe(true);
    expect(() => clockApply(clockSolved(), "XX3+")).toThrow();
  });

  test("the fourteen scramble turns reach every state once", () => {
    // Over the integers mod 12, a square system is one-to-one when its determinant has no factor of 2 or 3.
    const names = ["UR", "DR", "DL", "UL", "U", "R", "D", "L", "ALL", "y2 U", "y2 R", "y2 D", "y2 L", "y2 ALL"];
    const rows = names.map((name) => {
      const s = clockApply(clockSolved(), `${name}1+`);
      const back = s.sides[1];
      return [...s.sides[0], back[1], back[3], back[4], back[5], back[7]].map((h) => (h > 6 ? h - 12 : h));
    });
    const det = (m: number[][]): number => {
      const a = m.map((r) => [...r]);
      let d = 1;
      for (let i = 0; i < a.length; i++) {
        const p = a.findIndex((r, j) => j >= i && Math.abs(r[i]) > 1e-9);
        if (p < 0) return 0;
        if (p !== i) {
          [a[p], a[i]] = [a[i], a[p]];
          d = -d;
        }
        d *= a[i][i];
        for (let j = i + 1; j < a.length; j++) {
          const f = a[j][i] / a[i][i];
          for (let k = i; k < a.length; k++) a[j][k] -= f * a[i][k];
        }
      }
      return Math.round(d);
    };
    const d = Math.abs(det(rows));
    expect(d % 2).not.toBe(0);
    expect(d % 3).not.toBe(0);
  });

  test("scrambles are written the WCA way", () => {
    expect(clockScramble(seeded(1))).toMatch(/^UR\d[+-] DR\d[+-] DL\d[+-] UL\d[+-] U\d[+-] R\d[+-] D\d[+-] L\d[+-] ALL\d[+-] y2 U\d[+-] R\d[+-] D\d[+-] L\d[+-] ALL\d[+-]$/);
  });
});

describe("clock method", () => {
  test("solves any scramble in fourteen turns, each lining up what it says", () => {
    const random = seeded(21);
    for (let i = 0; i < 200; i++) {
      const start = clockApply(clockSolved(), clockScramble(random));
      const steps = clockSteps(start);
      expect(steps).toHaveLength(14);
      expect(clockIsSolved(steps.at(-1)!.after)).toBe(true);
      // The first side's cross is at 12 when the clock is turned over, and stays there.
      for (const s of steps.slice(4)) expect([1, 3, 4, 5, 7].every((d) => s.after.sides[start.facing][d] === 0)).toBe(true);
      const crossed = steps[8].after;
      expect(new Set([1, 3, 4, 5, 7].map((d) => crossed.sides[crossed.facing][d])).size).toBe(1);
    }
  });
});

describe("FTO", () => {
  test("has the right pieces, and turns move whole layers", () => {
    expect(FTO_STICKERS).toHaveLength(72);
    for (const f of FTO_FACES) {
      expect(ftoIsSolved(ftoApply(ftoSolved(), f))).toBe(false);
      expect(ftoIsSolved(ftoApply(ftoSolved(), `${f} ${f} ${f}`))).toBe(true);
      const g = FTO_OPPOSITE[f];
      expect(ftoApply(ftoSolved(), `${f} ${g}`)).toEqual(ftoApply(ftoSolved(), `${g} ${f}`));
    }
  });

  test("U turns clockwise from above: what was on B goes to R", () => {
    const s = ftoApply(ftoSolved(), "U");
    const count = (face: number, color: number) => s.slice(face * 9, face * 9 + 9).filter((c) => c === color).length;
    const at = (f: string) => FTO_FACES.indexOf(f as (typeof FTO_FACES)[number]);
    expect(count(at("R"), at("B"))).toBe(5);
    expect(count(at("L"), at("R"))).toBe(5);
    expect(count(at("B"), at("L"))).toBe(5);
    expect(count(at("D"), at("D"))).toBe(9);
  });

  test("triples keep colours in two groups of four faces", () => {
    // Centres never leave their group: U, F's opposite… a face and its non-neighbours.
    let s = ftoSolved();
    for (let i = 0; i < 20; i++) s = ftoApply(s, ftoScramble(seeded(i)));
    const group = (f: number) => (["U", "F", "BR", "BL"].includes(FTO_FACES[f]) ? 0 : 1);
    FTO_STICKERS.forEach((st, i) => {
      if (st.kind === "center") expect(group(s[i])).toBe(group(FTO_FACES.indexOf(st.face)));
    });
  });
});

describe("events", () => {
  test("every event scrambles, and blind ones parse with their hold", () => {
    const random = seeded(11);
    for (const e of EVENT_IDS) {
      const s = eventScramble(e, random);
      expect(s.length).toBeGreaterThan(10);
      if (EVENTS[e].blind) expect(scrambledNetN(s, Number(EVENTS[e].puzzle[0]))).not.toBeNull();
    }
    expect(eventScramble("3x3-fm", random)).toMatch(/^R' U' F .* R' U' F$/);
  });

  test("blind holds cover all 24", () => {
    const random = seeded(5);
    for (const puzzle of ["3x3", "5x5"] as const) {
      const n = Number(puzzle[0]);
      const mid = (n * n - 1) / 2;
      const seen = new Set<string>();
      for (let i = 0; i < 600; i++) {
        const s = applyMoves(solvedState(n), orientationTurns(puzzle, random), n);
        seen.add([0, 1, 2, 3, 4, 5].map((f) => s[f * n * n + mid]).join(""));
      }
      expect(seen.size).toBe(24);
    }
  });

  test("multi-blind ranks like the WCA", () => {
    const min = 60000;
    expect(multiRank(5, 5, 40 * min)).toBeLessThan(multiRank(5, 6, 10 * min));
    expect(multiRank(5, 6, 30 * min)).toBeLessThan(multiRank(5, 6, 31 * min));
    expect(multiRank(4, 4, 30 * min)).toBeLessThan(multiRank(5, 6, 30 * min));
    expect(multiCounts(1, 2)).toBe(false);
    expect(multiCounts(2, 4)).toBe(true);
    expect(multiCounts(2, 5)).toBe(false);
    expect(multiLimitMs(3)).toBe(30 * min);
    expect(multiLimitMs(20)).toBe(60 * min);
  });
});
