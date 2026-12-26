/**
 * Case images for every puzzle but the 3x3 (whose images come from
 * VisualCube), drawn from the simulators so they always match the data. The
 * style follows VisualCube's plan view: the top face from above, a strip of
 * the side stickers around it, grey for stickers that don't matter for the
 * step, and arrows for where pieces go.
 */
import type { Alg } from "../src/data/algs";
import { caseState, engineFor } from "../src/lib/cases";
import { CFOP_SETS, isCfopSet, isLastSlotSet } from "../src/lib/cfop-sets";
import { colorOf, solvedCube, stickerAt, type Sticker as CubeSticker, type Vec } from "../src/lib/cube";
import { megaAround, megaApply, megaIdentity, megaSlot, MEGA_FACES, type MegaFace } from "../src/lib/megaminx";
import { applyMoves, FACES, identityState, slot, solvedState, type Face } from "../src/lib/nxn";
import { CUBE_SIZE, isBlindPuzzle } from "../src/lib/puzzles";
import { FTO_FACES, FTO_L3T, FTO_STICKERS, type FtoFace } from "../src/lib/fto";
import { FTO_SCRAMBLE_COLORS } from "../src/lib/themes";
import { PYRA_FACES, PYRA_NET, PYRA_STICKERS, pyraNetTriangle, type PyraFace } from "../src/lib/pyraminx";
import { SKEWB_FACES, SKEWB_STICKERS } from "../src/lib/skewb";
import { sq1Arrows, sq1Colors, sq1Layer, type Sq1State } from "../src/lib/sq1";

// VisualCube's colours (scheme yrgwob), so these sit well next to the 3x3 images.
const CUBE_COLORS: Record<Face, string> = { U: "#FEFE00", R: "#EE0000", F: "#00D800", D: "#FFFFFF", L: "#FFA100", B: "#0000F2" };
const MEGA_COLORS: Record<MegaFace, string> = {
  U: "#FEFE00",
  F: "#00D800",
  R: "#EE0000",
  L: "#8F3FD6",
  BL: "#FFA100",
  BR: "#1F4FE0",
  DR: "#7FD3FF",
  DL: "#FF7FBF",
  DBL: "#A8E000",
  B: "#F3DDAE",
  DBR: "#006B3C",
  D: "#B5B5B5",
};
const MASK = "#404040";
const BODY = "#000000";
const ARROW = "#333333";

type Pt = [number, number];
type Sticker = { points: Pt[]; fill: string };
type Arrow = { from: Pt; to: Pt; both: boolean };

const fmt = (n: number) => +n.toFixed(4);
const poly = (s: Sticker) =>
  `<polygon fill='${s.fill}' stroke='${BODY}' stroke-width='0.012' stroke-linejoin='round' points='${s.points.map((p) => p.map(fmt).join(",")).join(" ")}'/>`;

/** Shrink a polygon toward its centre so the black body shows between stickers. */
function inset(points: Pt[], amount: number): Pt[] {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  return points.map(([x, y]) => [x + (cx - x) * amount, y + (cy - y) * amount]);
}

const center = (points: Pt[]): Pt => [
  points.reduce((s, p) => s + p[0], 0) / points.length,
  points.reduce((s, p) => s + p[1], 0) / points.length,
];

function arrowSvg({ from, to, both }: Arrow, width = 0.028): string {
  // Stop short of the sticker centres so the heads don't cover them.
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const trim = Math.min(0.09, len * 0.2);
  const a: Pt = [from[0] + ux * trim, from[1] + uy * trim];
  const b: Pt = [to[0] - ux * trim, to[1] - uy * trim];
  const head = (tip: Pt, dir: 1 | -1) => {
    const size = 0.07;
    const bx = tip[0] - ux * size * dir;
    const by = tip[1] - uy * size * dir;
    return `<polygon fill='${ARROW}' points='${[tip, [bx - uy * size * 0.55, by + ux * size * 0.55], [bx + uy * size * 0.55, by - ux * size * 0.55]].map((p) => p.map(fmt).join(",")).join(" ")}'/>`;
  };
  const shaftA: Pt = both ? [a[0] + ux * 0.05, a[1] + uy * 0.05] : a;
  const shaftB: Pt = [b[0] - ux * 0.05, b[1] - uy * 0.05];
  return [
    `<line x1='${fmt(shaftA[0])}' y1='${fmt(shaftA[1])}' x2='${fmt(shaftB[0])}' y2='${fmt(shaftB[1])}' stroke='${ARROW}' stroke-width='${width}' stroke-linecap='round'/>`,
    head(b, 1),
    both ? head(a, -1) : "",
  ].join("");
}

/** Arrows for a list of [from, to] moves, drawing a swap as one double-headed arrow. */
function arrowsFor(moves: [Pt, Pt][]): Arrow[] {
  const key = (p: Pt) => p.map(fmt).join(",");
  const out: Arrow[] = [];
  const done = new Set<string>();
  for (const [from, to] of moves) {
    const k = `${key(from)}>${key(to)}`;
    if (done.has(k)) continue;
    const back = moves.some(([f, t]) => key(f) === key(to) && key(t) === key(from));
    done.add(k);
    if (back) done.add(`${key(to)}>${key(from)}`);
    out.push({ from, to, both: back });
  }
  return out;
}

function svg(viewBox: string, body: string[]): string {
  return `<?xml version='1.0' standalone='no'?>\n<svg version='1.1' xmlns='http://www.w3.org/2000/svg' width='240' height='240' viewBox='${viewBox}'>\n${body.join("\n")}\n</svg>\n`;
}

// ---------------------------------------------------------------------------
// Cubes

type Mask = "top" | "full";

/**
 * The top face of an n-cube from above with the side stickers next to it.
 * `view` turns the cube first (x shows the front face, z2 the bottom), and
 * `mirror` flips left and right, to look at the bottom as if through the cube.
 */
function cubePlan(
  n: number,
  colors: ArrayLike<number>,
  ids: ArrayLike<number> | null,
  { mask, view = "", mirror = false, ox = 0, scale = 1, arrows: withArrows = false }: { mask: Mask; view?: string; mirror?: boolean; ox?: number; scale?: number; arrows?: boolean },
): { body: string[]; points: Map<number, Pt> } {
  const viewed = view ? applyMoves(Uint8Array.from(colors), view, n) : colors;
  // Which original slot each viewed slot shows, to place arrows.
  const slots = view ? applyMoves(identityState(n), view, n) : identityState(n);
  const u = FACES.indexOf("U");
  const fill = (c: number) => (c < FACES.length && (mask === "full" || c === u) ? CUBE_COLORS[FACES[c]] : MASK);
  const cell = 1 / n;
  const X = (x: number) => ox + (mirror ? -x : x) * scale;
  const Y = (y: number) => y * scale;
  const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
    [X(x0), Y(y0)],
    [X(x1), Y(y0)],
    [X(x1), Y(y1)],
    [X(x0), Y(y1)],
  ];
  const stickers: Sticker[] = [];
  const points = new Map<number, Pt>();
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const i = slot(n, "U", r, c);
      const pts = inset(rect(-0.5 + c * cell, -0.5 + r * cell, -0.5 + (c + 1) * cell, -0.5 + (r + 1) * cell), 0.1);
      stickers.push({ points: pts, fill: fill(viewed[i]) });
      points.set(slots[i], center(pts));
    }
  // Side strips: the top row of each side face, drawn just outside the top face's edge.
  const near = 0.54;
  const far = 0.66;
  for (let i = 0; i < n; i++) {
    const a = -0.5 + i * cell;
    const b = a + cell;
    const sides: [Face, Pt[]][] = [
      ["F", rect(a, near, b, far)],
      ["B", rect(-b, -far, -a, -near)],
      ["R", rect(near, -a, far, -b)],
      ["L", rect(-far, a, -near, b)],
    ];
    for (const [face, pts] of sides) stickers.push({ points: inset(pts, 0.12), fill: fill(viewed[slot(n, face, 0, i)]) });
  }
  const body = [`<polygon fill='${BODY}' points='${rect(-0.52, -0.52, 0.52, 0.52).map((p) => p.map(fmt).join(",")).join(" ")}'/>`, ...stickers.map(poly)];
  if (withArrows && ids) {
    // Where each top sticker goes: the corners, and on each edge the first wing that moves.
    const moves: [Pt, Pt][] = [];
    const add = (r: number, c: number) => {
      const from = slot(n, "U", r, c);
      const to = Array.prototype.indexOf.call(ids, from);
      if (to === from || !points.has(to)) return false;
      moves.push([points.get(from)!, points.get(to)!]);
      return true;
    };
    for (const [r, c] of [[0, 0], [0, n - 1], [n - 1, 0], [n - 1, n - 1]]) add(r, c);
    const edges: ((i: number) => [number, number])[] = [(i) => [0, i], (i) => [n - 1, i], (i) => [i, 0], (i) => [i, n - 1]];
    for (const cell of edges) for (let i = 1; i < n - 1; i++) if (add(...cell(i))) break;
    body.push(...arrowsFor(moves).map((a) => arrowSvg(a, 0.028 * scale)));
  }
  return { body, points };
}

/** Does the case show on the top layer? Edge pairing in the middle layer shows from the front instead. */
function touchesTop(n: number, state: Uint8Array): boolean {
  const solved = solvedState(n);
  const top = [...Array(n * n).keys()].map((i) => slot(n, "U", Math.floor(i / n), i % n));
  for (const f of ["F", "R", "B", "L"] as const) for (let c = 0; c < n; c++) top.push(slot(n, f, 0, c));
  return top.some((i) => state[i] !== solved[i]);
}

function cubeCase(alg: Alg): string {
  const n = CUBE_SIZE[alg.puzzle]!;
  const state = caseState(alg) as Uint8Array;
  // Where each sticker goes when the reference algorithm solves the case.
  const ids = applyMoves(identityState(n), alg.algs[0], n);
  const solvesToSolved = engineFor(alg).after.length > 1;
  if (alg.set === "2x2-PBL") {
    // Both layers: the top from above, the bottom as seen through the cube from above.
    const top = cubePlan(n, state, ids, { mask: "full", ox: -0.47, scale: 0.62, arrows: true });
    const bottom = cubePlan(n, state, null, { mask: "full", view: "z2", mirror: true, ox: 0.47, scale: 0.62 });
    const arrows = bottomArrows(n, ids, bottom.points);
    return svg("-0.9 -0.9 1.8 1.8", [...top.body, ...bottom.body, ...arrows]);
  }
  if (alg.set === "2x2-EG1" || alg.set === "2x2-EG2") {
    // The bottom's swap is half the case, so it gets a panel too.
    const top = cubePlan(n, state, null, { mask: "full", ox: -0.47, scale: 0.62 });
    const bottom = cubePlan(n, state, null, { mask: "full", view: "z2", mirror: true, ox: 0.47, scale: 0.62 });
    return svg("-0.9 -0.9 1.8 1.8", [...top.body, ...bottom.body]);
  }
  const mask: Mask = alg.set === "2x2-OLL" || alg.group === "OLL parity" ? "top" : "full";
  const view = touchesTop(n, state) ? "" : "x";
  const plan = cubePlan(n, state, ids, { mask, view, arrows: solvesToSolved && !view && alg.set !== "2x2-CLL" });
  return svg("-0.9 -0.9 1.8 1.8", plan.body);
}

/** Advanced 3x3 cases: mask only what that specific step ignores. */
function cfopCase(alg: Alg): string {
  if (!isCfopSet(alg.set)) throw new Error("Expected CFOP extension");
  const state = caseState(alg) as CubeSticker[];
  const home = solvedCube();
  const goal = CFOP_SETS[alg.set].goal;
  const lastSlot = isLastSlotSet(alg.set);
  const fill = (s: CubeSticker) => {
    const origin = home[s.id];
    const corner = origin.pos.every(Boolean);
    const pair = origin.pos[0] === 1 && origin.pos[2] === 1 && origin.pos[1] < 1;
    const centre = s.pos.filter(Boolean).length === 1;
    const c = colorOf(s);
    const relevant = centre || (lastSlot && pair) || goal === "solved" || (goal === "corners" && corner)
      || (c === "U" && (goal === "orientation" || !corner));
    return relevant ? CUBE_COLORS[c] : MASK;
  };
  if (!lastSlot) {
    // Convert sticker positions to the n-cube's face order for the existing plan renderer.
    const colors = new Uint8Array(54);
    for (const face of FACES) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const a = c - 1;
      const b = r - 1;
      const pos: Vec = face === "U" ? [a, 1, b] : face === "D" ? [a, -1, -b]
        : face === "F" ? [a, -b, 1] : face === "B" ? [-a, -b, -1]
        : face === "R" ? [1, -b, -a] : [-1, -b, a];
      const normal: Vec = face === "U" ? [0, 1, 0] : face === "D" ? [0, -1, 0]
        : face === "F" ? [0, 0, 1] : face === "B" ? [0, 0, -1]
        : face === "R" ? [1, 0, 0] : [-1, 0, 0];
      const s = stickerAt(state, pos, normal);
      colors[slot(3, face, r, c)] = fill(s) === MASK ? 6 : FACES.indexOf(colorOf(s));
    }
    const ids = applyMoves(identityState(3), alg.algs[0], 3);
    return svg("-0.9 -0.9 1.8 1.8", cubePlan(3, colors, ids, { mask: "full", arrows: alg.group === "PLL" }).body);
  }
  // Isometric U/F/R view exposes the FR slot. Elevated B/L strips expose the
  // otherwise hidden last-layer stickers, so corner-twist cases stay distinct.
  const project = ([x, y, z]: Vec): Pt => [(x - z) * 0.32, -y * 0.4 + (x + z) * 0.16 + 0.1];
  const body: string[] = [];
  for (const s of state) {
    if (s.normal[1] !== 1 && s.normal[0] !== 1 && s.normal[2] !== 1) continue;
    const axis = s.normal.findIndex(Boolean);
    const others = [0, 1, 2].filter((i) => i !== axis);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const p = s.pos.map((v, i) => i === axis ? v : v * 2 / 3) as Vec;
      p[others[0]] += a / 3;
      p[others[1]] += b / 3;
      return project(p);
    });
    body.push(poly({ points: inset(pts, 0.07), fill: fill(s) }));
  }
  for (const face of ["B", "L"] as const) for (let c = 0; c < 3; c++) {
    const s = stickerAt(state, face === "B" ? [1 - c, 1, -1] : [-1, 1, c - 1], face === "B" ? [0, 0, -1] : [-1, 0, 0]);
    const a = -1 + c * 2 / 3;
    const b = a + 2 / 3;
    const pts: Vec[] = face === "B" ? [[-a, 1.1, -1], [-b, 1.1, -1], [-b, 1.36, -1], [-a, 1.36, -1]]
      : [[-1, 1.1, a], [-1, 1.1, b], [-1, 1.36, b], [-1, 1.36, a]];
    body.push(poly({ points: inset(pts.map(project), 0.08), fill: fill(s) }));
  }
  return svg("-0.9 -0.9 1.8 1.8", body);
}

/** PBL: arrows for the bottom corners, placed on the bottom panel. */
function bottomArrows(n: number, ids: Int32Array, points: Map<number, Pt>): string[] {
  const corners = [slot(n, "D", 0, 0), slot(n, "D", 0, n - 1), slot(n, "D", n - 1, 0), slot(n, "D", n - 1, n - 1)];
  const moves: [Pt, Pt][] = [];
  for (const from of corners) {
    const to = ids.indexOf(from);
    if (to !== from && points.has(from) && points.has(to)) moves.push([points.get(from)!, points.get(to)!]);
  }
  return arrowsFor(moves).map((a) => arrowSvg(a, 0.028 * 0.62));
}

// ---------------------------------------------------------------------------
// Megaminx

const PENT_R = 0.5;
// Each side of the top pentagon, starting with the one shared with F at the bottom and going clockwise.
const vertexAt = (k: number): Pt => {
  // Bottom edge horizontal: vertices at 54° and 126° below the centre (y grows down).
  const a = ((54 + 72 * k) * Math.PI) / 180;
  return [PENT_R * Math.cos(a), PENT_R * Math.sin(a)];
};

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function megaCase(alg: Alg): string {
  const state = caseState(alg) as Uint8Array;
  const ids = megaApply(megaIdentity(), alg.algs[0]);
  const u = MEGA_FACES.indexOf("U");
  // Neighbours of U clockwise from F, matching the drawing's sides clockwise from the bottom.
  const around = megaAround("U");
  const ring = [...around.slice(around.indexOf("F")), ...around.slice(0, around.indexOf("F"))];

  const show = (i: number, kind: "center" | "edge" | "corner", side: boolean): string => {
    const c = state[i];
    const color = MEGA_COLORS[MEGA_FACES[c]];
    switch (alg.set) {
      case "mega-EO":
        return kind !== "corner" && c === u ? color : kind === "center" ? color : MASK;
      case "mega-CO":
        return c === u ? color : MASK;
      case "mega-EP":
        return !side ? MEGA_COLORS.U : kind === "edge" ? color : MASK;
      default:
        return !side ? MEGA_COLORS.U : color;
    }
  };

  // The outer pentagon's vertices, clockwise from the bottom-right one: side k runs from V[k] to V[k+1].
  // Clockwise on screen from the bottom edge: bottom (F), left (L), …
  const V = [0, 1, 2, 3, 4].map((k) => vertexAt(k));
  // Side k (0 = bottom/F) runs between V[k] and V[k + 1].
  const t = 0.3; // where the cuts meet each side, as a fraction from either end
  const inner = 0.42; // centre pentagon size
  const C = V.map((v) => [v[0] * inner, v[1] * inner] as Pt);
  const stickers: Sticker[] = [];
  // Centre of each top-face sticker, and which kind of piece it's on, for the arrows.
  const pointOf = new Map<number, { at: Pt; kind: "center" | "edge" | "corner" }>();
  const add = (i: number, points: Pt[], kind: "center" | "edge" | "corner", side = false) => {
    const pts = inset(points, side ? 0.16 : 0.1);
    stickers.push({ points: pts, fill: show(i, kind, side) });
    if (!side) pointOf.set(i, { at: center(pts), kind });
  };
  add(megaSlot("U", ["U"]), C, "center");
  for (let k = 0; k < 5; k++) {
    const a = V[k];
    const b = V[(k + 1) % 5];
    const g = ring[k];
    const prev = ring[(k + 4) % 5];
    const next = ring[(k + 1) % 5];
    // Edge sticker of side k: between the two cut points and the centre's side.
    const e0 = lerp(a, b, t);
    const e1 = lerp(a, b, 1 - t);
    add(megaSlot("U", ["U", g]), [e0, e1, C[(k + 1) % 5], C[k]], "edge");
    // Corner sticker at V[k] (between sides k-1 and k).
    const prevSide = lerp(V[(k + 4) % 5], a, 1 - t);
    add(megaSlot("U", ["U", prev, g]), [a, e0, C[k], prevSide], "corner");
    // Side strip outside side k: corner, edge, corner of face g.
    const out = (p: Pt, d: number): Pt => {
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const len = Math.hypot(mx, my);
      return [p[0] + (mx / len) * d, p[1] + (my / len) * d];
    };
    const n0 = 0.05;
    const n1 = 0.16;
    const strip = (p: Pt, q: Pt): Pt[] => [out(p, n0), out(q, n0), out(q, n1), out(p, n1)];
    add(megaSlot(g, ["U", prev, g]), strip(a, e0), "corner", true);
    add(megaSlot(g, ["U", g]), strip(e0, e1), "edge", true);
    add(megaSlot(g, ["U", g, next]), strip(e1, b), "corner", true);
  }
  const outline = V.map((p) => [p[0] * 1.04, p[1] * 1.04].map(fmt).join(",")).join(" ");
  const body = [`<polygon fill='${BODY}' stroke='${BODY}' stroke-width='0.03' stroke-linejoin='round' points='${outline}'/>`, ...stickers.map(poly)];
  if (alg.set === "mega-EP" || alg.set === "mega-CP") {
    // Arrows for the pieces this step moves: edges for EP, corners for CP.
    const kind = alg.set === "mega-EP" ? "edge" : "corner";
    const moves: [Pt, Pt][] = [];
    for (const [from, p] of pointOf) {
      const to = ids.indexOf(from);
      if (p.kind !== kind || to === from || !pointOf.has(to)) continue;
      moves.push([p.at, pointOf.get(to)!.at]);
    }
    body.push(...arrowsFor(moves).map((a) => arrowSvg(a)));
  }
  return svg("-0.9 -0.9 1.8 1.8", body);
}

// ---------------------------------------------------------------------------
// Square-1

// Cubeshape cases are about shape alone, so every piece is one plain colour.
const SHAPE = "#A6A6A6";

/**
 * Both layers side by side: the top seen from above, the bottom seen from
 * below (turned over left to right, so the front stays at the bottom of the
 * picture). Each step shows only what it's about, and permutation cases get
 * arrows. A bar under them shows the middle layer when it matters.
 */
function sq1Case(alg: Alg): string {
  const state = caseState(alg) as Sq1State;
  const set = alg.set;
  const fill = (value: number, part: "face" | "side", corner: boolean) => {
    const { face, side } = sq1Colors(value);
    if (set === "sq1-CS") return part === "face" ? SHAPE : MASK;
    if (part === "face") return set === "sq1-CO" && !corner ? MASK : CUBE_COLORS[face];
    if (set === "sq1-CO" || set === "sq1-EO") return MASK;
    if (set === "sq1-CP" && !corner) return MASK;
    return CUBE_COLORS[side];
  };
  const scale = 0.28;
  const body: string[] = [];
  const arrowKind = set === "sq1-CP" ? "corners" : set === "sq1-EP" || set === "sq1-parity" ? "edges" : null;
  const arrows = arrowKind ? sq1Arrows(state, arrowKind) : [[], []];
  ([0, 1] as const).forEach((l) => {
    const ox = l === 0 ? -0.46 : 0.46;
    const at = ([x, y]: Pt): Pt => [ox + (l === 0 ? x : -x) * scale, -0.08 + y * scale];
    const pieces = sq1Layer(state, l);
    const centres = new Map<number, Pt>();
    for (const p of pieces) {
      body.push(poly({ points: p.face.map(at), fill: BODY }));
      p.sides.forEach((side, i) => body.push(poly({ points: inset(side.map(at), 0.16), fill: fill(p.values[i], "side", p.corner) })));
      const face = inset(p.face.map(at), 0.1);
      body.push(poly({ points: face, fill: fill(p.values[0], "face", p.corner) }));
      // Arrows meet where the face is widest: two thirds of the way out.
      const [cx, cy] = center(p.face);
      centres.set(p.slot, at([cx * 1.25, cy * 1.25]));
    }
    const moves: [Pt, Pt][] = arrows[l].filter(([a, b]) => centres.has(a) && centres.has(b)).map(([a, b]) => [centres.get(a)!, centres.get(b)!]);
    body.push(...arrowsFor(moves).map((a) => arrowSvg(a, 0.02)));
  });
  if (set === "sq1-EP" || set === "sq1-parity") {
    // The middle layer from the front: square when its two halves show the same colour.
    const y = 0.56;
    const flipped = state[24] === 1;
    body.push(`<rect x='-0.6' y='${y}' width='1.2' height='0.14' fill='${BODY}'/>`);
    body.push(`<rect x='-0.58' y='${y + 0.02}' width='0.55' height='0.1' fill='${CUBE_COLORS.F}'/>`);
    body.push(`<rect x='0.03' y='${y + 0.02}' width='0.55' height='0.1' fill='${flipped ? CUBE_COLORS.B : CUBE_COLORS.F}'/>`);
  }
  return svg("-0.9 -0.9 1.8 1.8", body);
}

// ---------------------------------------------------------------------------
// Pyraminx, skewb and FTO

/** Fit points drawn in some box to the picture, keeping their shape. */
function fitter(all: Pt[], half = 0.84): (p: Pt) => Pt {
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (2 * half) / Math.max(x1 - x0, y1 - y0);
  return ([x, y]) => [(x - (x0 + x1) / 2) * scale, (y - (y0 + y1) / 2) * scale];
}

const outline = (points: Pt[]) => `<polygon fill='${BODY}' stroke='${BODY}' stroke-width='0.03' stroke-linejoin='round' points='${points.map((p) => p.map(fmt).join(",")).join(" ")}'/>`;

/** The whole pyraminx unfolded: the front in the middle, the other faces folded out from its sides. */
function pyraCase(alg: Alg): string {
  const state = caseState(alg) as Uint8Array;
  const color: Record<PyraFace, string> = { F: CUBE_COLORS.F, L: CUBE_COLORS.R, R: CUBE_COLORS.B, D: CUBE_COLORS.U };
  const at = fitter(PYRA_FACES.flatMap((f) => PYRA_NET[f].map(([, p]) => p)));
  return svg("-0.9 -0.9 1.8 1.8", [
    ...PYRA_FACES.map((f) => outline(PYRA_NET[f].map(([, p]) => at(p)))),
    ...PYRA_STICKERS.map((s, i) => poly({ points: inset(pyraNetTriangle(s).map(at), 0.14), fill: color[PYRA_FACES[state[i]]] })),
  ]);
}

/** The skewb from above with its four sides folded out flat. The bottom is done, so it isn't drawn. */
function skewbCase(alg: Alg): string {
  const state = caseState(alg) as Uint8Array;
  // White on top and green in front, the way the WCA scrambles it.
  const color: Record<Face, string> = { ...CUBE_COLORS, U: CUBE_COLORS.D, D: CUBE_COLORS.U };
  // Each face's cells (row, column, 0 to 2) on the picture; every side's top row meets the top face.
  const place: Partial<Record<Face, (r: number, c: number) => Pt>> = {
    U: (r, c) => [c - 1, r - 1],
    F: (r, c) => [c - 1, 1.12 + r],
    B: (r, c) => [1 - c, -1.12 - r],
    R: (r, c) => [1.12 + r, 1 - c],
    L: (r, c) => [-1.12 - r, c - 1],
  };
  const faces = Object.keys(place) as Face[];
  const square = (f: Face): Pt[] => ([[0, 0], [0, 2], [2, 2], [2, 0]] as Pt[]).map(([r, c]) => place[f]!(r, c));
  const at = fitter(faces.flatMap(square));
  return svg("-0.9 -0.9 1.8 1.8", [
    ...faces.map((f) => outline(square(f).map(at))),
    ...SKEWB_STICKERS.flatMap((s, i) => {
      const to = place[s.face];
      if (!to) return [];
      const hidden = alg.set === "skewb-corners" && i % 5 === 0;
      return [poly({ points: inset(s.shape.map(([r, c]) => at(to(r, c))), 0.12), fill: hidden ? MASK : color[SKEWB_FACES[state[i]]] })];
    }),
  ]);
}

/** The FTO from above: the top face with the three beside it folded out, and only what the step is about in colour. */
function ftoCase(alg: Alg): string {
  const state = caseState(alg) as Uint8Array;
  const S = Math.sqrt(3);
  // The top face points away from you in the drawing's middle: its corner toward you is at the bottom.
  const net: Partial<Record<FtoFace, Pt[]>> = {
    U: [[0, S], [-1, 0], [1, 0]],
    R: [[0, S], [1, 0], [2, S]],
    L: [[0, S], [-2, S], [-1, 0]],
    B: [[0, -S], [1, 0], [-1, 0]],
  };
  const faces = Object.keys(net) as FtoFace[];
  const at = fitter(faces.flatMap((f) => net[f]!));
  const about = new Set(alg.set === "fto-corners" ? FTO_L3T.corners : [...FTO_L3T.corners, ...FTO_L3T.centers]);
  const other = new Set(FTO_L3T.centers);
  return svg("-0.9 -0.9 1.8 1.8", [
    ...faces.map((f) => outline(net[f]!.map(at))),
    ...FTO_STICKERS.flatMap((s, i) => {
      const corners = net[s.face];
      if (!corners) return [];
      const points = s.tri.map((w): Pt => at([0, 1].map((d) => (w[0] * corners[0][d] + w[1] * corners[1][d] + w[2] * corners[2][d]) / 3) as Pt));
      const shown = about.has(i) || (!other.has(i) && s.kind !== "center") || s.face === "U";
      return [poly({ points: inset(points, 0.14), fill: shown ? FTO_SCRAMBLE_COLORS[FTO_FACES[state[i]]] : MASK })];
    }),
  ]);
}

// ---------------------------------------------------------------------------
// Blind

const BLIND_REST = "#8C8C8C";
// White on top and green in front.
const BLIND_COLORS: Record<Face, string> = { ...CUBE_COLORS, U: CUBE_COLORS.D, D: CUBE_COLORS.U };
const BLIND_LAYOUT: [Face, number, number][] = [["U", 1, 0], ["L", 0, 1], ["F", 1, 1], ["R", 2, 1], ["B", 3, 1], ["D", 1, 2]];

/** Where each blind set's buffer sticker is. */
function blindBuffer(alg: Alg): number | null {
  const n = CUBE_SIZE[alg.puzzle]!;
  switch (alg.set) {
    case "3bld-corners": return slot(3, "U", 2, 2);
    case "3bld-edges": return slot(3, "U", 2, 1);
    case "3bld-OP-corners": return slot(3, "U", 0, 0);
    case "3bld-OP-edges": return slot(3, "U", 1, 2);
    case "3bld-M2": return slot(3, "D", 0, 1);
    case "4bld-wings":
    case "5bld-wings": return slot(n, "D", 0, n - 2);
    case "4bld-centers":
    case "5bld-x-centers": return slot(n, "U", 1, 1);
    case "5bld-t-centers": return slot(5, "U", 1, 2);
    default: return null;
  }
}

/**
 * A blind case on the unfolded cube: the buffer (B) and the targets in order
 * (1, then 2), each in the colour that belongs there, everything else grey.
 * Parity shows the pieces it swaps.
 */
function blindCase(alg: Alg): string {
  const n = CUBE_SIZE[alg.puzzle]!;
  const buffer = blindBuffer(alg);
  // Where each sticker goes under the algorithm.
  const goes = new Map<number, number>();
  applyMoves(identityState(n), alg.algs[0], n).forEach((sticker, at) => goes.set(sticker, at));
  const marks = new Map<number, string>();
  if (buffer !== null) {
    marks.set(buffer, "B");
    // A half-turn set's special targets end where the turn carries them, so look with the turn taken back.
    const core = alg.set === "3bld-M2" ? "M2" : alg.set.endsWith("wings") ? "2R2" : null;
    const settled = (a: string) => applyMoves(identityState(n), a, n).indexOf(buffer);
    const back = core ? settled(`${alg.algs[0]} ${core}`) : goes.get(buffer)!;
    const one = back === buffer ? goes.get(buffer)! : back;
    marks.set(one, "1");
    if (alg.set === "3bld-corners" || alg.set === "3bld-edges") marks.set(goes.get(one)!, "2");
  }
  const moved = (i: number) => goes.get(i) !== i;
  const cell = 1 / n;
  const gap = 0.06;
  const corner = (f: Face, r: number, c: number): Pt => {
    const [, col, row] = BLIND_LAYOUT.find(([g]) => g === f)!;
    return [col * (1 + gap) + c * cell, row * (1 + gap) + r * cell];
  };
  const at = fitter([[0, 0], [4 + 3 * gap, 3 + 2 * gap]]);
  const size = at([cell, 0])[0] - at([0, 0])[0];
  const body = BLIND_LAYOUT.map(([f]) => outline([corner(f, 0, 0), corner(f, 0, n), corner(f, n, n), corner(f, n, 0)].map(at)));
  const top: string[] = [];
  for (const [f] of BLIND_LAYOUT) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = slot(n, f, r, c);
    const mark = marks.get(i);
    const middle = n % 2 === 1 && r === (n - 1) / 2 && c === r;
    const lit = !!mark || middle || (buffer === null && moved(i));
    const points = [corner(f, r, c), corner(f, r, c + 1), corner(f, r + 1, c + 1), corner(f, r + 1, c)].map(at);
    if (!mark) {
      body.push(poly({ points: inset(points, 0.1), fill: lit ? BLIND_COLORS[f] : BLIND_REST }));
      continue;
    }
    // Marked stickers go on top, drawn larger than life so they show in a small picture.
    const [x, y] = center(points);
    const grow = n === 3 ? 1.15 : n === 4 ? 1.6 : 1.9;
    top.push(poly({ points: points.map(([px, py]): Pt => [x + (px - x) * grow, y + (py - y) * grow]), fill: BLIND_COLORS[f] }));
    const dark = f === "B" || f === "R";
    // Scaled from a normal size: some renderers round tiny fonts.
    top.push(`<text transform='translate(${fmt(x)} ${fmt(y + size * grow * 0.29)}) scale(${fmt((size * grow * 0.8) / 20)})' font-size='20' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='${dark ? "#FFFFFF" : "#000000"}'>${mark}</text>`);
  }
  return svg("-0.9 -0.9 1.8 1.8", [...body, ...top]);
}

/** The SVG for a case; the original 3x3 F2L/OLL/PLL keep their VisualCube images. */
export function caseSvg(alg: Alg): string | null {
  if (alg.puzzle === "3x3") return isCfopSet(alg.set) ? cfopCase(alg) : null;
  if (alg.puzzle === "megaminx") return megaCase(alg);
  if (alg.puzzle === "pyraminx") return pyraCase(alg);
  if (alg.puzzle === "skewb") return skewbCase(alg);
  if (alg.puzzle === "fto") return ftoCase(alg);
  if (isBlindPuzzle(alg.puzzle)) return blindCase(alg);
  if (alg.puzzle === "sq1") return sq1Case(alg);
  return cubeCase(alg);
}
