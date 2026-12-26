import { describe, expect, test } from "bun:test";
import { ALGS, F2L_SLOT_ALGS } from "@/data/algs";
import { applyAlg, normalizeOrientation, solvedCube, type Face } from "../cube";
import { invertAlg, tokens } from "../notation";
import { encodeMoves, type TimedMove } from "../smartcube/moves";
import { crossDone, crossDown } from "../smartcube/splits";
import type { Solve } from "../solves";
import { baselineFrom } from "./baseline";
import { optimalCross } from "./cross";
import { pairOptions } from "./f2l-case";
import { crossFacesFor, reviewSolve, type ReviewContext } from "./review";

const ctx: ReviewContext = { baseline: null, progress: {}, drillLog: [], crossFaces: ["D"] };

/**
 * A solve held yellow up, green front (the yellow cross is D, so cube frame
 * and hold agree). Parts are turned 150 ms apart; `pauses` adds time before a
 * turn (index in the whole solution). The scramble is the solution undone.
 */
function solveOf(parts: string[], pauses: Record<number, number> = {}, gap = 150): Solve {
  const turns = parts.flatMap(tokens);
  let t = 0;
  const moves: TimedMove[] = turns.map((move, i) => {
    if (i > 0) t += gap + (pauses[i] ?? 0);
    return { move, t };
  });
  return { id: "s", ms: t + 100, penalty: "none", scramble: invertAlg(turns.join(" ")), at: 0, session: "x", moves: encodeMoves(moves) };
}

const CROSS = "F R D' L2";
const PAIRS = ["U R U' R'", "U' L' U L", "U R' U' R", "U2 L U L'"];
const SUNE = "R U R' U R U2 R'";
const TPERM = "R U R' U' R' F R2 U' R' U' R U R' F'";

describe("optimal cross", () => {
  test("solves the cross on every colour in the fewest turns", () => {
    const state = applyAlg(solvedCube(), "R U F' D2 L B' U2 R' F D L2 B U'");
    for (const f of ["U", "D", "F", "B", "R", "L"] as Face[]) {
      const { length, solution } = optimalCross(state, f);
      expect(length).toBeLessThanOrEqual(8);
      expect(tokens(solution).length).toBe(length);
      expect(crossDone(applyAlg(crossDown(state, f), solution), "D")).toBe(true);
    }
  });

  test("a solved cross is zero turns", () => {
    expect(optimalCross(applyAlg(solvedCube(), "R U R' U'"), "D").length).toBe(0);
    expect(optimalCross(applyAlg(solvedCube(), "F2"), "D").length).toBe(1);
  });
});

describe("pair options", () => {
  test("finds every F2L case in every slot after any top turn", () => {
    for (const c of [...ALGS.filter((a) => a.set === "F2L"), ...F2L_SLOT_ALGS])
      for (const auf of ["", "U", "U2", "U'"]) {
        const state = normalizeOrientation(applyAlg(solvedCube(), invertAlg(`${auf} ${c.algs[0]}`)));
        const hit = pairOptions(state).find((o) => o.slot === (c.slot ?? "FR"));
        expect(hit?.caseId).toBe(c.id);
        expect(normalizeOrientation(applyAlg(state, hit!.alg)).length).toBe(54);
      }
  });

  test("counts the shortest way", () => {
    const [hit] = pairOptions(applyAlg(solvedCube(), "R U' R'"));
    expect(hit).toMatchObject({ slot: "FR", htm: 3 });
  });
});

describe("review", () => {
  test("a clean solve has no pauses, two-looks or wasted turns", () => {
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, SUNE, TPERM]), ctx)!;
    expect(review.cross).toBe("D");
    expect(review.steps.map((s) => s.label)).toEqual(["Cross", "Pair 1", "Pair 2", "Pair 3", "Pair 4", "OLL", "PLL"]);
    expect(review.steps[5].caseId).toMatch(/^oll-/);
    expect(review.steps[6].caseId).toBe("pll-t");
    const kinds = review.findings.map((f) => f.kind);
    for (const k of ["pause", "two-look", "auf", "wasted-turns", "cross-long"]) expect(kinds).not.toContain(k);
  });

  test("a long cross is compared with the shortest", () => {
    const review = reviewSolve(solveOf(["R U R' U' R U R' U' R U R' U'", CROSS, ...PAIRS, SUNE, TPERM]), ctx)!;
    const f = review.findings.find((x) => x.kind === "cross-long");
    expect(f).toBeDefined();
    expect(f!.turn).toBe(0);
  });

  test("a stop inside a pair is a pause, at the turn after it", () => {
    const at = tokens(CROSS).length + tokens(PAIRS[0]).length + 2;
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, SUNE, TPERM], { [at]: 1500 }), ctx)!;
    const f = review.findings.find((x) => x.kind === "pause");
    expect(f).toMatchObject({ turn: at, title: expect.stringContaining("pair 2") });
    expect(f!.lostMs).toBeGreaterThan(1000);
  });

  test("an OLL done as two algs with a stop between is two-look", () => {
    const first = "F R U R' U' F'";
    const at = [CROSS, ...PAIRS, first].flatMap(tokens).length;
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, first, SUNE, TPERM], { [at]: 900 }), ctx)!;
    const f = review.findings.find((x) => x.kind === "two-look");
    expect(f).toMatchObject({ turn: at, action: { kind: "learn" } });
    expect(review.findings.some((x) => x.kind === "pause" && x.step === 5)).toBe(false);
  });

  test("turning the top back and forth before PLL is flagged", () => {
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, SUNE, `U U' U2 ${TPERM}`]), ctx)!;
    const kinds = review.findings.map((f) => f.kind);
    expect(kinds).toContain("auf");
    expect(kinds).not.toContain("wasted-turns");
  });

  test("an OLL done as two algs without a stop is two-look too", () => {
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, "F R U R' U' F'", SUNE, TPERM]), ctx)!;
    expect(review.findings.some((x) => x.kind === "two-look")).toBe(true);
  });

  test("findings come most time lost first", () => {
    const at = tokens(CROSS).length + 2;
    const review = reviewSolve(solveOf(["R U R' U' R U R' U'", CROSS, ...PAIRS, SUNE, `U U' ${TPERM}`], { [at]: 2000 }), ctx)!;
    const lost = review.findings.map((f) => f.lostMs);
    expect(lost).toEqual([...lost].sort((a, b) => b - a));
  });

  test("a slow look against your usual is flagged", () => {
    const solves = Array.from({ length: 6 }, (_, i) => ({ ...solveOf([CROSS, ...PAIRS, SUNE, TPERM]), id: `b${i}`, at: i }));
    const baseline = baselineFrom(solves)!;
    expect(baseline.count).toBe(6);
    const at = tokens(CROSS).length + tokens(PAIRS[0]).length;
    const review = reviewSolve(solveOf([CROSS, ...PAIRS, SUNE, TPERM], { [at]: 1200 }), { ...ctx, baseline })!;
    expect(review.findings.find((f) => f.kind === "pair-look")).toMatchObject({ turn: at });
  });

  test("cross colours by neutrality", () => {
    expect(crossFacesFor("fixed", "U")).toEqual(["U"]);
    expect(crossFacesFor("dual", "U")).toEqual(["U", "D"]);
    expect(crossFacesFor("full", "U")).toHaveLength(6);
  });
});
