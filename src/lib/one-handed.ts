import { splitMoves } from "./notation";

/**
 * Which 3x3 algorithms suit one hand (the left, the usual one): the ring
 * finger and thumb reach R, U and, less easily, D and F. L and B need a
 * regrip, and M, E, S and l a table or a second hand.
 */
const EASY = /^(R|r|Rw|U|u|Uw|D|F|x|y|z)(2|')?$/;

export function suitsOneHand(alg: string): boolean {
  const moves = splitMoves(alg);
  const count = (re: RegExp) => moves.filter((m) => re.test(m)).length;
  // A turn of the whole cube only costs something in the middle of an algorithm.
  const midway = moves.slice(1, -1).filter((m) => /^[xyz]/.test(m)).length;
  return moves.every((m) => EASY.test(m)) && count(/^F/) <= 4 && count(/^D/) <= 4 && midway <= 1;
}

/** How hard an algorithm is with one hand; lower is easier. For picking a default. */
export const oneHandCost = (alg: string): number =>
  splitMoves(alg).reduce((sum, m) => {
    const base = m.replace(/[2']/g, "");
    return sum + ({ R: 1, U: 1, r: 1.1, Rw: 1.1, D: 1.6, F: 1.9, u: 2, Uw: 2, x: 1, z: 1, y: 1.5 }[base] ?? 4) + (m.includes("2") ? 0.35 : 0);
  }, 0);

/** The algorithm to start with one-handed: the easiest that suits, or undefined when none does. */
export function bestOneHanded(algs: string[]): string | undefined {
  return algs.filter(suitsOneHand).sort((a, b) => oneHandCost(a) - oneHandCost(b))[0];
}
