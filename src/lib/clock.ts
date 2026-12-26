/**
 * Clock simulator and scrambles, in WCA notation (Regulations 12g). Hold 12 on
 * top. `UR3+` means: push the named pins up, turn a wheel next to one of them
 * three hours clockwise, push every pin back down. `y2` turns the clock over,
 * keeping 12 on top.
 *
 * Dials are numbered by rows from the top left, as seen from that side. A
 * corner dial is one gear with the corner behind it, so it shows the opposite
 * turn there; edge and centre dials belong to one side only.
 */

export type ClockState = {
  /** Hours from 12 (0 to 11), nine a side. Side 0 faces you before the scramble. */
  sides: [number[], number[]];
  /** Which side faces you now. */
  facing: 0 | 1;
};

export const clockSolved = (): ClockState => ({ sides: [Array(9).fill(0), Array(9).fill(0)], facing: 0 });

/** The four dials each pin drives when it's up. */
const PIN: Record<string, number[]> = { UL: [0, 1, 3, 4], UR: [1, 2, 4, 5], DL: [3, 4, 6, 7], DR: [4, 5, 7, 8] };
const PINS_UP: Record<string, string[]> = {
  UR: ["UR"],
  DR: ["DR"],
  DL: ["DL"],
  UL: ["UL"],
  U: ["UL", "UR"],
  R: ["UR", "DR"],
  D: ["DL", "DR"],
  L: ["UL", "DL"],
  ALL: ["UL", "UR", "DL", "DR"],
};
// The same corner from the other side: left and right swap.
const BEHIND: Record<number, number> = { 0: 2, 2: 0, 6: 8, 8: 6 };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function clockApply(state: ClockState, alg: string): ClockState {
  const sides: [number[], number[]] = [[...state.sides[0]], [...state.sides[1]]];
  let facing = state.facing;
  for (const token of alg.split(/\s+/).filter(Boolean)) {
    if (token === "y2") {
      facing = facing === 0 ? 1 : 0;
      continue;
    }
    const m = /^(UR|DR|DL|UL|U|R|D|L|ALL)(\d{1,2})([+-])$/.exec(token);
    if (!m || Number(m[2]) > 12) throw new Error(`Unknown turn ${token}`);
    const by = Number(m[2]) * (m[3] === "+" ? 1 : -1);
    const front = sides[facing];
    const back = sides[facing === 0 ? 1 : 0];
    for (const dial of new Set(PINS_UP[m[1]].flatMap((p) => PIN[p]))) {
      front[dial] = mod12(front[dial] + by);
      if (dial in BEHIND) back[BEHIND[dial]] = mod12(back[BEHIND[dial]] - by);
    }
  }
  return { sides, facing };
}

export const clockIsSolved = (s: ClockState) => s.sides.every((side) => side.every((h) => h === 0));

const FIRST = ["UR", "DR", "DL", "UL", "U", "R", "D", "L", "ALL"];
const SECOND = ["U", "R", "D", "L", "ALL"];

/**
 * A random-state scramble. The fourteen turns are independent and together
 * reach each of the 12^14 states exactly once, so fourteen even draws are one
 * even draw from the states.
 */
export function clockScramble(random: () => number = Math.random): string {
  for (;;) {
    const amounts = [...FIRST, ...SECOND].map(() => Math.floor(random() * 12) - 5);
    // WCA 4b3: a state one turn from solved doesn't count.
    if (amounts.filter((a) => a !== 0).length < 2) continue;
    const turn = (pin: string, a: number) => `${pin}${Math.abs(a)}${a < 0 ? "-" : "+"}`;
    return [...FIRST.map((p, i) => turn(p, amounts[i])), "y2", ...SECOND.map((p, i) => turn(p, amounts[FIRST.length + i]))].join(" ");
  }
}
