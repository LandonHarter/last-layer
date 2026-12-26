import { applyAlg, colorOf, solvedCube, type Face, type Sticker, type Vec } from "../cube";
import { crossDown } from "../smartcube/splits";

/**
 * Shortest cross for any colour. The four cross edges (position and flip) have
 * 12·11·10·9·16 = 190,080 states; a breadth-first table of each one's distance
 * from solved is built once (a few tens of ms), then a solution is read off by
 * stepping to a neighbour one closer each time. States are taken with the cross
 * colour down (`crossDown`), so one table serves all six colours.
 */

const MOVES = ["U", "U2", "U'", "D", "D2", "D'", "R", "R2", "R'", "L", "L2", "L'", "F", "F2", "F'", "B", "B2", "B'"];

const eq = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const isEdge = (p: Vec) => p.filter((v) => v !== 0).length === 2;

/** The facet an edge position's orientation is read from: U/D for top and bottom edges, F/B for the middle layer. */
function primary(p: Vec): Vec {
  return p[1] !== 0 ? [0, p[1], 0] : [0, 0, p[2]];
}

const SOLVED = solvedCube();
const EDGES: Vec[] = [];
for (const s of SOLVED) if (isEdge(s.pos) && !EDGES.some((e) => eq(e, s.pos))) EDGES.push(s.pos);
const edgeIndex = (p: Vec) => EDGES.findIndex((e) => eq(e, p));

/** For each move, where each edge position goes (as `pos * 2 + flip`). */
const TABLE: number[][] = MOVES.map((m) => {
  const after = applyAlg(SOLVED, m);
  return EDGES.map((p) => {
    const id = SOLVED.find((s) => eq(s.pos, p) && eq(s.normal, primary(p)))!.id;
    const moved = after.find((s) => s.id === id)!;
    return edgeIndex(moved.pos) * 2 + (eq(moved.normal, primary(moved.pos)) ? 0 : 1);
  });
});

/** The cross edges on D, in a fixed order. */
const CROSS = EDGES.filter((p) => p[1] === -1);
const SIZE = 24 ** 4;

const encode = (codes: number[]) => ((codes[0] * 24 + codes[1]) * 24 + codes[2]) * 24 + codes[3];
const decode = (i: number) => [Math.floor(i / 13824), Math.floor(i / 576) % 24, Math.floor(i / 24) % 24, i % 24];

function turn(i: number, m: number): number {
  const t = TABLE[m];
  return encode(decode(i).map((c) => t[c >> 1] ^ (c & 1)));
}

const SOLVED_INDEX = encode(CROSS.map((p) => edgeIndex(p) * 2));

let distance: Int8Array | null = null;

function table(): Int8Array {
  if (distance) return distance;
  const d = new Int8Array(SIZE).fill(-1);
  d[SOLVED_INDEX] = 0;
  let frontier = [SOLVED_INDEX];
  for (let depth = 0; frontier.length; depth++) {
    const next: number[] = [];
    for (const i of frontier)
      for (let m = 0; m < MOVES.length; m++) {
        const j = turn(i, m);
        if (d[j] < 0) {
          d[j] = depth + 1;
          next.push(j);
        }
      }
    frontier = next;
  }
  return (distance = d);
}

/** Where the cross edges are in a state held cross down (colours relative to centres). */
function indexOf(state: Sticker[]): number {
  const edges = state.filter((s) => isEdge(s.pos));
  return encode(
    CROSS.map((home) => {
      const side = home[0] !== 0 ? (home[0] > 0 ? "R" : "L") : home[2] > 0 ? "F" : "B";
      const piece = edges.find((s) => colorOf(s) === "D" && edges.some((o) => eq(o.pos, s.pos) && colorOf(o) === side))!;
      return edgeIndex(piece.pos) * 2 + (eq(piece.normal, primary(piece.pos)) ? 0 : 1);
    }),
  );
}

export type CrossSolution = {
  /** Half turn metric length. */
  length: number;
  /** Held with the cross colour down (see `crossHold`). */
  solution: string;
};

/** A shortest cross on the `cross` colour (cube frame) from this state. */
export function optimalCross(state: Sticker[], cross: Face): CrossSolution {
  const d = table();
  let i = indexOf(crossDown(state, cross));
  const out: string[] = [];
  while (d[i] > 0) {
    for (let m = 0; m < MOVES.length; m++) {
      const j = turn(i, m);
      if (d[j] === d[i] - 1) {
        out.push(MOVES[m]);
        i = j;
        break;
      }
    }
  }
  return { length: out.length, solution: out.join(" ") };
}
