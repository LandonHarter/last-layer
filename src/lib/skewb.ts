import type { Face } from "./cube";
import { parseAlg } from "./notation";
import { dot, permute, thirdTurn, type V3 } from "./sticker-puzzle";

/**
 * Sticker-level skewb simulator, for drawing scrambles. Each face has a
 * centre and four corner stickers. WCA notation: every turn pivots on a
 * corner and turns half the puzzle a third clockwise seen from that corner:
 * R on down-right-back, U on up-left-back, L on down-left-front, B on
 * down-left-back.
 */

export const SKEWB_FACES: Face[] = ["U", "L", "F", "R", "B", "D"];

const CORNER: Record<string, V3> = { R: [1, -1, -1], U: [-1, 1, -1], L: [-1, -1, 1], B: [-1, -1, -1] };

// A point on a face from its net cell coordinates (row and column from 0 to 2,
// the face's top-left corner at 0,0), oriented like the cube net in `scramble.ts`.
const FACE_POINT: Record<Face, (r: number, c: number) => V3> = {
  U: (r, c) => [c - 1, 1, r - 1],
  F: (r, c) => [c - 1, 1 - r, 1],
  R: (r, c) => [1, 1 - r, 1 - c],
  B: (r, c) => [1 - c, 1 - r, -1],
  L: (r, c) => [-1, 1 - r, c - 1],
  D: (r, c) => [c - 1, -1, 1 - r],
};

/** One sticker: its face and its outline in net cell coordinates (row, column). */
export type SkewbSticker = { face: Face; shape: [number, number][] };

const SHAPES: [number, number][][] = [
  // The centre, a diamond, then the corners from top left, clockwise.
  [
    [0, 1],
    [1, 2],
    [2, 1],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 0],
  ],
  [
    [0, 2],
    [1, 2],
    [0, 1],
  ],
  [
    [2, 2],
    [2, 1],
    [1, 2],
  ],
  [
    [2, 0],
    [1, 0],
    [2, 1],
  ],
];

export const SKEWB_STICKERS: SkewbSticker[] = SKEWB_FACES.flatMap((face) => SHAPES.map((shape) => ({ face, shape })));

const POINTS: V3[] = SKEWB_STICKERS.map(({ face, shape }) => {
  const r = shape.reduce((s, p) => s + p[0], 0) / shape.length;
  const c = shape.reduce((s, p) => s + p[1], 0) / shape.length;
  return FACE_POINT[face](r, c);
});

export const SKEWB_TURNS = Object.fromEntries(Object.entries(CORNER).map(([name, axis]) => [name, thirdTurn(POINTS, axis, (p) => dot(p, axis) > 0)]));
const NAMES = [...Object.keys(SKEWB_TURNS), "y"];

/** The whole skewb turned a quarter clockwise seen from above. */
const Y_TURN = Int32Array.from(POINTS, (p) => {
  const q: V3 = [-p[2], p[1], p[0]];
  return POINTS.findIndex((r) => Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]) < 1e-6);
});

/** Colour of each sticker slot, as the index of its face in `SKEWB_FACES`. */
export function skewbSolved(): Uint8Array {
  return Uint8Array.from(SKEWB_STICKERS, (s) => SKEWB_FACES.indexOf(s.face));
}

export function skewbApply(state: Uint8Array, alg: string): Uint8Array {
  return parseAlg(alg, "thirds").reduce((cur, { base, turns }) => {
    if (!NAMES.includes(base)) throw new Error(`Unknown turn ${base}`);
    return permute(cur, base === "y" ? Y_TURN : SKEWB_TURNS[base], turns);
  }, state);
}

const uniform = (state: Uint8Array, f: number, from: number) => state.slice(f * 5 + from, f * 5 + 5).every((c) => c === state[f * 5 + from]);

/** Every corner home, however the skewb is held. Centres can be anywhere. */
export const skewbCornersSolved = (state: Uint8Array) => SKEWB_FACES.every((_, f) => uniform(state, f, 1));

/** The bottom face and the corners' side stickers under it done, however the skewb is held. */
export function skewbLayerSolved(state: Uint8Array): boolean {
  const down = SKEWB_FACES.indexOf("D");
  // Stickers 3 and 4 are a side face's bottom corners.
  return uniform(state, down, 0) && ["F", "R", "B", "L"].every((f) => state[SKEWB_FACES.indexOf(f as Face) * 5 + 3] === state[SKEWB_FACES.indexOf(f as Face) * 5 + 4]);
}

export const skewbIsSolved = (state: Uint8Array) => SKEWB_FACES.every((_, f) => state.slice(f * 5, f * 5 + 5).every((c) => c === state[f * 5]));
