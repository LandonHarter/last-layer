/**
 * Shared bookkeeping for small sticker simulators built from geometry
 * (pyraminx, skewb): each sticker slot has a point on the puzzle's surface,
 * and a turn is a rotation of the points on one side of a cut. Turns are
 * worked out once as permutations, so applying them is plain array copying.
 */

export type V3 = [number, number, number];

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Rotate v about unit axis k by angle t (right-handed). */
function rotateAbout(v: V3, k: V3, t: number): V3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}

/**
 * The permutation of a turn: every point on the turned side (`moves`) goes a
 * third of a turn clockwise seen from outside along `axis`. `perm[i]` is where
 * slot i's sticker ends up.
 */
export function thirdTurn(points: V3[], axis: V3, moves: (p: V3) => boolean): Int32Array {
  const k = unit(axis);
  return Int32Array.from(points, (p, i) => {
    if (!moves(p)) return i;
    const q = rotateAbout(p, k, (-2 * Math.PI) / 3);
    const j = points.findIndex((r) => Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]) < 1e-6);
    if (j < 0) throw new Error("A turn moved a sticker off the puzzle");
    return j;
  });
}

/** Apply a permutation `times` times. */
export function permute(state: Uint8Array, perm: Int32Array, times: number): Uint8Array {
  let cur = state;
  for (let t = 0; t < times; t++) {
    const next = new Uint8Array(cur.length);
    for (let i = 0; i < cur.length; i++) next[perm[i]] = cur[i];
    cur = next;
  }
  return cur;
}

/** Split an alg into turns: a name from `names` and an optional `'` (or `2`, which is the same as `'` for a third turn). */
export function tokens(alg: string, names: readonly string[]): { name: string; times: number }[] {
  return alg
    .replace(/[()[\]]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => {
      const m = /^([A-Za-z]+)(2?'?|'?2?)$/.exec(t);
      if (!m || !names.includes(m[1])) throw new Error(`Unknown turn ${t}`);
      const prime = m[2].includes("'");
      const two = m[2].includes("2");
      // A third turn: twice is the same as once back.
      const times = (two ? 2 : 1) * (prime ? 2 : 1);
      return { name: m[1], times: times % 3 };
    });
}
