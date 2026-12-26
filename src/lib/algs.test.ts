import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { caseSvg } from "../../scripts/case-svg";
import { ALGS } from "@/data/algs";
import { AUFS, caseState, caseStickers, cubeCaseKey, engineFor, fitAlg, setupWorks, stepDone } from "./cases";
import { CFOP_SETS, isCfopSet, isLastSlotSet } from "./cfop-sets";
import { megaF2LSolved } from "./megaminx";
import { applyMoves, belowTopSolved, FACES, faceStickers, identityState } from "./nxn";
import { netCell } from "./blind";
import { CUBE_SIZE, isBlindPuzzle, notationOf, setsOf } from "./puzzles";
import { ftoApply, ftoSolved, ftoTriplesLeft } from "./fto";
import { skewbCornersSolved, skewbLayerSolved } from "./skewb";
import {
  applyAlg,
  edgesOriented,
  f2lSolved,
  isSolved,
  keepsOrientation,
  normalizeOrientation,
  otherSlotsSolved,
  solvedCube,
  topOriented,
  topCornersSolved,
  topEdgesOriented,
  topStickerMoves,
} from "./cube";
import { faceTurnsOnly, invertAlg, mirrorAlg, parseAlg, simplifyAlg } from "./notation";
import { bestOneHanded } from "./one-handed";
import { blankEntry, mainAlg } from "./progress";
import { makeSetup } from "./setup";
import { shapeKey, sq1CornersPermuted, sq1CubeShape, sq1Oriented, type Sq1State } from "./sq1";

const cases = ALGS.map((a) => [a.id, a] as const);
const cube3 = cases.filter(([, a]) => a.puzzle === "3x3");
const others = cases.filter(([, a]) => a.puzzle !== "3x3");
const alternatives = ALGS.flatMap((a) => a.algs.slice(1).map((alt) => [a.id, alt, a] as const));

describe("notation", () => {
  test("inverts turns and order", () => {
    expect(invertAlg("R U2 r' (x y')")).toBe("y x' r U2 R'");
    expect(invertAlg("Rw U R2'")).toBe("R2 U' Rw'");
  });

  test("merges neighbouring turns", () => {
    expect(simplifyAlg("U U2 R R' F")).toBe("U' F");
    expect(simplifyAlg("R U U' R'")).toBe("");
  });

  test("mirrors left to right", () => {
    expect(mirrorAlg("R U R' U'", "M")).toBe("L' U' L U");
    expect(mirrorAlg("R U R'", "FR")).toBe("F' U' F");
  });

  test("megaminx turns are fifths", () => {
    expect(invertAlg("R2 U2' R'", "megaminx")).toBe("R U2 R2'");
    expect(simplifyAlg("U2 U2", "megaminx")).toBe("U'");
    expect(simplifyAlg("U2 U", "megaminx")).toBe("U2'");
    expect(simplifyAlg("R2 R2'", "megaminx")).toBe("");
    expect(mirrorAlg("R U BR'", "M", "megaminx")).toBe("L' U' BL");
  });

  test("Square-1 turns are twelfths, written the WCA way", () => {
    expect(simplifyAlg("1,0/ -1,0 /", "sq1")).toBe("(1,0) / (-1,0) /");
    expect(invertAlg("(1,0) / (-3,6) /", "sq1")).toBe("/ (3,6) / (-1,0)");
    expect(simplifyAlg("(1,0) (2,-1) / /", "sq1")).toBe("(3,-1)");
    expect(simplifyAlg("/ (6,6) (6,-6) /", "sq1")).toBe("");
    expect(simplifyAlg("(7,-7)", "sq1")).toBe("(-5,5)");
    expect(() => parseAlg("R U /", "sq1")).toThrow();
  });

  test("big-cube moves keep their layers", () => {
    expect(invertAlg("3Rw U2 2R' Lw2")).toBe("Lw2 2R U2 3Rw'");
    expect(mirrorAlg("3Rw 2R' U", "M")).toBe("3Lw' 2L U'");
  });

  test.each(cases)("%s parses and round-trips", (_id, a) => {
    const nt = notationOf(a.set);
    for (const alg of a.algs) {
      expect(() => parseAlg(alg, nt)).not.toThrow();
      expect(invertAlg(invertAlg(alg, nt), nt)).toBe(simplifyAlg(alg, nt));
    }
  });
});

describe("algorithm data", () => {
  test("ids are unique and counts match", () => {
    expect(new Set(ALGS.map((a) => a.id)).size).toBe(ALGS.length);
    expect(ALGS.filter((a) => a.set === "F2L")).toHaveLength(41);
    expect(ALGS.filter((a) => a.set === "OLL")).toHaveLength(57);
    expect(ALGS.filter((a) => a.set === "PLL")).toHaveLength(21);
    for (const [set, count] of Object.entries({ COLL: 40, WV: 54, SV: 54, ZBLL: 493, ZBLS: 302, VHLS: 32, VLS: 216, OLLCP: 331 })) {
      expect(ALGS.filter((a) => a.set === set)).toHaveLength(count);
    }
    expect(ALGS.filter((a) => a.set === "2x2-OLL")).toHaveLength(7);
    expect(ALGS.filter((a) => a.set === "2x2-PBL")).toHaveLength(8);
    // Megaminx cases up to turns of the top: edge flips with an even count, corner
    // twists summing to a whole turn, and the even permutations of five pieces.
    expect(ALGS.filter((a) => a.set === "mega-EO")).toHaveLength(3);
    expect(ALGS.filter((a) => a.set === "mega-CO")).toHaveLength(16);
    expect(ALGS.filter((a) => a.set === "mega-EP")).toHaveLength(3);
    expect(ALGS.filter((a) => a.set === "mega-CP")).toHaveLength(15);
    expect(ALGS.filter((a) => a.set === "sq1-CO")).toHaveLength(7);
    expect(ALGS.filter((a) => a.set === "sq1-EO")).toHaveLength(7);
    // 2x2: each of the seven orientations with six permutations (four for the symmetric H), per bottom layer.
    for (const set of ["2x2-CLL", "2x2-EG1", "2x2-EG2"]) expect(ALGS.filter((a) => a.set === set)).toHaveLength(40);
    // Blind: every pair of targets on different pieces (24 stickers less the buffer's piece), or every single target.
    for (const [set, count] of Object.entries({
      "pyra-L4E": 35, "skewb-corners": 2, "skewb-L5C": 16, "fto-corners": 5, "fto-centers": 12,
      "3bld-corners": 21 * 18, "3bld-edges": 22 * 20, "3bld-OP-corners": 21, "3bld-OP-edges": 22, "3bld-M2": 22, "3bld-parity": 2,
      "4bld-wings": 23, "4bld-centers": 20, "5bld-wings": 23, "5bld-x-centers": 20, "5bld-t-centers": 20,
    })) expect(ALGS.filter((a) => a.set === set)).toHaveLength(count);
    // Corners: solved, adjacent or opposite swap on each layer.
    expect(ALGS.filter((a) => a.set === "sq1-CP")).toHaveLength(8);
    expect(ALGS.filter((a) => a.set === "sq1-EP")).toHaveLength(49);
  });

  test("every case belongs to its puzzle's sets", () => {
    for (const a of ALGS) expect(setsOf(a.puzzle)).toContain(a.set);
  });

  test.each(cube3)("%s: setup then alg solves", (_id, a) => {
    const state = applyAlg(caseStickers(a.algs[0]), a.algs[0]);
    expect(isSolved(normalizeOrientation(state))).toBe(true);
  });

  test.each(others)("%s: the case needs its step, and only touches what the step solves", (_id, a) => {
    const engine = engineFor(a);
    const state = caseState(a);
    expect(stepDone(a, state)).toBe(false);
    expect(stepDone(a, engine.apply(state, a.algs[0]))).toBe(true);
    const n = CUBE_SIZE[a.puzzle];
    if (a.puzzle === "megaminx") expect(megaF2LSolved(state as Uint8Array)).toBe(true);
    else if (a.puzzle === "sq1" && a.set !== "sq1-CS") {
      // Every Square-1 step after cubeshape starts in cube shape, the steps before it done.
      expect(sq1CubeShape(state as Sq1State)).toBe(true);
      if (a.set !== "sq1-CO") expect(sq1Oriented(state as Sq1State, a.set !== "sq1-EO")).toBe(true);
      if (a.set === "sq1-EP" || a.set === "sq1-parity") expect(sq1CornersPermuted(state as Sq1State)).toBe(true);
    }
    else if (a.set === "2x2-OLL") expect(faceStickers(state as Uint8Array, 2, "D").every((c) => c === 1)).toBe(true);
    else if (a.puzzle === "skewb") {
      expect(skewbLayerSolved(state as Uint8Array)).toBe(true);
      if (a.set === "skewb-L5C") expect(skewbCornersSolved(state as Uint8Array)).toBe(true);
    } else if (a.puzzle === "fto") expect(engine.before.some((u) => ftoTriplesLeft(engine.apply(state, u) as Uint8Array, a.set === "fto-corners"))).toBe(true);
    else if (["2x2-CLL", "2x2-EG1", "2x2-EG2"].includes(a.set)) expect(faceStickers(state as Uint8Array, 2, "D").every((c) => c === 1)).toBe(true);
    else if (n && n > 3 && !isBlindPuzzle(a.puzzle) && a.group !== "No parity") expect(belowTopSolved(state as Uint8Array, n)).toBe(true);
  });

  test.each(cube3)("%s: only touches its step", (_id, a) => {
    const state = normalizeOrientation(caseStickers(a.algs[0]));
    if (isLastSlotSet(a.set)) {
      expect(f2lSolved(state)).toBe(false);
      // The other three slots and the cross stay put.
      const others = state.filter((s) => s.pos[1] < 1 && !(s.pos[0] === 1 && s.pos[2] === 1));
      const home = solvedCube();
      expect(others.every((s) => `${home[s.id].pos}${home[s.id].normal}` === `${s.pos}${s.normal}`)).toBe(true);
      return;
    }
    expect(f2lSolved(state)).toBe(true);
    if (isCfopSet(a.set)) {
      if (a.set === "COLL" || a.set === "ZBLL") expect(edgesOriented(state)).toBe(true);
      expect(AUFS.some((auf) => stepDone(a, applyAlg(state, auf)))).toBe(false);
      return;
    }
    if (a.set === "OLL") {
      expect(topOriented(state)).toBe(false);
    } else {
      expect(topOriented(state)).toBe(true);
      expect(topStickerMoves(a.algs[0]).length).toBeGreaterThan(0);
    }
  });

  test.each(cases)("%s: ends in starting orientation", (_id, a) => {
    const engine = engineFor(a);
    for (const alg of a.algs) expect(engine.keepsOrientation(alg)).toBe(true);
    if (a.puzzle === "3x3") for (const alg of a.algs) expect(keepsOrientation(alg)).toBe(true);
  });

  // One cubeshape alg can solve two shapes from different angles, so shapes are compared instead (below).
  test.each([...new Set(ALGS.map((a) => a.set))].filter((s) => s !== "sq1-CS").map((s) => [s]))("%s: no two cases are the same", (set) => {
    const inSet = ALGS.filter((a) => a.set === set);
    if (inSet[0].puzzle === "3x3") {
      const keys = inSet.map(cubeCaseKey);
      expect(new Set(keys).size).toBe(inSet.length);
      return;
    }
    if (isBlindPuzzle(inSet[0].puzzle)) {
      // No turns before or after, so the same case would be the same state.
      expect(new Set(inSet.map((a) => (caseState(a) as Uint8Array).join())).size).toBe(inSet.length);
      return;
    }
    for (const a of inSet)
      for (const b of inSet) if (a !== b && a.group === b.group) expect(fitAlg(a, b.algs[0])).toBeNull();
  });

  test("every Square-1 shape has one cubeshape case", () => {
    const shapes = ALGS.filter((a) => a.set === "sq1-CS").map((a) => shapeKey(caseState(a) as Sq1State));
    expect(new Set(shapes).size).toBe(shapes.length);
    // 170 shapes up to turns of the layers, less the cube itself.
    expect(shapes).toHaveLength(169);
  });

  test.each(alternatives)("%s: alternative %s solves the case as pictured", (_id, alt, a) => {
    const state = engineFor(a).apply(caseState(a), alt);
    expect(stepDone(a, state)).toBe(true);
  });

  test.each(cases)("%s: has a case image, drawn from the current data", (id, a) => {
    const file = `public/cases/${id}.svg`;
    expect(existsSync(file)).toBe(true);
    const drawn = caseSvg(a);
    if (drawn) expect(readFileSync(file, "utf8")).toBe(drawn);
  });

  test.each(cases)("%s: no duplicate algorithms", (_id, a) => {
    expect(new Set(a.algs).size).toBe(a.algs.length);
  });
});

describe("blind", () => {
  // Every single-target alg does the same thing besides its swap, so with the core undone after it only three pieces
  // move: buffer, target and helper. That's what makes an even number of targets cancel.
  const singles = [
    ["3bld-OP-corners", "R U' R' U' R U R' F' R U R' U' R' F R", 9],
    ["3bld-OP-edges", "R U R' U' R' F R2 U' R' U' R U R' F'", 6],
    ["3bld-M2", "M2", 6],
    ["4bld-wings", "2R2", 6],
    ["4bld-centers", "U2", 3],
    ["5bld-wings", "2R2", 6],
    ["5bld-x-centers", "U2", 3],
    ["5bld-t-centers", "U2", 3],
  ] as const;
  test.each(singles)("%s: targets chain cleanly", (set, core, stickers) => {
    for (const a of ALGS.filter((a) => a.set === set)) {
      const n = CUBE_SIZE[a.puzzle]!;
      const face = (i: number) => Math.floor(i / (n * n));
      for (const alg of a.algs) {
        const end = applyMoves(identityState(n), `${alg} ${invertAlg(core)}`, n);
        const moved = [...end.keys()].filter((i) => end[i] !== i);
        // Centres of one colour are alike, so those only count when the colour is wrong.
        const isCentre = (i: number) => [Math.floor((i % (n * n)) / n), i % n].every((x) => x > 0 && x < n - 1);
        const counted = moved.filter((i) => (isCentre(i) ? face(end[i]) !== face(i) : true));
        // The helper itself as the target leaves nothing; a target flipped on the helper's spot moves two pieces; a
        // centre cycle through two spots of the top shows on two.
        if (set.includes("centers")) expect(counted.length).toBe(2);
        else expect([0, (stickers / 3) * 2, stickers]).toContain(counted.length);
      }
    }
  });

  test("big-cube wings: two targets in a row cycle just those, with the slice's own pair trading places on the second", () => {
    for (const n of [4, 5] as const) {
      const wings = ALGS.filter((a) => a.set === `${n}bld-wings`);
      const id = identityState(n);
      const goes = (alg: string, from: number) => applyMoves(id, alg, n).indexOf(from);
      const buffer = FACES.indexOf("D") * n * n + n - 2;
      // Where the buffer goes once the slice is turned back; the helper's own algorithm is just the slice.
      const targetOf = new Map(wings.map((a) => {
        const to = goes(`${a.algs[0]} 2R2`, buffer);
        return [a, to === buffer ? goes("2R2", buffer) : to];
      }));
      const byTarget = new Map([...targetOf].map(([a, t]) => [t, a]));
      const helper = goes("2R2", buffer);
      const trade = new Map(wings.flatMap((a) => {
        const t = targetOf.get(a)!;
        const to = goes("2R2", t);
        return to !== t && t !== helper ? [[t, to] as const] : [];
      }));
      expect([...trade].map(([t]) => byTarget.get(t)!.name).sort()).toEqual(["BDr", "FUr"]);
      for (const a of wings) for (const b of wings) {
        const [one, two] = [targetOf.get(a)!, targetOf.get(b)!];
        if (one === two) continue;
        const second = byTarget.get(trade.get(two) ?? two)!;
        const end = applyMoves(id, `${a.algs[0]} ${second.algs[0]}`, n);
        expect([end[one], end[two], end[buffer]]).toEqual([buffer, one, two]);
        const colour = (i: number) => Math.floor(i / (n * n));
        const isCentre = (i: number) => [Math.floor((i % (n * n)) / n), i % n].every((x) => x > 0 && x < n - 1);
        // Three wings of two stickers; every centre shows its colour.
        expect([...end.keys()].filter((i) => (isCentre(i) ? colour(end[i]) !== colour(i) : end[i] !== i))).toHaveLength(6);
      }
    }
  });

  test("3-style: exactly the buffer and the two named targets cycle, in order", () => {
    const at = (name: string) => {
      const { face, row, col } = netCell(name);
      return FACES.indexOf(face) * 9 + row * 3 + col;
    };
    for (const [set, buffer, stickers] of [["3bld-corners", "UFR", 9], ["3bld-edges", "UF", 6]] as const)
      for (const a of ALGS.filter((a) => a.set === set)) {
        const [, one, two] = /\((\w+) (\w+)\)$/.exec(a.name)!;
        for (const alg of a.algs) {
          const end = applyMoves(identityState(3), alg, 3);
          expect(end[at(one)]).toBe(at(buffer));
          expect(end[at(two)]).toBe(at(one));
          expect(end[at(buffer)]).toBe(at(two));
          expect(end.filter((s, i) => s !== i)).toHaveLength(stickers);
        }
      }
  });

  test("how lines read back to the default algorithm", () => {
    const undo = (alg: string) => invertAlg(alg);
    const cores: Record<string, string> = { Y: singles[0][1], T: singles[1][1] };
    // [S: X] is S X S', [A, B] is A B A' B'.
    const expand = (text: string): string => {
      const t = text.trim();
      if (!t.startsWith("[")) return t.split(" ").map((m) => cores[m] ?? m).join(" ");
      let depth = 0;
      let end = 0;
      let split = -1;
      for (let i = 0; i < t.length; i++) {
        if (t[i] === "[") depth++;
        if (t[i] === "]" && --depth === 0) { end = i; break; }
        if (depth === 1 && split < 0 && (t[i] === ":" || t[i] === ",")) split = i;
      }
      const a = expand(t.slice(1, split));
      const b = expand(t.slice(split + 1, end));
      const inner = t[split] === ":" ? `${a} ${b} ${undo(a)}` : `${a} ${b} ${undo(a)} ${undo(b)}`;
      return `${inner} ${end < t.length - 1 ? expand(t.slice(end + 1)) : ""}`.trim();
    };
    for (const a of ALGS.filter((a) => a.how)) expect(simplifyAlg(expand(a.how!))).toBe(a.algs[0]);
  });
});

test("FTO: any arrangement of the last six centres takes at most two algorithms", () => {
  const algs = ALGS.filter((a) => a.set === "fto-centers").flatMap((a) => ["", "U", "U'"].map((u) => `${u} ${a.algs[0]} ${invertAlg(u, "thirds")}`));
  const seen = new Set([ftoSolved().join("")]);
  for (const a of algs) {
    const one = ftoApply(ftoSolved(), invertAlg(a, "thirds"));
    seen.add(one.join(""));
    for (const b of algs) seen.add(ftoApply(one, invertAlg(b, "thirds")).join(""));
  }
  // Six centres, two each of three colours.
  expect(seen.size).toBe(90);
});

describe("one-handed", () => {
  test("every PLL and all but three OLLs have an algorithm that suits one hand", () => {
    const without = ALGS.filter((a) => (a.set === "OLL" || a.set === "PLL") && !bestOneHanded(a.algs)).map((a) => a.id);
    expect(without).toEqual(["oll-3", "oll-4", "oll-20"]);
  });

  test("the one-handed main is its own choice, and falls back sensibly", () => {
    const t = ALGS.find((a) => a.id === "pll-ub")!;
    const oh = bestOneHanded(t.algs)!;
    const slice = t.algs.find((a) => a.includes("M"))!;
    expect(mainAlg(t, blankEntry())).toBe(t.algs[0]);
    expect(mainAlg(t, blankEntry(), true)).toBe(oh);
    expect(mainAlg(t, { ...blankEntry(), main: slice }, true)).toBe(oh);
    expect(mainAlg(t, { ...blankEntry(), main: slice, mainOh: slice }, true)).toBe(slice);
    expect(mainAlg(t, { ...blankEntry(), mainOh: oh })).toBe(t.algs[0]);
    const none = ALGS.find((a) => a.id === "oll-3")!;
    expect(mainAlg(none, blankEntry(), true)).toBe(none.algs[0]);
  });
});

describe("face turns only", () => {
  const all = ALGS.filter((a) => a.puzzle === "3x3").flatMap((a) => a.algs.map((alg) => [a.id, alg] as const));
  test.each(all)("%s: %s gives the same cube with face turns", (_id, alg) => {
    const faces = faceTurnsOnly(alg);
    expect(parseAlg(faces).every((m) => /^[RLUDFB]$/.test(m.base))).toBe(true);
    expect(applyAlg(solvedCube(), faces)).toEqual(normalizeOrientation(applyAlg(solvedCube(), alg)));
  });

  test("rewrites wide, slice and rotation moves", () => {
    expect(faceTurnsOnly("r U r'")).toBe("L F L'");
    expect(faceTurnsOnly("M2 U M2")).toBe("R2 L2 D R2 L2");
    expect(faceTurnsOnly("R L R'")).toBe("L");
  });
});

describe("drill setups", () => {
  test.each(cases)("%s: setups work with every algorithm", (_id, a) => {
    for (const main of a.algs.slice(0, 4)) {
      const setup = makeSetup(a, main);
      expect(setupWorks(a, setup, main)).toBe(true);
      const moves = parseAlg(setup, notationOf(a.set));
      if (a.puzzle === "3x3" || a.puzzle === "2x2") expect(moves.every((m) => /^[RLUDFB]$/.test(m.base))).toBe(true);
      else expect(moves.every((m) => !/^[xyz]$/.test(m.base))).toBe(true);
    }
  });

  test.each(cube3.filter(([, a]) => a.algs.length > 1))("%s: setup is not the plain inverse of the main", (_id, a) => {
    expect(makeSetup(a, a.algs[0])).not.toBe(faceTurnsOnly(invertAlg(a.algs[0])));
  });
});

describe("custom algorithms", () => {
  test("CFOP checks distinguish orienting, solving corners and solving the whole layer", () => {
    const coll = ALGS.find((a) => a.id === "coll-t-1")!;
    // This OLL finishes the orientation, but leaves the wrong corner permutation.
    const oll = ALGS.filter((a) => a.set === "OLL").flatMap((a) => a.algs)
      .find((alg) => fitAlg({ ...coll, set: "OLL" }, alg) && !fitAlg(coll, alg))!;
    expect(oll).toBeDefined();
    expect(fitAlg(coll, oll)).toBeNull();
    const epll = ALGS.find((a) => a.id === "pll-ua")!.algs[0];
    const residual = applyAlg(solvedCube(), epll);
    expect(stepDone(coll, residual)).toBe(true);
    expect(stepDone({ set: "ZBLL", group: "" }, residual)).toBe(false);
    const sune = applyAlg(solvedCube(), "R U R' U R U2 R'");
    expect(stepDone({ set: "ZBLS", group: "" }, sune)).toBe(true);
    expect(stepDone({ set: "VLS", group: "" }, sune)).toBe(false);
    expect(topEdgesOriented(sune)).toBe(true);
    expect(topCornersSolved(sune)).toBe(false);
  });

  test("each extension has the declared goal, and preserves the other three slots", () => {
    for (const a of ALGS.filter((a) => isCfopSet(a.set))) {
      const state = caseStickers(a.algs[0]);
      expect(otherSlotsSolved(state)).toBe(true);
      const result = applyAlg(state, a.algs[0]);
      expect(f2lSolved(result)).toBe(true);
      expect(stepDone(a, result)).toBe(true);
      const goal = CFOP_SETS[a.set as keyof typeof CFOP_SETS].goal;
      if (goal === "edges") expect(topEdgesOriented(result)).toBe(true);
      if (goal === "corners") expect(topCornersSolved(result)).toBe(true);
    }
  });

  test("WV, SV, VLS and VHLS use their advertised pair configurations", () => {
    const joined = ["R U' R'", "F' U F"];
    const summer = ["R U R'", "F' U' F"];
    for (const a of ALGS.filter((a) => ["WV", "SV", "VLS", "VHLS"].includes(a.set))) {
      const insertions = a.set === "SV" ? summer : a.set === "VHLS" ? [...joined, ...summer] : joined;
      expect(insertions.some((alg) => {
        const fitted = fitAlg({ ...a, set: "F2L" }, alg);
        return fitted && (!["WV", "SV"].includes(a.set) || topEdgesOriented(applyAlg(caseStickers(a.algs[0]), fitted)));
      })).toBe(true);
    }
  });

  test("accepts a valid alg at any angle and rejects others", () => {
    const sune = ALGS.find((a) => a.id === "oll-27")!;
    expect(fitAlg(sune, "U R U R' U R U2 R'")).not.toBeNull();
    expect(fitAlg(sune, "R U R' U'")).toBeNull();
    const t = ALGS.find((a) => a.id === "pll-t")!;
    expect(fitAlg(t, "U2 R U R' U' R' F R2 U' R' U' R U R' F' U2")).not.toBeNull();
    const parity = ALGS.find((a) => a.id === "4x4-oll-parity")!;
    expect(fitAlg(parity, "U Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'")).not.toBeNull();
    expect(fitAlg(parity, "R U R' U'")).toBeNull();
    const megaSune = ALGS.find((a) => a.id === "mega-co-5")!;
    expect(fitAlg(megaSune, "U R U R' U R U2' R'")).not.toBeNull();
    expect(fitAlg(megaSune, "R U R' U R U2 R'")).toBeNull();
    const sq1Opp = ALGS.find((a) => a.id === "sq1-cp-opp-opp")!;
    // A quarter turn of both layers first is the same case seen from another side.
    expect(fitAlg(sq1Opp, "(3,3) / (-3,3) / (3,-3) / (-3,-3)")).not.toBeNull();
    // A slice blocked by a corner never solves anything.
    expect(fitAlg(sq1Opp, "(1,1) / (-3,3) / (3,-3) /")).toBeNull();
  });
});
