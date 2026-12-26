/**
 * Finds the algorithms for the sets that have no openly licensed bank, and
 * writes them to `src/data/event-algs.json`:
 *
 * - 2x2 CLL, EG-1 and EG-2, pyraminx L4E, skewb corners and last five centres:
 *   every case is listed, then every short solution, from exact tables.
 * - FTO last three triples, corners then centres: every case, solved by
 *   joining two turn sequences that agree on the rest of the puzzle. Centres
 *   stop at three out: every other arrangement is two of those in a row.
 * - Blind: commutators and conjugates, the way people build them, so each one
 *   can be read as `[setup: [A, B]]`.
 *
 * Shorter isn't always faster, so solutions are ranked by how easily they turn
 * (`COST`). Everything is checked again by the test suite.
 *
 *   bun scripts/find-algs.ts [set...]   (all sets take under a minute)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CORNER_SLOTS, EDGE_SLOTS, SPEFFZ } from "../src/lib/blind";
import { ALGS } from "../src/data/algs";
import { fitAlg, type CaseLike } from "../src/lib/cases";
import { pyraminxCore, skewbCore, twoByTwo } from "../src/lib/event-scramble";
import { FTO_L3T, FTO_STICKERS, FTO_TURNS, ftoSolved } from "../src/lib/fto";
import { invertAlg, simplifyAlg, splitMoves } from "../src/lib/notation";
import { applyMoves, FACES, identityState, slot, type Face } from "../src/lib/nxn";
import { oneHandCost, suitsOneHand } from "../src/lib/one-handed";
import { ALL_SETS, type AlgSet } from "../src/lib/puzzles";
import { SKEWB_FACES, skewbApply, skewbCornersSolved, skewbLayerSolved, skewbSolved } from "../src/lib/skewb";
import { allSolutions, type SmallPuzzle } from "../src/lib/small-solver";

type Case = { id: string; set: AlgSet; name: string; group: string; algs: string[]; how?: string };

const OUT = join(import.meta.dir, "..", "src", "data", "event-algs.json");
const OH_OUT = join(import.meta.dir, "..", "src", "data", "oh-algs.json");
// What an earlier run added, so this one doesn't count it as the bank's own.
const OH_FOUND = new Set(Object.values(existsSync(OH_OUT) ? (JSON.parse(readFileSync(OH_OUT, "utf8")) as Record<string, string[]>) : {}).flat());
const KEEP = 4;

// How hard each turn is; a half turn or a third the other way costs a little more.
const COST: Record<string, Record<string, number>> = {
  cube: { R: 1, U: 1, L: 1.2, D: 1.2, F: 1.5, B: 2.4, M: 1.2, E: 2, S: 1.9, u: 1.4, d: 1.4, l: 1.3, r: 1.1 },
  thirds: { R: 1, L: 1, U: 1, B: 1.5, F: 1.4, D: 1.9, BR: 1.7, BL: 1.7 },
};
const costOf = (alg: string, kind: "cube" | "thirds") =>
  splitMoves(alg).reduce((sum, m) => {
    const base = m.replace(/['2]/g, "").replace(/^\d/, "").replace(/w$/, "");
    return sum + (COST[kind][base] ?? 2) + (m.includes("2") ? 0.4 : 0) + (/^\d/.test(m) ? 0.2 : 0);
  }, 0);

/** Pick a case's algorithms from candidates for any of its angles: the easiest is the reference, the rest are fitted to it. */
function choose(c: Omit<CaseLike, "algs">, candidates: string[], kind: "cube" | "thirds"): string[] {
  const ranked = [...new Set(candidates)].sort((a, b) => costOf(a, kind) - costOf(b, kind) || a.localeCompare(b));
  const algs = [ranked[0]];
  for (const alg of ranked.slice(1, 60)) {
    if (algs.length >= KEEP) break;
    const fitted = fitAlg({ ...c, algs }, alg);
    // A turn before an alternative is fine, but not ones that need the bottom turned as well.
    if (fitted && !/D/.test(fitted.replace(alg, "")) && !algs.includes(fitted)) algs.push(fitted);
  }
  return algs;
}

// ---------------------------------------------------------------------------
// 2x2, pyraminx, skewb: exact tables

/** Where each sticker is after `alg`, for the exact solver (`at[sticker]` = slot). */
const invertPerm = (state: ArrayLike<number>) => {
  const at = Array(state.length).fill(0);
  for (let i = 0; i < state.length; i++) at[state[i]] = i;
  return at as number[];
};

const ROTATIONS = ["", "y", "y2", "y'"].flatMap((y) => ["", "x", "x2", "x'", "z", "z'"].map((r) => `${r} ${y}`.trim()));
const AUF = ["", "U", "U2", "U'"];
const BOTH = AUF.flatMap((u) => AUF.map((d) => `${u} ${d.replace("U", "D")}`.trim()));

function twoByTwoSets(): Case[] {
  const p = twoByTwo();
  const down = slot(2, "D", 1, 0); // the back-left-down corner, which R, U and F never move
  /** A 2x2 state with the corner that never moves put back home. */
  const settle = (alg: string): number[] => {
    for (const r of ROTATIONS) {
      const s = applyMoves(identityState(2), `${alg} ${r}`, 2);
      if (s[down] === down && s[slot(2, "B", 1, 1)] === slot(2, "B", 1, 1)) return invertPerm(s);
    }
    throw new Error(`Can't settle ${alg}`);
  };
  const orient = [
    { name: "Sune", alg: "R U R' U R U2 R'" },
    { name: "Antisune", alg: "R U2 R' U' R U' R'" },
    { name: "H", alg: "R2 U2 R U2 R2" },
    { name: "Pi", alg: "R U2 R2 U' R2 U' R2 U2 R" },
    { name: "U", alg: "F R U R' U' F'" },
    { name: "T", alg: "R U R' U' R' F R F'" },
    { name: "L", alg: "F R U' R' U' R U R' F'" },
  ];
  const upFaces = (at: number[]) => {
    // Which top-layer slots show the top colour: the orientation, whatever the permutation.
    const s = invertPerm(at);
    return Array.from({ length: 24 }, (_, i) => (Math.floor(s[i] / 4) === FACES.indexOf("U") ? 1 : 0)).join("");
  };
  const swaps: { set: AlgSet; tag: string; bottom: string }[] = [
    { set: "2x2-CLL", tag: "cll", bottom: "" },
    { set: "2x2-EG1", tag: "eg1", bottom: "R2 U' R2 U2 F2 U' R2" },
    { set: "2x2-EG2", tag: "eg2", bottom: "R2 F2 R2" },
  ];
  // Top-layer permutations and twists that keep the bottom: closed under these two and turns of the top.
  const gens = ["U", "R U R' U R U2 R'", "R U2 R' U' R U2 L' U R' U' L"];
  const top = new Map<string, string>([[settle("").join(), ""]]);
  for (const [, word] of top) for (const g of gens) {
    const next = `${word} ${g}`.trim();
    const k = settle(next).join();
    if (!top.has(k)) top.set(k, next);
  }
  if (top.size !== 648) throw new Error(`Expected 4! x 27 top layers, got ${top.size}`);
  const orientationOf = new Map<string, string>();
  for (const o of orient) for (const u of AUF) for (const v of BOTH) orientationOf.set(upFaces(settle(`${v} ${invertAlg(o.alg)} ${u}`)), o.name);

  return swaps.flatMap(({ set, tag, bottom }) => {
    const seen = new Set<string>();
    const found: { group: string; algs: string[] }[] = [];
    for (const word of top.values()) {
      const base = `${bottom} ${word}`.trim();
      if (seen.has(settle(base).join())) continue;
      const members = new Map<string, number[]>();
      for (const a of BOTH) for (const b of BOTH) {
        const at = settle(`${a} ${base} ${b}`);
        members.set(at.join(), at);
      }
      for (const k of members.keys()) seen.add(k);
      const group = orientationOf.get(upFaces(settle(base)));
      if (!group) continue; // the top is already one colour: that's PBL
      const candidates: string[] = [];
      for (let length = 7; candidates.length < 12; length++) for (const at of members.values()) candidates.push(...allSolutions(p, at, length).map((a) => a.join(" ")));
      found.push({ group, algs: choose({ set, group }, candidates, "cube") });
    }
    return number(found, set, `2x2-${tag}`, orient.map((o) => o.name), (g, n) => `${g} ${n}`);
  });
}

/** Ids and names: cases by group, the easiest first. */
function number(found: { group: string; algs: string[] }[], set: AlgSet, prefix: string, groups: string[], name: (group: string, n: number) => string, kind: "cube" | "thirds" = "cube"): Case[] {
  return groups.flatMap((group) =>
    found
      .filter((f) => f.group === group)
      .sort((a, b) => costOf(a.algs[0], kind) - costOf(b.algs[0], kind) || a.algs[0].localeCompare(b.algs[0]))
      .map((f, i) => ({ id: `${prefix}-${group.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${i + 1}`, set, name: name(group, i + 1), group, algs: f.algs })),
  );
}

/** The exact solver's view of a state reached by turns in thirds: follow every sticker. */
const track = (p: SmallPuzzle, names: string[]) => {
  let at = Array.from({ length: p.size }, (_, i) => i);
  for (const name of names) {
    const t = p.turns.find((u) => u.name === name)!;
    at = at.map((s) => t.perm[s]);
  }
  return at;
};

function pyraminxSet(): Case[] {
  const p = pyraminxCore();
  const edges = pyraEdges();
  const home = Array.from({ length: p.size }, (_, i) => i);
  const permOf = (name: string) => p.turns.find((t) => t.name === name)!.perm;
  /** A state (`at[sticker]` = slot) with the top turned before and after it happened. */
  const turned = (at: number[], before: string, after: string) => {
    const a = before ? at.map((_, s) => at[permOf(before)[s]]) : at;
    return after ? a.map((s) => permOf(after)[s]) : a;
  };
  const seen = new Set<string>();
  const found: { group: string; algs: string[] }[] = [];
  // Every even arrangement of the four edges, with an even number of them flipped.
  for (const perm of permutations([0, 1, 2, 3]).filter(even)) for (let flips = 0; flips < 16; flips++) {
    if ([0, 1, 2, 3].filter((i) => flips & (1 << i)).length % 2) continue;
    const at = [...home];
    perm.forEach((to, from) => {
      const flip = (flips >> from) & 1;
      at[edges[from][0]] = edges[to][flip];
      at[edges[from][1]] = edges[to][1 - flip];
    });
    if (seen.has(at.join())) continue;
    const members = new Map<string, number[]>();
    for (const a of ["", "U", "U'"]) for (const b of ["", "U", "U'"]) {
      const m = turned(at, a, b);
      members.set(m.join(), m);
    }
    for (const k of members.keys()) seen.add(k);
    if (members.has(home.join())) continue;
    const [front, other] = edges[3];
    const group = at[front] === front ? "Last three edges" : at[front] === other ? "Front edge flipped" : "Front edge on top";
    const candidates: string[] = [];
    for (let length = 6; candidates.length < 12; length++) for (const m of members.values()) candidates.push(...allSolutions(p, m, length).map((a) => a.join(" ")));
    found.push({ group, algs: choose({ set: "pyra-L4E", group }, candidates, "thirds") });
  }
  return number(found, "pyra-L4E", "pyra-l4e", ["Last three edges", "Front edge on top", "Front edge flipped"], (g, n) => `${g} ${n}`, "thirds");
}

/** The four edges of L4E as sticker pairs: the three on top, then the bottom front one. */
function pyraEdges(): [number, number][] {
  const p = pyraminxCore();
  const by = new Map<string, number[]>();
  for (let i = 0; i < p.size; i++) {
    // An edge moves under exactly two corners' turns; a centre or tip under one.
    const moved = ["U", "L", "R", "B"].filter((n) => p.turns.find((t) => t.name === n)!.perm[i] !== i).join("");
    if (moved.length === 2) by.set(moved, [...(by.get(moved) ?? []), i]);
  }
  return ["UL", "UR", "UB", "LR"].map((k) => by.get(k) as [number, number]);
}

function permutations<T>(xs: T[]): T[][] {
  return xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}
const even = (p: number[]) => p.reduce((n, x, i) => n + p.slice(i + 1).filter((y) => y < x).length, 0) % 2 === 0;

/** The four edges of L4E as sticker pairs: the three on top, then the bottom front one. */
function PYRA_EDGE_PAIRS(): [number, number][] {
  const p = pyraminxCore();
  // An edge's two stickers move under exactly the same turns; centres and tips are left out by their own patterns.
  const by = new Map<string, number[]>();
  for (let i = 0; i < p.size; i++) {
    const moved = ["U", "L", "R", "B"].filter((n) => p.turns.find((t) => t.name === n)!.perm[i] !== i).join("");
    if (moved.length === 2) by.set(moved, [...(by.get(moved) ?? []), i]);
  }
  const pairs = ["UL", "UR", "UB", "LR"].map((k) => by.get(k) as [number, number]);
  if (pairs.some((x) => x?.length !== 2)) throw new Error("Couldn't find the pyraminx edges");
  return pairs;
}

function skewbSets(): Case[] {
  const p = skewbCore();
  const start = skewbSolved();
  const names = p.turns.map((t) => t.name);
  const cornerKey = (s: Uint8Array) => Array.from(s, (c, i) => (i % 5 ? c : 9)).join("");
  // Every arrangement of the corners, with the fewest turns to it.
  const corner = new Map<string, { dist: number; s: Uint8Array }>([[cornerKey(start), { dist: 0, s: start }]]);
  for (const [, { dist, s }] of corner) for (const n of names) {
    const t = skewbApply(s, n);
    if (!corner.has(cornerKey(t))) corner.set(cornerKey(t), { dist: dist + 1, s: t });
  }
  if (corner.size !== 8748) throw new Error(`Expected 8748 corner states, got ${corner.size}`);
  /** Turns that solve these corners, at most `length` of them, wherever the centres go. */
  const cornerSolutions = (s: Uint8Array, length: number): string[] => {
    const out: string[] = [];
    const go = (s: Uint8Array, word: string[], left: number) => {
      if (corner.get(cornerKey(s))!.dist > left) return;
      if (!left) return void out.push(word.join(" "));
      for (const n of names) if (word.at(-1)?.[0] !== n[0]) go(skewbApply(s, n), [...word, n], left - 1);
    };
    for (let l = 1; l <= length; l++) go(s, [], l);
    return out;
  };
  // A case seen from any side is the same case.
  const Y = ["", "y", "y2", "y'"];
  const canon = (s: Uint8Array, centres: boolean) => Y.map((y) => recolour(skewbApply(s, y), centres)).sort()[0];
  const cornerCases = new Map<string, string[]>();
  for (const { s } of corner.values()) {
    if (skewbCornersSolved(s) || !bottomCorners(s)) continue;
    // Solving from here has to start with the bottom centre home, so keep the turns that would have left it there.
    const algs = cornerSolutions(s, 8).filter((a) => skewbLayerSolved(skewbApply(start, invertAlg(a, "thirds"))));
    const k = canon(s, false);
    cornerCases.set(k, [...(cornerCases.get(k) ?? []), ...algs]);
  }
  const corners = [...cornerCases.values()].map((algs) => ({ group: "Last corners", algs: choose({ set: "skewb-corners", group: "Last corners" }, algs, "thirds") }));

  // Centre cases: any even arrangement of the five centres that aren't on the bottom.
  const slots = (["U", "F", "R", "B", "L"] as Face[]).map((f) => SKEWB_FACES.indexOf(f) * 5);
  const centres: { group: string; algs: string[] }[] = [];
  const seen = new Set<string>();
  for (const perm of permutations([0, 1, 2, 3, 4]).filter(even)) {
    const state = Uint8Array.from(start);
    perm.forEach((to, from) => (state[slots[to]] = start[slots[from]]));
    const k = canon(state, true);
    if (seen.has(k) || perm.every((x, i) => x === i)) continue;
    seen.add(k);
    const candidates: string[] = [];
    for (let y = 0; y < 4; y++) {
      const side = (i: number) => (i === 0 ? 0 : 1 + ((i - 1 + y) % 4));
      const at = Array.from({ length: p.size }, (_, i) => i);
      perm.forEach((to, from) => (at[slots[side(from)]] = slots[side(to)]));
      for (let length = 8, got = 0; got < 6 && length <= 11; length++) {
        const algs = allSolutions(p, at, length).map((a) => a.join(" "));
        got = algs.length;
        candidates.push(...algs);
      }
    }
    const group = { "3": "Three centres", "22": "Two swaps", "5": "Five centres" }[cycleType(perm)]!;
    centres.push({ group, algs: choose({ set: "skewb-L5C", group }, candidates, "thirds") });
  }
  return [
    ...number(corners, "skewb-corners", "skewb-corners", ["Last corners"], (_, n) => `Corners ${n}`, "thirds"),
    ...number(centres, "skewb-L5C", "skewb-l5c", ["Two swaps", "Three centres", "Five centres"], (g, n) => `${g} ${n}`, "thirds"),
  ];
}

const SIDES = (["F", "R", "B", "L"] as Face[]).map((f) => SKEWB_FACES.indexOf(f) * 5);
const DOWN = SKEWB_FACES.indexOf("D") * 5;
const bottomCorners = (s: Uint8Array) => [1, 2, 3, 4].every((i) => s[DOWN + i] === s[DOWN + 1]) && SIDES.every((f) => s[f + 3] === s[f + 4]);

/** A state with its colours renamed after the solved bottom layer, so turning the whole puzzle doesn't change it. */
function recolour(s: Uint8Array, centres: boolean): string {
  const names = new Map<number, number>();
  for (const i of [DOWN + 1, ...SIDES.map((f) => f + 3)]) names.set(s[i], names.size);
  return Array.from(s, (c, i) => (i % 5 || centres ? (names.get(c) ?? 5) : 9)).join("");
}

function cycleType(perm: number[]): string {
  const seen = new Set<number>();
  const out: number[] = [];
  perm.forEach((_, i) => {
    let n = 0;
    for (let j = i; !seen.has(j); j = perm[j]) {
      seen.add(j);
      n++;
    }
    if (n > 1) out.push(n);
  });
  return out.sort().join("");
}

// ---------------------------------------------------------------------------
// FTO: last three triples

function ftoSets(): Case[] {
  const solved = ftoSolved();
  const size = solved.length;
  const { corners, centers } = FTO_L3T;
  if (corners.length !== 12 || centers.length !== 6) throw new Error("The last three triples should be 12 corner stickers and 6 centres");
  const free = [...corners, ...centers];
  const isFree = new Set(free);
  const perms = new Map<string, Int32Array>();
  for (const [f, perm] of Object.entries(FTO_TURNS)) {
    perms.set(f, perm);
    perms.set(`${f}'`, perm.map((x) => perm[x]));
  }
  // Two sequences that send everything outside the triples to the same places differ only in the triples, so one and
  // then the other undone is an algorithm for them. Centres of one colour are alike; everything else counts by sticker.
  const label = Uint8Array.from(solved, (c, i) => (isFree.has(i) ? 255 : FTO_STICKERS[i].kind === "center" ? 200 + c : i));
  const keyOf = (state: Uint8Array) => free.map((i) => state[i]).join("");
  const solvedKey = keyOf(solved);
  const cornersOf = (key: string) => key.slice(0, 12);
  /** Algorithms for each arrangement of the triples, a few of the easiest. */
  const bank = new Map<string, Map<string, number>>();
  const add = (key: string, alg: string) => {
    const cost = costOf(alg, "thirds");
    const algs = bank.get(key) ?? new Map<string, number>();
    bank.set(key, algs);
    algs.set(alg, cost);
    if (algs.size > 6) algs.delete([...algs].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  };
  type Word = { moves: string[]; at: Uint8Array };
  const sets = [
    ...["RL", "RB", "RF", "LF", "LB"].map((s) => ["U", ...s]),
    ["U", "R", "BR"], ["U", "L", "BL"], ["U", "B", "BR"], ["U", "B", "BL"], ["U", "F", "BR"], ["U", "F", "BL"], ["R", "L", "B"], ["R", "F", "BR"], ["U", "BR", "BL"], ["U", "R", "BL"],
  ];
  for (const gens of sets) {
    const names = gens.flatMap((g) => [g, `${g}'`]);
    const face = (w: Word) => w.moves.at(-1)?.replace("'", "");
    const buckets = new Map<string, Word[]>();
    let level: Word[] = [{ moves: [], at: Uint8Array.from({ length: size }, (_, i) => i) }];
    for (let depth = 0; ; depth++) {
      for (const w of level) {
        const seen = new Uint8Array(size);
        for (let i = 0; i < size; i++) seen[w.at[i]] = label[i];
        const k = String.fromCharCode(...seen);
        const b = buckets.get(k);
        if (b) b.push(w);
        else buckets.set(k, [w]);
      }
      if (depth === 7) break;
      level = level.flatMap((w) => names.filter((n) => face(w) !== n.replace("'", "")).map((n) => ({ moves: [...w.moves, n], at: w.at.map((x) => perms.get(n)![x]) })));
    }
    for (const bucket of buckets.values()) for (const p of bucket) for (const q of bucket) {
      if (p === q || (q.moves.length && p.moves.length && face(q) === face(p))) continue;
      const back = new Uint8Array(size);
      for (let i = 0; i < size; i++) back[p.at[i]] = i;
      const key = keyOf(Uint8Array.from({ length: size }, (_, i) => solved[back[q.at[i]]]));
      if (key !== solvedKey) add(key, `${q.moves.join(" ")} ${invertAlg(p.moves.join(" "), "thirds")}`.trim());
    }
  }

  // Centre cycles from other places: an algorithm found above that moves just three centres also solves the cases
  // that up to two setup moves bring to it.
  const names = [...perms.keys()];
  const other = (n: string) => (n.endsWith("'") ? n.slice(0, -1) : `${n}'`);
  const walk = (moves: string[]) => moves.reduce((at, m) => at.map((x) => perms.get(m)![x]), Uint8Array.from({ length: size }, (_, i) => i));
  const cycles = [...bank].filter(([k]) => cornersOf(k) === cornersOf(solvedKey)).flatMap(([, algs]) =>
    [...algs.keys()].flatMap((alg) => {
      const moves = splitMoves(alg);
      const at = walk(moves);
      const from = Array.from(at.keys()).filter((i) => at[i] !== i);
      return from.length === 3 ? [{ moves, from, to: from.map((i) => at[i]) }] : [];
    }),
  );
  const setups = [[] as string[], ...names.map((n) => [n]), ...names.flatMap((n) => names.filter((m) => m.replace("'", "") !== n.replace("'", "")).map((m) => [n, m]))];
  const isCentre = new Set(centers);
  for (const setup of setups) {
    const undo = [...setup].reverse().map(other);
    const home = walk(undo);
    for (const c of cycles) {
      if (!c.from.every((i) => isCentre.has(home[i]))) continue;
      const state = Uint8Array.from(solved);
      // The case is the cycle undone: what the algorithm sends to a slot starts where it came from.
      c.from.forEach((i, j) => (state[home[i]] = solved[home[c.to[j]]]));
      const alg = simplifyAlg([...setup, ...c.moves, ...undo].join(" "), "thirds");
      if (keyOf(state) !== solvedKey) add(keyOf(state), alg);
    }
  }

  // Turning the top, making the case and turning back shows the same case a third of the way round.
  const U = perms.get("U")!;
  const stateOf = (key: string) => {
    const s = Uint8Array.from(solved);
    free.forEach((slot, i) => (s[slot] = Number(key[i])));
    return s;
  };
  const rotate = (key: string) => {
    const s = stateOf(key);
    const t = new Uint8Array(size);
    for (let i = 0; i < size; i++) t[U[i]] = s[i];
    // The sides' colours moved round with it: name each after the side it is on now.
    const rename = Uint8Array.from({ length: 8 }, (_, i) => i);
    for (let i = 0; i < size; i++) if (FTO_STICKERS[i].kind === "edge" && U[i] !== i) rename[t[i]] = solved[i];
    // F, BR and BL show only on the corners, and go round the same way.
    for (const i of corners) if (["F", "BR", "BL"].includes(FTO_STICKERS[i].face)) rename[solved[i]] = solved[U[i]];
    return free.map((i) => rename[t[i]]).join("");
  };
  const angles = (key: string) => [key, rotate(key), rotate(rotate(key))];

  // Centres: all 90 arrangements of two each of three colours.
  const colours = centers.map((i) => solved[i]);
  const arrangements = new Set(permutations(colours).map((c) => cornersOf(solvedKey) + c.join("")));
  if (arrangements.size !== 90) throw new Error(`Expected 90 arrangements of the centres, got ${arrangements.size}`);
  // Two or three centres out is one algorithm. Everything else is two of them in a row, which is how you'd solve it;
  // check that, rather than list twenty-move algorithms nobody would learn.
  const moved = (k: string) => [...k.slice(12)].filter((c, i) => Number(c) !== colours[i]).length;
  const run = (from: string, alg: string) => keyOf(splitMoves(alg).reduce((s, m) => s.map((_, i) => s[inverseOf(perms.get(m)!)[i]]), stateOf(from)));
  const singles = [...arrangements].filter((k) => k !== solvedKey && moved(k) <= 3);
  if (singles.some((k) => !bank.has(k))) throw new Error("A two or three centre case has no algorithm");
  const one = singles.map((k) => [...bank.get(k)!.keys()][0]);
  for (const k of arrangements) if (moved(k) > 3 && !one.some((a) => singles.includes(run(k, a)))) throw new Error(`${k} takes more than two algorithms`);
  const group = (list: Iterable<string>, set: AlgSet, name: (key: string) => string, part: (key: string) => string) => {
    const done = new Set<string>();
    const found: { group: string; algs: string[] }[] = [];
    for (const key of list) {
      if (done.has(part(key))) continue;
      const same = angles(key).map(part);
      same.forEach((k) => done.add(k));
      const candidates = [...bank].filter(([k]) => same.includes(part(k))).flatMap(([, algs]) => [...algs.keys()]);
      if (!candidates.length) throw new Error(`No algorithm for ${set} ${key}`);
      found.push({ group: name(key), algs: choose({ set, group: name(key) }, candidates, "thirds") });
    }
    return found;
  };
  const cornerHome = cornersOf(solvedKey);
  const cornerKeys = [...bank.keys()].filter((k) => cornersOf(k) !== cornerHome);
  // Three corners in an even order, an even number flipped: twelve arrangements.
  const seen = new Set(cornerKeys.map(cornersOf));
  if (seen.size !== 11) throw new Error(`Expected 11 unsolved corner arrangements, got ${seen.size}`);
  const pieces = [0, 1, 2].map((c) => corners.filter((i) => sameCorner(i, corners.filter((j) => FTO_STICKERS[j].face === "U")[c])));
  const placed = (k: string) => pieces.every((slots) => {
    const at = (i: number) => Number(k[corners.indexOf(i)]);
    return slots.map(at).sort().join() === slots.map((i) => solved[i]).sort().join();
  });
  const cornerCases = group(cornerKeys, "fto-corners", (k) => (placed(k) ? "Corners flipped" : "Corners cycle"), cornersOf);
  const centreCases = group(singles, "fto-centers", (k) => (moved(k) === 2 ? "Two centres out" : "Three centres out"), (k) => k);
  return [
    ...number(cornerCases, "fto-corners", "fto", ["Corners flipped", "Corners cycle"], (g, n) => `${g} ${n}`, "thirds"),
    ...number(centreCases, "fto-centers", "fto", ["Two centres out", "Three centres out"], (g, n) => `${g} ${n}`, "thirds"),
  ];
}

const inverses = new Map<Int32Array, Int32Array>();
function inverseOf(perm: Int32Array): Int32Array {
  let inv = inverses.get(perm);
  if (!inv) {
    inv = new Int32Array(perm.length);
    perm.forEach((to, from) => (inv![to] = from));
    inverses.set(perm, inv);
  }
  return inv;
}

/** Stickers of one FTO corner move under exactly the same turns. */
const sameCorner = (a: number, b: number) => Object.values(FTO_TURNS).every((t) => (t[a] === a) === (t[b] === b));

// ---------------------------------------------------------------------------
// Blind

type Perm = Int32Array; // perm[sticker's slot] = the slot it goes to

/** Slots by name: the sticker's face, then the piece's other faces, as in `blind.ts`; big-cube pieces by row and column. */
function cubePieces(n: number) {
  const id = identityState(n);
  const cache = new Map<string, Perm>();
  /** Where every sticker goes under an algorithm. */
  const permOf = (alg: string): Perm => {
    let p = cache.get(alg);
    if (!p) {
      p = new Int32Array(id.length);
      applyMoves(id, alg, n).forEach((sticker, at) => (p![sticker] = at));
      cache.set(alg, p);
    }
    return p;
  };
  const run = (moves: string[]): Perm => moves.reduce((at, m) => at.map((x) => permOf(m)[x]), Int32Array.from(id));
  return { size: id.length, permOf, run };
}

const undoMove = (m: string) => (m.endsWith("'") ? m.slice(0, -1) : m.endsWith("2") ? m : `${m}'`);
const undoAll = (moves: string[]) => [...moves].reverse().map(undoMove);
const layerOf = (m: string) => m.replace(/['2]$/, "");
const withSuffixes = (bases: string[]) => bases.flatMap((b) => [b, `${b}'`, `${b}2`]);

/** 3x3 sticker slots by `blind.ts` name ("UBR": the U sticker of that corner). */
function slots3(): Map<string, number> {
  const { size, permOf } = cubePieces(3);
  const faceOf = (i: number) => FACES[Math.floor(i / 9)];
  const layers = (i: number) => FACES.filter((f) => permOf(f)[i] !== i || i === slot(3, f, 1, 1)).join("");
  const out = new Map<string, number>();
  for (const name of [...EDGE_SLOTS, ...CORNER_SLOTS]) {
    const want = FACES.filter((f) => name.includes(f)).join("");
    const at = Array.from({ length: size }, (_, i) => i).find((i) => faceOf(i) === name[0] && layers(i) === want);
    if (at === undefined) throw new Error(`No sticker ${name}`);
    out.set(name, at);
  }
  return out;
}

type Cycle = { a: number; b: number; c: number; setup: string[]; x: string[]; y: string[] };

/**
 * Every commutator [X, Y] whose effect is one cycle of three pieces, where X
 * is an insert (A B A') and Y a single turn, or the other way round, as a
 * cycle of slots: what's at `a` goes to `b`, `b` to `c`, `c` to `a`.
 */
function commutators(n: number, moves: string[], stickersPerPiece: number): Cycle[] {
  const { run } = cubePieces(n);
  const out: Cycle[] = [];
  const inserts = moves.flatMap((a) => moves.filter((b) => layerOf(a) !== layerOf(b)).map((b) => [a, b, undoMove(a)]));
  for (const insert of inserts) {
    const there = run(insert);
    const back = run(undoAll(insert));
    for (const z of moves) {
      const p = run([z]);
      const q = run([undoMove(z)]);
      for (const [x, y, px, py, pxi, pyi] of [
        [insert, [z], there, p, back, q],
        [[z], insert, p, there, q, back],
      ] as const) {
        let moved = 0;
        let first = -1;
        const total = (i: number) => pyi[pxi[py[px[i]]]];
        for (let i = 0; i < px.length && moved <= 3 * stickersPerPiece; i++)
          if (total(i) !== i) {
            moved++;
            if (first < 0) first = i;
          }
        if (moved !== 3 * stickersPerPiece) continue;
        // One cycle for each sticker of the piece; following the first sticker names them all.
        for (let i = first, seen = new Set<number>(); i < px.length; i++) {
          if (seen.has(i) || total(i) === i) continue;
          const b = total(i);
          const c = total(b);
          if (total(c) !== i) break;
          [i, b, c].forEach((s) => seen.add(s));
          out.push({ a: i, b, c, setup: [], x: [...x], y: [...y] });
        }
      }
    }
  }
  return out;
}

const writeOut = (c: Pick<Cycle, "setup" | "x" | "y">) => simplifyAlg([...c.setup, ...c.x, ...c.y, ...undoAll(c.x), ...undoAll(c.y), ...undoAll(c.setup)].join(" "));
const explain = (c: Pick<Cycle, "setup" | "x" | "y">) => `${c.setup.length ? `[${c.setup.join(" ")}: ` : ""}[${c.x.join(" ")}, ${c.y.join(" ")}]${c.setup.length ? "]" : ""}`;

/** The easiest few ways to make each cycle that starts at `buffer`, by the two slots it visits. */
function cyclesFrom(n: number, buffer: number, base: Cycle[], setupMoves: string[], wanted: Set<string> = new Set()): Map<string, { alg: string; how: string; cost: number }[]> {
  const { run } = cubePieces(n);
  const longer = (list: string[][]) => list.flatMap((s) => setupMoves.filter((m) => !s.length || layerOf(s.at(-1)!) !== layerOf(m)).map((m) => [...s, m]));
  const one = longer([[]]);
  const two = longer(one);
  const out = new Map<string, { alg: string; how: string; cost: number }[]>();
  // Cycles by each slot they pass, so a setup only looks at those the buffer reaches.
  const by = new Map<number, [number, number, Cycle][]>();
  for (const c of base) for (const [a, b, d] of [[c.a, c.b, c.c], [c.b, c.c, c.a], [c.c, c.a, c.b]]) by.set(a, [...(by.get(a) ?? []), [b, d, c]]);
  const look = (setup: string[], only?: Set<string>) => {
    const to = run(setup);
    const from = run(undoAll(setup));
    for (const [b, d, c] of by.get(to[buffer]) ?? []) {
      const key = `${from[b]},${from[d]}`;
      if (only && !only.has(key)) continue;
      const made = { setup, x: c.x, y: c.y };
      const alg = writeOut(made);
      const list = out.get(key) ?? [];
      if (list.some((x) => x.alg === alg)) continue;
      list.push({ alg, how: explain(made), cost: costOf(alg, "cube") });
      list.sort((p, q) => p.cost - q.cost);
      out.set(key, list.slice(0, 3));
    }
  };
  for (const setup of [[], ...one, ...two]) look(setup);
  // Three setup moves only for the few cycles nothing shorter reaches.
  const missing = new Set([...wanted].filter((k) => !out.has(k)));
  if (missing.size) for (const setup of longer(two)) look(setup, missing);
  return out;
}

const FACE_MOVES = withSuffixes(["U", "D", "R", "L", "F", "B"]);
const letterOf = (name: string) => SPEFFZ[(name.length === 2 ? EDGE_SLOTS : CORNER_SLOTS).indexOf(name)];
const sameSpot = (a: string, b: string) => [...a].sort().join() === [...b].sort().join();

function threeStyle(kind: "corners" | "edges", buffer: string): Case[] {
  const at = slots3();
  const names = kind === "corners" ? CORNER_SLOTS : EDGE_SLOTS;
  const moves = kind === "corners" ? FACE_MOVES : [...FACE_MOVES, ...withSuffixes(["M", "E", "S"])];
  // An edge cycle's slices put the centres back, so a clean cycle is six stickers for edges and nine for corners.
  const targets = names.filter((n) => !sameSpot(n, buffer));
  const wanted = new Set(targets.flatMap((a) => targets.filter((b) => !sameSpot(a, b)).map((b) => `${at.get(a)},${at.get(b)}`)));
  const found = cyclesFrom(3, at.get(buffer)!, commutators(3, moves, kind === "corners" ? 3 : 2), moves, wanted);
  return targets.flatMap((one) =>
    targets.filter((two) => !sameSpot(one, two)).map((two): Case => {
      const ways = found.get(`${at.get(one)},${at.get(two)}`);
      if (!ways) throw new Error(`No commutator for ${buffer} ${one} ${two}`);
      return {
        id: `3bld-${kind}-${one.toLowerCase()}-${two.toLowerCase()}`,
        set: kind === "corners" ? "3bld-corners" : "3bld-edges",
        name: `${letterOf(one)}${letterOf(two)} (${one} ${two})`,
        group: `First target ${letterOf(one)} (${one})`,
        algs: ways.map((w) => w.alg),
        how: ways[0].how,
      };
    }),
  );
}

/**
 * One target at a time: a fixed `core` swaps the buffer with a helper spot
 * (and does something constant besides), so a target is brought to the helper
 * spot, swapped and taken back. `keep` lists the slots the setup may not
 * touch.
 *
 * Searched backwards from the helper spot, following just those pieces: where
 * a sequence takes the helper's sticker is a target its inverse brings there,
 * so one search finds the shortest setups for every target.
 */
function singleSetups(n: number, helper: number, keep: number[], moves: string[], longest: number): Map<number, string[][]> {
  const { permOf } = cubePieces(n);
  const turns = moves.map((m) => ({ m, layer: layerOf(m), perm: permOf(m) }));
  type Node = { at: number[]; words: string[][] };
  const out = new Map<number, string[][]>();
  const key = (at: number[]) => at.reduce((k, x) => k + String.fromCharCode(x), "");
  const home = [helper, ...keep];
  const seen = new Set([key(home)]);
  let level: Node[] = [{ at: home, words: [[]] }];
  for (let d = 0; d <= longest; d++) {
    for (const s of level) if (!out.has(s.at[0]) && s.at.every((x, i) => !i || x === home[i])) out.set(s.at[0], s.words.map(undoAll));
    if (d === longest) break;
    const next = new Map<string, Node>();
    for (const s of level) for (const { m, layer, perm } of turns) {
      const words = s.words.filter((w) => !w.length || layerOf(w.at(-1)!) !== layer);
      if (!words.length) continue;
      const at = s.at.map((x) => perm[x]);
      const k = key(at);
      if (seen.has(k)) continue;
      const node = next.get(k);
      // A few ways to each state are enough to choose from.
      if (!node) next.set(k, { at, words: words.map((w) => [...w, m]) });
      else if (node.words.length < 6) node.words.push(...words.map((w) => [...w, m]));
    }
    next.forEach((_, k) => seen.add(k));
    level = [...next.values()];
  }
  return out;
}

const conjugate = (setup: string[], core: string[]) => simplifyAlg([...setup, ...core, ...undoAll(setup)].join(" "));
const setupText = (setup: string[], core: string) => (setup.length ? `[${setup.join(" ")}: ${core}]` : core);

/** Sort a target's setups by ease and turn them into its algorithms. */
function byEase(setups: string[][], core: string[], coreName: string): { algs: string[]; how: string } {
  const ranked = setups.map((s) => ({ s, alg: conjugate(s, core) })).sort((a, b) => costOf(a.alg, "cube") - costOf(b.alg, "cube") || a.alg.localeCompare(b.alg));
  return { algs: [...new Set(ranked.map((r) => r.alg))].slice(0, 3), how: setupText(splitMoves(simplifyAlg(ranked[0].s.join(" "))), coreName) };
}

const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'".split(" ");
const Y_CORE = "R U' R' U' R U R' F' R U R' U' R' F R".split(" ");

function oldPochmann(): Case[] {
  const at = slots3();
  const { run } = cubePieces(3);
  const make = (kind: "corners" | "edges", buffer: string, core: string[], coreName: string, moves: string[], keepNames: string[], names: string[]): Case[] => {
    const helper = run(core)[at.get(buffer)!];
    const all = singleSetups(3, helper, [buffer, ...keepNames].map((k) => at.get(k)!), moves, 4);
    return names.filter((t) => !sameSpot(t, buffer)).map((t): Case => {
      const setups = all.get(at.get(t)!);
      if (!setups) throw new Error(`No setup for ${t}`);
      return {
        id: `3bld-op-${kind}-${t.toLowerCase()}`,
        set: kind === "corners" ? "3bld-OP-corners" : "3bld-OP-edges",
        name: `${letterOf(t)} (${t})`,
        group: `${{ U: "Top", L: "Left", F: "Front", R: "Right", B: "Back", D: "Bottom" }[t[0]]} stickers`,
        ...byEase(setups, core, coreName),
      };
    });
  };
  return [
    ...make("corners", "UBL", Y_CORE, "Y", withSuffixes(["R", "D", "F"]), ["UB", "UL"], CORNER_SLOTS),
    ...make("edges", "UR", T_PERM, "T", withSuffixes(["L", "D", "Lw", "Dw"]), ["UFR", "UBR"], EDGE_SLOTS),
  ];
}

/**
 * Single targets whose core is a slice or layer turned halfway. Some, like a
 * target in the same slice as the core, have no short setup; there, a three-piece cycle
 * (buffer, target, helper) with the core undone after it does the same job.
 */
function halfTurnSet(o: { n: number; set: AlgSet; prefix: string; buffer: number; core: string; moves: string[]; targets: { slot: number; name: string; letter?: string }[]; longest: number; keep: number[]; cycles: () => ReturnType<typeof cyclesFrom> }): Case[] {
  const { run } = cubePieces(o.n);
  const core = run([o.core]);
  const helper = core[o.buffer];
  const all = singleSetups(o.n, helper, o.keep, o.moves, o.longest);
  let cycles: ReturnType<typeof cyclesFrom> | null = null;
  return o.targets.map((t): Case => {
    const title = t.letter ? `${t.letter} (${t.name})` : t.name;
    const id = `${o.prefix}-${t.name.toLowerCase()}`;
    if (t.slot === helper) return { id, set: o.set, name: title, group: "No setup", algs: [o.core], how: o.core };
    const setups = all.get(t.slot);
    if (setups) return { id, set: o.set, name: title, group: `${setups[0].length} setup ${setups[0].length === 1 ? "move" : "moves"}`, ...byEase(setups, [o.core], o.core) };
    cycles ??= o.cycles();
    const ways = cycles.get(`${t.slot},${helper}`);
    if (!ways) throw new Error(`No algorithm for ${o.set} ${t.name}`);
    return { id, set: o.set, name: title, group: "Special targets", algs: ways.map((w) => simplifyAlg(`${w.alg} ${o.core}`)), how: `${ways[0].how} ${o.core}` };
  });
}

function m2(): Case[] {
  const at = slots3();
  const slices = [...FACE_MOVES, ...withSuffixes(["M", "E", "S"])];
  return halfTurnSet({
    n: 3,
    set: "3bld-M2",
    prefix: "3bld-m2",
    buffer: at.get("DF")!,
    core: "M2",
    moves: FACE_MOVES,
    targets: EDGE_SLOTS.filter((t) => !sameSpot(t, "DF")).map((name) => ({ name, slot: at.get(name)!, letter: letterOf(name) })),
    longest: 5,
    keep: ["DF", "UF", "DB"].map((k) => at.get(k)!),
    cycles: () => cyclesFrom(3, at.get("DF")!, commutators(3, slices, 2), slices),
  });
}

/** A big-cube sticker's name: its face, and the faces it's nearest to in lower case ("UBr", "Fdl"). */
function bigName(n: number, i: number): string {
  const f = FACES[Math.floor(i / (n * n))];
  const r = Math.floor((i % (n * n)) / n);
  const c = i % n;
  const near: Record<Face, [Face, Face, Face, Face]> = { U: ["B", "F", "L", "R"], D: ["F", "B", "L", "R"], F: ["U", "D", "L", "R"], B: ["U", "D", "R", "L"], R: ["U", "D", "F", "B"], L: ["U", "D", "B", "F"] };
  const [top, bottom, left, right] = near[f];
  const mid = (n - 1) / 2;
  const row = r === mid ? "" : r < mid ? top : bottom;
  const col = c === mid ? "" : c < mid ? left : right;
  // On an edge, that neighbour is part of the piece's name; the side it sits toward comes after.
  if (r === 0 || r === n - 1) return `${f}${row}${col.toLowerCase()}`;
  if (c === 0 || c === n - 1) return `${f}${col}${row.toLowerCase()}`;
  return `${f}${row.toLowerCase()}${col.toLowerCase()}`;
}

/** Every slot a sticker can reach by turning. */
function orbit(n: number, from: number, moves: string[]): number[] {
  const { permOf } = cubePieces(n);
  const seen = new Set([from]);
  for (const s of seen) for (const m of moves) seen.add(permOf(m)[s]);
  return [...seen].sort((a, b) => a - b);
}

function bigBlind(n: 4 | 5): Case[] {
  const inner = ["R", "L", "U", "D", "F", "B"].map((f) => `2${f}`);
  const all = withSuffixes(["R", "L", "U", "D", "F", "B", ...inner]);
  const faceOf = (i: number) => FACES[Math.floor(i / (n * n))];
  const tag = `${n}bld`;
  // Wings: the buffer is DFr, and 2R2 swaps it with UBr.
  const buffer = slot(n, "D", 0, n - 2);
  const { run } = cubePieces(n);
  const inSlice = [buffer, slot(n, "U", 0, n - 2), slot(n, "U", n - 1, n - 2), slot(n, "D", n - 1, n - 2)];
  // The slice's centres have to be back too when it turns, or each target would leave them somewhere else and an even
  // number of targets wouldn't cancel. Following one sticker of a wing is enough: the other rides along.
  const sliceCentres = (["U", "D", "F", "B"] as Face[]).flatMap((f) => Array.from({ length: n - 2 }, (_, k) => slot(n, f, k + 1, f === "B" ? 1 : n - 2)));
  const wings = halfTurnSet({
    n,
    set: `${n}bld-wings` as AlgSet,
    prefix: `${tag}-wing`,
    buffer,
    core: "2R2",
    moves: withSuffixes(["R", "L", "U", "D", "F", "B", "2L", "2U", "2D"]),
    targets: orbit(n, buffer, all).filter((s) => s !== buffer).map((s) => ({ slot: s, name: bigName(n, s) })),
    longest: 4,
    keep: [...inSlice.filter((s) => s !== run(["2R2"])[buffer]), ...sliceCentres],
    cycles: () => cyclesFrom(n, buffer, commutators(n, all, 2), all),
  });
  // T-centres sit in the middle slices, so the 5x5 turns those too.
  const layers = all;
  const centres = (set: AlgSet, prefix: string, r: number, c: number, all = layers): Case[] => {
    const from = slot(n, "U", r, c);
    const core = run(["U2"]);
    const helper = core[from];
    // Everything else U2 moves has to be where it was; its own centres only by colour.
    const watched = Array.from({ length: core.length }, (_, i) => i).filter((i) => core[i] !== i && i !== helper && i !== from);
    const targets = orbit(n, from, all).filter((s) => faceOf(s) !== "U");
    const ways = new Map<number, string[][]>();
    const tryOne = (setup: string[]) => {
      const p = run(setup);
      const target = p.indexOf(helper);
      if (p[from] !== from || faceOf(target) === "U") return;
      if (!watched.every((i) => p[i] === i || (faceOf(i) === "U" && faceOf(p[i]) === "U"))) return;
      ways.set(target, [...(ways.get(target) ?? []), setup]);
    };
    for (const a of all) for (const b of all) if (layerOf(a) !== layerOf(b)) tryOne([a, b, undoMove(a)]);
    // Targets those miss come within reach after a turn that leaves the top alone.
    const near = new Map([...ways].map(([t, list]) => [t, list.slice(0, 6)]));
    for (const m of all) {
      const p = run([m]);
      if (p[from] !== from || p[helper] !== helper || watched.some((i) => p[i] !== i)) continue;
      for (const t of targets) if (!near.has(t)) for (const s of near.get(p[t]) ?? []) tryOne([m, ...s]);
    }
    // The bottom face has no setup like that. A clean cycle (buffer, target, helper) with U2 after it does the same.
    let cycles: ReturnType<typeof cyclesFrom> | null = null;
    return targets.map((t): Case => {
      const name = bigName(n, t);
      const c = { id: `${prefix}-${name.toLowerCase()}`, set, name, group: `${{ F: "Front", R: "Right", B: "Back", L: "Left", D: "Bottom", U: "Top" }[faceOf(t)]} face` };
      const setups = ways.get(t);
      if (setups) return { ...c, ...byEase(setups, ["U2"], "U2") };
      cycles ??= cyclesFrom(n, from, commutators(n, all, 1), all);
      const found = cycles.get(`${t},${helper}`);
      if (!found) throw new Error(`No algorithm for ${set} ${name}`);
      return { ...c, algs: found.map((w) => simplifyAlg(`${w.alg} U2`)), how: `${found[0].how} U2` };
    });
  };
  if (n === 4) return [...wings, ...centres("4bld-centers", "4bld-center", 1, 1)];
  return [...wings, ...centres("5bld-x-centers", "5bld-x-center", 1, 1), ...centres("5bld-t-centers", "5bld-t-center", 1, 2, [...all, ...withSuffixes(["3R", "3U", "3F"])])];
}

/**
 * What an odd number of edge targets and an odd number of corner targets leave
 * between them, and the algorithms that clear it. With Old Pochmann the T
 * perms leave the UFR and UBR corners swapped, and the corners' algorithm is
 * about to leave UB and UL swapped. With M2 the middle slice is left halfway.
 */
function parity(): Case[] {
  const at = slots3();
  const { run } = cubePieces(3);
  const swapped = (alg: string, pairs: [string, string][]) => {
    const p = run(splitMoves(alg));
    const want = new Map(pairs.flatMap(([a, b]) => [[at.get(a)!, at.get(b)!], [at.get(b)!, at.get(a)!]]));
    // Both stickers of an edge and all three of a corner follow the one named.
    return p.filter((to, i) => to !== i).length === 10 && [...want].every(([a, b]) => p[a] === b);
  };
  const pll = ALGS.filter((a) => a.set === "PLL").flatMap((a) => a.algs);
  const turned = pll.flatMap((a) => AUF.flatMap((u) => AUF.map((v) => simplifyAlg(`${u} ${a} ${v}`))));
  const op = turned.filter((a) => swapped(a, [["UFR", "UBR"], ["UB", "UL"]])).sort((a, b) => costOf(a, "cube") - costOf(b, "cube"));
  if (!op.length) throw new Error("No parity algorithm for Old Pochmann");
  const group = "After an odd number of targets";
  return [
    { id: "3bld-parity-op", set: "3bld-parity", name: "Old Pochmann edges and corners", group, algs: [...new Set(op)].slice(0, 4) },
    { id: "3bld-parity-m2", set: "3bld-parity", name: "M2 edges, Old Pochmann corners", group, algs: ["D' L2 D M2 D' L2 D"], how: "[D' L2 D: M2]" },
  ];
}

// ---------------------------------------------------------------------------
// One-handed

/** Two-generator PLLs that are standard one-handed. Any the bank already has are skipped; all are checked like the rest. */
const OH_KNOWN: Record<string, string[]> = {
  "pll-ua": ["R U' R U R U R U' R' U' R2", "R U R' U R' U' R2 U' R' U R' U R"],
  "pll-ub": ["R2 U R U R' U' R' U' R' U R'", "R' U R' U' R' U' R' U R U R2"],
  "pll-h": ["R2 U2 R U2 R2 U2 R2 U2 R U2 R2"],
  "pll-z": ["R' U' R U' R U R U' R' U R U R2 U' R'"],
};

/** One-handed algorithms for OLLs whose bank has none: turns of R, r, U and F that keep the first two layers. */
function oneHanded(): Case[] {
  const { size, permOf } = cubePieces(3);
  const wanted = ALGS.filter((a) => a.set === "OLL" && !a.algs.some((x) => suitsOneHand(x) && !OH_FOUND.has(x)));
  // The last layer's stickers may go anywhere in it; the rest, centres included, must come home.
  const top = Array.from({ length: size }, (_, i) => permOf("U")[i] !== i || i === slot(3, "U", 1, 1));
  const isTop = (i: number) => top[i] && i !== slot(3, "U", 1, 1);
  const turns = withSuffixes(["R", "U", "F", "r"]).map((m) => ({ m, perm: permOf(m) }));
  type Word = { moves: string[]; at: Uint8Array };
  const buckets = new Map<string, Word[]>();
  let level: Word[] = [{ moves: [], at: Uint8Array.from({ length: size }, (_, i) => i) }];
  for (let depth = 0; ; depth++) {
    for (const w of level) {
      let k = "";
      for (let i = 0; i < size; i++) if (!isTop(i)) k += String.fromCharCode(w.at[i]);
      const b = buckets.get(k);
      if (b) b.push(w);
      else buckets.set(k, [w]);
    }
    if (depth === 5) break;
    level = level.flatMap((w) => turns.filter((t) => !w.moves.length || layerOf(w.moves.at(-1)!) !== layerOf(t.m)).map((t) => ({ moves: [...w.moves, t.m], at: w.at.map((x) => t.perm[x]) })));
  }
  const found = new Map<string, Map<string, number>>();
  const tried = new Map<string, string[]>();
  for (const bucket of buckets.values()) for (const p of bucket) for (const q of bucket) {
    if (p === q || q.moves.length < p.moves.length) continue;
    const alg = simplifyAlg(`${q.moves.join(" ")} ${invertAlg(p.moves.join(" "))}`);
    if (!alg || splitMoves(alg).length < 6 || !suitsOneHand(alg)) continue;
    // What the top looks like when this alg is undone names the case.
    const back = new Uint8Array(size);
    for (let i = 0; i < size; i++) back[p.at[i]] = i;
    let look = "";
    for (let i = 0; i < size; i++) if (isTop(i)) look += Math.floor(back[q.at[i]] / 9) === 0 ? 1 : 0;
    if (!tried.has(look)) tried.set(look, wanted.filter((a) => fitAlg(a, alg)).map((a) => a.id));
    for (const id of tried.get(look)!) found.set(id, (found.get(id) ?? new Map()).set(alg, oneHandCost(alg)));
  }
  const cases = wanted.flatMap((a) => {
    const algs = [...(found.get(a.id) ?? [])].sort((x, y) => x[1] - y[1]).slice(0, 30).map(([alg]) => fitAlg(a, alg)!);
    return algs.length ? [{ id: a.id, algs: [...new Set(algs)].slice(0, 2) }] : [];
  });
  const known = Object.entries(OH_KNOWN).flatMap(([id, algs]) => {
    const a = ALGS.find((x) => x.id === id)!;
    const own = a.algs.filter((x) => !OH_FOUND.has(x));
    const fitted = algs.map((x) => fitAlg(a, x)).filter((x): x is string => !!x && !own.includes(x));
    return fitted.length ? [{ id, algs: [...new Set(fitted)] }] : [];
  });
  return [...cases, ...known] as Case[];
}

const JOBS: Record<string, () => Case[]> = {
  "2x2": twoByTwoSets,
  pyraminx: pyraminxSet,
  skewb: skewbSets,
  fto: ftoSets,
  "3bld-corners": () => threeStyle("corners", "UFR"),
  "3bld-edges": () => threeStyle("edges", "UF"),
  "3bld-targets": () => [...oldPochmann(), ...m2(), ...parity()],
  "4bld": () => bigBlind(4),
  "5bld": () => bigBlind(5),
  oh: oneHanded,
};

const args = process.argv.slice(2);
if (args[0] === "--job") {
  // A child process: one job, printed.
  process.stdout.write(JSON.stringify(JOBS[args[1]]()));
} else {
  const names = Object.keys(JOBS).filter((n) => !args.length || args.includes(n));
  // The jobs don't depend on each other, so they run side by side.
  const results = await Promise.all(
    names.map(async (name) => {
      const t = performance.now();
      const child = Bun.spawn(["bun", import.meta.path, "--job", name], { stdout: "pipe", stderr: "inherit" });
      const text = await new Response(child.stdout).text();
      if ((await child.exited) !== 0) throw new Error(`${name} failed`);
      const cases = JSON.parse(text) as Case[];
      console.log(`${name}: ${cases.length} cases in ${((performance.now() - t) / 1000).toFixed(1)} s`);
      return cases;
    }),
  );
  const made = results.filter((_, i) => names[i] !== "oh").flat();
  if (names.includes("oh")) {
    const extra = Object.fromEntries(results[names.indexOf("oh")].map((c) => [c.id, c.algs]));
    writeFileSync(OH_OUT, `${JSON.stringify(extra, null, 1)}\n`);
  }
  const replaced = new Set(made.map((c) => c.set));
  // Sets not asked for keep what they have, in the usual order.
  const kept: Case[] = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as Case[]).filter((c) => !replaced.has(c.set)) : [];
  const all = [...kept, ...made].sort((a, b) => ALL_SETS.indexOf(a.set) - ALL_SETS.indexOf(b.set));
  writeFileSync(OUT, `[\n${all.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
}
