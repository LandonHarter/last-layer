import { ALGS, F2L_SLOT_ALGS, type Alg } from "@/data/algs";
import { applyAlg, colorOf, faceOf, normalizeOrientation, solvedCube, type Face, type Sticker, type Vec } from "../cube";
import { AUFS } from "../cases";
import { F2L_SLOTS, SLOT_INFO, type F2LSlot } from "../f2l-slot";
import { invertAlg, simplifyAlg } from "../notation";
import { htm } from "../smartcube/moves";
import { reportsFor } from "../smartcube/state";

/**
 * Which F2L case each unsolved slot is, in a state held cross down (colours
 * relative to the centres, as `crossDown` gives). A case is known by where its
 * corner and edge sit, so every case (41 per slot, four turns of the top
 * before it) is read once into a table keyed by those stickers.
 */

export type PairOption = {
  slot: F2LSlot;
  caseId: string;
  /** The shortest known way, top turn included, held cross down. */
  alg: string;
  /** Its length in face turns, as a smart cube counts them (rotations and slices become face turns). */
  htm: number;
};

const SIDE = (x: number, z: number): [Face, Face] => [x > 0 ? "R" : "L", z > 0 ? "F" : "B"];

/** The slot's corner and edge stickers, wherever they are. */
function signature(state: Sticker[], slot: F2LSlot): string {
  const { x, z } = SLOT_INFO[slot];
  const [a, b] = SIDE(x, z);
  const byPos = new Map<string, Sticker[]>();
  for (const s of state) {
    if (s.pos.filter((v) => v !== 0).length < 2) continue;
    const k = s.pos.join(",");
    byPos.set(k, [...(byPos.get(k) ?? []), s]);
  }
  const want = [new Set<Face>(["D", a, b]), new Set<Face>([a, b])];
  const out: string[] = [];
  for (const target of want)
    for (const piece of byPos.values()) {
      const colours = piece.map(colorOf);
      if (colours.length === target.size && colours.every((c) => target.has(c)))
        out.push(...piece.map((s) => `${colorOf(s)}${s.pos.join(",")}${s.normal.join(",")}`).sort());
    }
  return out.join("|");
}

type Known = { caseId: string; alg: string; htm: number };

const faceTurns = (alg: string) => htm(reportsFor(alg));
const CASES = new Map<string, Alg>([...ALGS.filter((a) => a.set === "F2L"), ...F2L_SLOT_ALGS].map((a) => [a.id, a]));

let known: Map<string, { caseId: string; auf: string }> | null = null;

function table(): Map<string, { caseId: string; auf: string }> {
  if (known) return known;
  const map = new Map<string, { caseId: string; auf: string }>();
  for (const c of CASES.values()) {
    const slot = c.slot ?? "FR";
    for (const auf of AUFS) {
      const start = normalizeOrientation(applyAlg(solvedCube(), invertAlg(`${auf} ${c.algs[0]}`)));
      const key = `${slot}:${signature(start, slot)}`;
      // Pieces in the slot don't move with the top: keep the version without a top turn.
      if (!map.has(key)) map.set(key, { caseId: c.id, auf });
    }
  }
  return (known = map);
}

const bestCache = new Map<string, Known>();

/** The case's shortest known alg after this turn of the top, counted in face turns. */
function best(caseId: string, auf: string): Known {
  const key = `${caseId}:${auf}`;
  const had = bestCache.get(key);
  if (had) return had;
  let out: Known | null = null;
  for (const a of CASES.get(caseId)!.algs) {
    const alg = simplifyAlg(`${auf} ${a}`);
    const n = faceTurns(alg);
    if (!out || n < out.htm) out = { caseId, alg, htm: n };
  }
  bestCache.set(key, out!);
  return out!;
}

const home = (s: Sticker) => colorOf(s) === faceOf(s.normal);
const eqXZ = (p: Vec, x: number, z: number) => p[0] === x && p[2] === z;

/** The slot's corner and edge are home (state held cross down). */
export function slotSolved(state: Sticker[], slot: F2LSlot): boolean {
  const { x, z } = SLOT_INFO[slot];
  return state.every((s) => !eqXZ(s.pos, x, z) || s.pos[1] === 1 || home(s));
}

const crossSolved = (state: Sticker[]) => state.every((s) => s.pos[1] !== -1 || s.pos.filter((v) => v !== 0).length === 3 || home(s));

/** Slots solved in a state held cross down. */
export function solvedSlots(state: Sticker[]): F2LSlot[] {
  return F2L_SLOTS.filter((slot) => slotSolved(state, slot));
}

/**
 * The known case for each unsolved slot (state held cross down, cross solved).
 * A slot whose pieces aren't in the top or their own slot has no case and is left out.
 */
export function pairOptions(state: Sticker[]): PairOption[] {
  if (!crossSolved(state)) return [];
  const done = solvedSlots(state);
  const map = table();
  const out: PairOption[] = [];
  for (const slot of F2L_SLOTS) {
    if (done.includes(slot)) continue;
    const hit = map.get(`${slot}:${signature(state, slot)}`);
    if (!hit) continue;
    const k = best(hit.caseId, hit.auf);
    // Check it: the slot solved, the cross and the other solved slots kept.
    const after = normalizeOrientation(applyAlg(state, k.alg));
    if (!slotSolved(after, slot) || !crossSolved(after) || done.some((d) => !slotSolved(after, d))) continue;
    out.push({ slot, caseId: k.caseId, alg: k.alg, htm: k.htm });
  }
  return out;
}
