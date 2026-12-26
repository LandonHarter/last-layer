/**
 * A solver for puzzles small enough to look up: 2x2, pyraminx and skewb. A
 * puzzle is its turns as sticker permutations (`perm[i]` is where slot i's
 * sticker goes) and, per table, a few stickers to follow. Knowing where the
 * followed stickers are is knowing where their pieces are and how they're
 * twisted, so each table holds the exact distance for its pieces, and all the
 * tables at zero means solved.
 */

export type Turn = { name: string; perm: Int32Array; /** Turns of one group merge, so they never follow each other. */ group: number };

type Table = { track: number[]; index: Map<number, number>; next: Int32Array; dist: Uint8Array };

export type SmallPuzzle = { size: number; turns: Turn[]; tables: Table[]; inverse: number[] };

function buildTable(size: number, turns: Turn[], track: number[]): Table {
  const key = (pos: number[]) => pos.reduce((k, p) => k * size + p, 0);
  const index = new Map<number, number>([[key(track), 0]]);
  const states = [track];
  const dist = [0];
  const next: number[] = [];
  for (let i = 0; i < states.length; i++) {
    for (const t of turns) {
      const to = states[i].map((p) => t.perm[p]);
      const k = key(to);
      let j = index.get(k);
      if (j === undefined) {
        j = states.length;
        index.set(k, j);
        states.push(to);
        dist.push(dist[i] + 1);
      }
      next.push(j);
    }
  }
  return { track, index, next: Int32Array.from(next), dist: Uint8Array.from(dist) };
}

export function smallPuzzle(size: number, turns: Turn[], tracks: number[][]): SmallPuzzle {
  const inverse = turns.map((t) => turns.findIndex((u) => t.perm.every((p, i) => u.perm[p] === i)));
  return { size, turns, tables: tracks.map((track) => buildTable(size, turns, track)), inverse };
}

/** Where each table stands for a state given as `at[sticker]` = slot. */
function locate(p: SmallPuzzle, at: ArrayLike<number>): number[] {
  return p.tables.map((t) => {
    const i = t.index.get(t.track.reduce((k, s) => k * p.size + at[s], 0));
    if (i === undefined) throw new Error("Not a state of this puzzle");
    return i;
  });
}

/** Turns (as indexes) that solve the state in exactly `length` turns, or null. `order` decides which solution is found first. */
function search(p: SmallPuzzle, start: number[], length: number, order: number[]): number[] | null {
  const n = p.turns.length;
  const path: number[] = [];
  const go = (at: number[], left: number, group: number): boolean => {
    for (let i = 0; i < at.length; i++) if (p.tables[i].dist[at[i]] > left) return false;
    if (left === 0) return true;
    for (const t of order) {
      if (p.turns[t].group === group) continue;
      path.push(t);
      if (go(at.map((s, i) => p.tables[i].next[s * n + t]), left - 1, p.turns[t].group)) return true;
      path.pop();
    }
    return false;
  };
  return go(start, length, -1) ? path : null;
}

/** Every solution of up to `length` turns for a state (`at[sticker]` = slot), shortest first. */
export function allSolutions(p: SmallPuzzle, at: ArrayLike<number>, length: number): string[][] {
  const n = p.turns.length;
  const out: string[][] = [];
  const path: number[] = [];
  const go = (where: number[], left: number, group: number) => {
    for (let i = 0; i < where.length; i++) if (p.tables[i].dist[where[i]] > left) return;
    if (left === 0) return void out.push(path.map((t) => p.turns[t].name));
    for (let t = 0; t < n; t++) {
      if (p.turns[t].group === group) continue;
      path.push(t);
      go(where.map((s, i) => p.tables[i].next[s * n + t]), left - 1, p.turns[t].group);
      path.pop();
    }
  };
  const start = locate(p, at);
  for (let l = 0; l <= length; l++) go(start, l, -1);
  return out;
}

function shuffled(n: number, random: () => number): number[] {
  const xs = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
}

const MIXING_TURNS = 400;

/**
 * A scramble to a random state that needs at least `min` turns to solve,
 * written in `length` turns (more when the state can't be reached in exactly
 * that many), so its length says nothing about how hard it is. The state comes
 * from a walk of several hundred random turns, far past the point where every
 * state is as likely as any other.
 */
export function smallScramble(p: SmallPuzzle, { min, length }: { min: number; length: number }, random: () => number = Math.random): string[] {
  for (;;) {
    let at: Uint8Array | number[] = Array.from({ length: p.size }, (_, i) => i);
    for (let i = 0; i < MIXING_TURNS; i++) {
      // Now and then no turn, so odd and even numbers of turns both happen.
      const t = Math.floor(random() * (p.turns.length + 1));
      if (t < p.turns.length) at = at.map((s) => p.turns[t].perm[s]);
    }
    const start = locate(p, at);
    const order = shuffled(p.turns.length, random);
    let easy = false;
    for (let l = 0; l < min && !easy; l++) easy = search(p, start, l, order) !== null;
    if (easy) continue;
    for (let l = length; ; l++) {
      const solution = search(p, start, l, order);
      if (solution) return solution.reverse().map((t) => p.turns[p.inverse[t]].name);
    }
  }
}

/** Fewest turns that solve a state reached by `names` from solved. For tests. */
export function smallDistance(p: SmallPuzzle, names: string[]): number {
  let at = Array.from({ length: p.size }, (_, i) => i);
  for (const name of names) {
    const t = p.turns.find((u) => u.name === name);
    if (!t) throw new Error(`Unknown turn ${name}`);
    at = at.map((s) => t.perm[s]);
  }
  const start = locate(p, at);
  const order = p.turns.map((_, i) => i);
  for (let l = 0; ; l++) if (search(p, start, l, order)) return l;
}

/** A turn's permutation repeated, as a permutation. */
export function powerOf(perm: Int32Array, times: number): Int32Array {
  let out = Int32Array.from(perm, (_, i) => i);
  for (let t = 0; t < times; t++) out = out.map((p) => perm[p]);
  return out;
}

