import { clockApply, type ClockState } from "./clock";

/**
 * A beginner's Clock method, fourteen turns at most: line up the cross of one
 * side and set it to 12, turn the clock over, line up that cross, match each
 * corner to it, and set everything to 12. No side ever has to be redone, since
 * a side's cross moves only with its own pins.
 */

export type ClockStep = {
  /** Which pins go up. */
  pins: string;
  /** What to turn until. */
  until: string;
  /** The turn in WCA notation, or "" when it's already there. */
  turn: string;
  /** The clock after it. */
  after: ClockState;
  /** Turn the clock over before this step. */
  flip: boolean;
};

const CENTRE = 4;
// Each step raises the two pins away from one edge, so that edge waits while the centre comes to it.
const CROSS: { up: string; pins: string; edge: number; until: string }[] = [
  { up: "D", pins: "Bottom two up", edge: 1, until: "the centre matches the top edge" },
  { up: "U", pins: "Top two up", edge: 7, until: "the centre matches the bottom edge" },
  { up: "R", pins: "Right two up", edge: 3, until: "the centre matches the left edge" },
  { up: "L", pins: "Left two up", edge: 5, until: "the centre matches the right edge" },
];
// Three pins up: scrambles never use it, but it's one push in the hand.
const CORNERS: { dial: number; name: string }[] = [
  { dial: 0, name: "top left" },
  { dial: 2, name: "top right" },
  { dial: 8, name: "bottom right" },
  { dial: 6, name: "bottom left" },
];

/** Hours to turn, the short way round: -5 to 6. */
const short = (hours: number) => {
  const h = ((hours % 12) + 12) % 12;
  return h > 6 ? h - 12 : h;
};
const write = (hours: number) => (hours ? `${Math.abs(hours)}${hours > 0 ? "+" : "-"}` : "");

/** Turn everything but one corner. ALL and then that corner's own share taken back, as a state change. */
function allBut(state: ClockState, dial: number, hours: number): ClockState {
  const all = clockApply(state, `ALL${write(hours)}`);
  const sides: ClockState["sides"] = [[...all.sides[0]], [...all.sides[1]]];
  const behind = { 0: 2, 2: 0, 6: 8, 8: 6 }[dial]!;
  sides[state.facing][dial] = state.sides[state.facing][dial];
  sides[state.facing ? 0 : 1][behind] = state.sides[state.facing ? 0 : 1][behind];
  return { sides, facing: state.facing };
}

export function clockSteps(start: ClockState): ClockStep[] {
  const steps: ClockStep[] = [];
  let state = start;
  let flip = false;
  const add = (s: Omit<ClockStep, "after" | "flip">, after: ClockState) => {
    steps.push({ ...s, after, flip });
    state = after;
    flip = false;
  };
  const dials = () => state.sides[state.facing];
  const cross = () => {
    for (const { up, pins, edge, until } of CROSS) {
      const by = short(dials()[edge] - dials()[CENTRE]);
      add({ pins, until, turn: write(by) }, by ? clockApply(state, `${up}${write(by)}`) : state);
    }
  };
  const twelve = () => {
    const by = short(-dials()[CENTRE]);
    add({ pins: "All four up", until: "the centre points to 12", turn: write(by) }, by ? clockApply(state, `ALL${write(by)}`) : state);
  };

  cross();
  twelve();
  state = clockApply(state, "y2");
  flip = true;
  cross();
  for (const { dial, name } of CORNERS) {
    const by = short(dials()[dial] - dials()[CENTRE]);
    add({ pins: `All up but the ${name}`, until: `the cross matches the ${name} corner`, turn: write(by) }, by ? allBut(state, dial, by) : state);
  }
  twelve();
  return steps;
}
