import { dot, permute, thirdTurn, tokens, unit, type V3 } from "./sticker-puzzle";

/**
 * Sticker-level pyraminx simulator, for drawing scrambles. Held the WCA way:
 * one face toward you (F, green), a corner on top (U), the bottom face (D,
 * yellow) flat, L (red) and R (blue) the faces to the left and right.
 *
 * Corners are named for where they sit: U on top, L and R the bottom front
 * ones, B at the back. `U` turns the top corner with the layer under it, `u`
 * just its tip, each a third clockwise seen from that corner.
 */

export const PYRA_FACES = ["F", "L", "R", "D"] as const;
export type PyraFace = (typeof PYRA_FACES)[number];
type Corner = "U" | "L" | "R" | "B";

// Unit circumradius, U straight up, the front face toward +z.
const r = Math.sqrt(8) / 3;
const CORNER: Record<Corner, V3> = {
  U: [0, 1, 0],
  L: [-r * Math.sin(Math.PI / 3), -1 / 3, r / 2],
  R: [r * Math.sin(Math.PI / 3), -1 / 3, r / 2],
  B: [0, -1 / 3, -r],
};

// Each face's corners, with where they sit in the unfolded net (y down): F in
// the middle pointing up, L, R and D folded out from its sides, so every face
// is seen from outside.
const S = Math.sqrt(3);
export const PYRA_NET: Record<PyraFace, [Corner, [number, number]][]> = {
  F: [["U", [1, 0]], ["L", [0, S]], ["R", [2, S]]],
  L: [["U", [1, 0]], ["B", [-1, 0]], ["L", [0, S]]],
  R: [["U", [1, 0]], ["R", [2, S]], ["B", [3, 0]]],
  D: [["L", [0, S]], ["B", [1, 2 * S]], ["R", [2, S]]],
};

/** One sticker: its face and its triangle, as weights of the face's three corners. */
type Sticker = { face: PyraFace; kind: "tip" | "edge" | "center"; tri: [number, number, number][] };

// Nine triangles per face: six pointing like the face, three the other way.
function faceTriangles(): Omit<Sticker, "face">[] {
  const out: Omit<Sticker, "face">[] = [];
  for (let i = 0; i <= 2; i++)
    for (let j = 0; j <= 2 - i; j++) {
      const k = 2 - i - j;
      out.push({
        kind: Math.max(i, j, k) === 2 ? "tip" : "edge",
        tri: [
          [i + 1, j, k],
          [i, j + 1, k],
          [i, j, k + 1],
        ],
      });
    }
  for (let i = 0; i <= 1; i++)
    for (let j = 0; j <= 1 - i; j++) {
      const k = 1 - i - j;
      out.push({
        kind: "center",
        tri: [
          [i, j + 1, k + 1],
          [i + 1, j, k + 1],
          [i + 1, j + 1, k],
        ],
      });
    }
  return out;
}

export const PYRA_STICKERS: Sticker[] = PYRA_FACES.flatMap((face) => faceTriangles().map((t) => ({ face, ...t })));

const mix = <T extends number[]>(points: T[], w: [number, number, number]): T =>
  points[0].map((_, d) => (w[0] * points[0][d] + w[1] * points[1][d] + w[2] * points[2][d]) / 3) as T;

const centroid = (tri: [number, number, number][]): [number, number, number] => [0, 1, 2].map((d) => (tri[0][d] + tri[1][d] + tri[2][d]) / 3) as [number, number, number];

const POINTS: V3[] = PYRA_STICKERS.map((s) => mix(PYRA_NET[s.face].map(([c]) => CORNER[c]), centroid(s.tri)));

/** A sticker's triangle in net coordinates. */
export const pyraNetTriangle = (s: Sticker): [number, number][] => s.tri.map((w) => mix(PYRA_NET[s.face].map(([, p]) => p), w));

// Height along a corner's direction: 1 at the corner, -1/3 at the opposite face.
// The tip is the top third of that, the layer the top two thirds.
const TIP = 5 / 9;
const LAYER = 1 / 9;
export const PYRA_TURNS: Record<string, Int32Array> = {};
for (const c of Object.keys(CORNER) as Corner[]) {
  const axis = unit(CORNER[c]);
  PYRA_TURNS[c] = thirdTurn(POINTS, axis, (p) => dot(p, axis) > LAYER);
  PYRA_TURNS[c.toLowerCase()] = thirdTurn(POINTS, axis, (p) => dot(p, axis) > TIP);
}
const NAMES = Object.keys(PYRA_TURNS);

/** Colour of each sticker slot, as the index of its face in `PYRA_FACES`. */
export function pyraSolved(): Uint8Array {
  return Uint8Array.from(PYRA_STICKERS, (s) => PYRA_FACES.indexOf(s.face));
}

export function pyraApply(state: Uint8Array, alg: string): Uint8Array {
  return tokens(alg, NAMES).reduce((cur, { name, times }) => permute(cur, PYRA_TURNS[name], times), state);
}

export const pyraIsSolved = (state: Uint8Array) => PYRA_FACES.every((_, f) => state.slice(f * 9, f * 9 + 9).every((c) => c === state[f * 9]));
