import { dot, permute, thirdTurn, tokens, unit, type V3 } from "./sticker-puzzle";

/**
 * Sticker-level simulator for the face-turning octahedron (FTO). Held with a
 * corner toward you: U on top, F below it, R and L at the sides; behind them
 * B (over the back, next to U), BR, BL and D (under F). Every turn is a third
 * of a turn of one face's layer, clockwise seen from outside.
 *
 * The WCA adds FTO on January 2, 2027 and hasn't published its notation yet.
 * This is the notation solvers and scramblers use today. If the official one
 * differs, `FTO_FACES` and `FTO_SCRAMBLE_LENGTH` are the only places to change.
 */
export const FTO_FACES = ["U", "F", "R", "L", "B", "BR", "BL", "D"] as const;
export type FtoFace = (typeof FTO_FACES)[number];

export const FTO_SCRAMBLE_LENGTH = 30;

export const FTO_OPPOSITE: Record<FtoFace, FtoFace> = { U: "D", D: "U", F: "B", B: "F", R: "BL", BL: "R", L: "BR", BR: "L" };

type Corner = "front" | "back" | "UR" | "UL" | "DR" | "DL";
const h = Math.SQRT1_2;
const CORNER: Record<Corner, V3> = { front: [0, 0, 1], back: [0, 0, -1], UR: [h, h, 0], UL: [-h, h, 0], DR: [h, -h, 0], DL: [-h, -h, 0] };

/**
 * Each face's corners, with where they sit in the drawing (y down): two
 * squares cut by their diagonals. The left one is the front half (U, R, F, L
 * around the corner toward you), the right one the back half seen from behind
 * (B on top, D at the bottom, BR left, BL right).
 */
export const FTO_NET: Record<FtoFace, [Corner, [number, number]][]> = {
  U: [["front", [1, 1]], ["UL", [0, 0]], ["UR", [2, 0]]],
  R: [["front", [1, 1]], ["UR", [2, 0]], ["DR", [2, 2]]],
  F: [["front", [1, 1]], ["DR", [2, 2]], ["DL", [0, 2]]],
  L: [["front", [1, 1]], ["DL", [0, 2]], ["UL", [0, 0]]],
  B: [["back", [3.25, 1]], ["UR", [2.25, 0]], ["UL", [4.25, 0]]],
  BL: [["back", [3.25, 1]], ["UL", [4.25, 0]], ["DL", [4.25, 2]]],
  D: [["back", [3.25, 1]], ["DL", [4.25, 2]], ["DR", [2.25, 2]]],
  BR: [["back", [3.25, 1]], ["DR", [2.25, 2]], ["UR", [2.25, 0]]],
};

type Weights = [number, number, number];
export type FtoSticker = { face: FtoFace; kind: "corner" | "edge" | "center"; tri: Weights[] };

// Nine triangles a face: three corners, three edges and, pointing the other way, three centres.
function faceTriangles(): { kind: FtoSticker["kind"]; tri: Weights[] }[] {
  const out: { kind: FtoSticker["kind"]; tri: Weights[] }[] = [];
  for (let i = 0; i <= 2; i++)
    for (let j = 0; j <= 2 - i; j++) {
      const k = 2 - i - j;
      out.push({ kind: Math.max(i, j, k) === 2 ? "corner" : "edge", tri: [[i + 1, j, k], [i, j + 1, k], [i, j, k + 1]] });
    }
  for (let i = 0; i <= 1; i++)
    for (let j = 0; j <= 1 - i; j++) {
      const k = 1 - i - j;
      out.push({ kind: "center", tri: [[i, j + 1, k + 1], [i + 1, j, k + 1], [i + 1, j + 1, k]] });
    }
  return out;
}

export const FTO_STICKERS: FtoSticker[] = FTO_FACES.flatMap((face) => faceTriangles().map((t) => ({ face, ...t })));

const mix = <T extends number[]>(points: T[], w: Weights): T => points[0].map((_, d) => (w[0] * points[0][d] + w[1] * points[1][d] + w[2] * points[2][d]) / 3) as T;

const POINTS: V3[] = FTO_STICKERS.map((s) => {
  const corners = FTO_NET[s.face].map(([c]) => CORNER[c]);
  const mid = [0, 1, 2].map((d) => s.tri.reduce((sum, w) => sum + w[d], 0) / 3) as Weights;
  return mix(corners, mid);
});

/** A sticker's triangle in the drawing's coordinates. */
export const ftoNetTriangle = (s: FtoSticker): [number, number][] => s.tri.map((w) => mix(FTO_NET[s.face].map(([, p]) => p), w));

// Faces are 1/√3 from the middle; three equal layers between a face and the one opposite.
const CUT = 1 / (3 * Math.sqrt(3));
export const FTO_TURNS: Record<string, Int32Array> = Object.fromEntries(
  FTO_FACES.map((f) => {
    const axis = unit(FTO_NET[f].map(([c]) => CORNER[c]).reduce<V3>((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]));
    return [f, thirdTurn(POINTS, axis, (p) => dot(p, axis) > CUT)];
  }),
);

/** Colour of each sticker slot, as the index of its face in `FTO_FACES`. */
export function ftoSolved(): Uint8Array {
  return Uint8Array.from(FTO_STICKERS, (s) => FTO_FACES.indexOf(s.face));
}

export function ftoApply(state: Uint8Array, alg: string): Uint8Array {
  return tokens(alg, FTO_FACES).reduce((cur, { name, times }) => permute(cur, FTO_TURNS[name], times), state);
}

export const ftoIsSolved = (state: Uint8Array) => FTO_FACES.every((_, f) => state.slice(f * 9, f * 9 + 9).every((c) => c === state[f * 9]));

/** The last three triples: the top corners' stickers, and the six centres beside them on R, L and B. */
export const FTO_L3T = {
  corners: FTO_STICKERS.flatMap((s, i) => (s.kind === "corner" && FTO_TURNS.U[i] !== i ? [i] : [])),
  centers: FTO_STICKERS.flatMap((s, i) => (s.kind === "center" && s.face !== "U" && FTO_TURNS.U[i] !== i ? [i] : [])),
};

/** Everything home but the last three triples' centres, or with `corners`, the whole of the triples. */
export function ftoTriplesLeft(state: Uint8Array, corners = false): boolean {
  const free = new Set([...FTO_L3T.centers, ...(corners ? FTO_L3T.corners : [])]);
  return ftoSolved().every((c, i) => free.has(i) || state[i] === c);
}

/** Random turns, never undoing or merging with the one before (opposite faces commute, so not across those either). */
export function ftoScramble(random: () => number = Math.random): string {
  const moves: FtoFace[] = [];
  while (moves.length < FTO_SCRAMBLE_LENGTH) {
    const face = FTO_FACES[Math.floor(random() * FTO_FACES.length)];
    const last = moves.at(-1);
    if (face === last || (last && FTO_OPPOSITE[last] === face && moves.at(-2) === face)) continue;
    moves.push(face);
  }
  return moves.map((m) => m + (random() < 0.5 ? "" : "'")).join(" ");
}
