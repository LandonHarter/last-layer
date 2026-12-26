import { expect, test } from "bun:test";
import { scrambleFor } from "./scramble";
import { SKEWB_STICKERS, skewbApply, skewbIsSolved, skewbSolved } from "./skewb";

const ids = () => Uint8Array.from(SKEWB_STICKERS, (_, i) => i);

test("every turn comes back after three and moves half the puzzle", () => {
  for (const t of ["R", "U", "L", "B"]) {
    expect(skewbIsSolved(skewbApply(skewbSolved(), `${t} ${t} ${t}`))).toBe(true);
    expect(skewbIsSolved(skewbApply(skewbSolved(), `${t} ${t}'`))).toBe(true);
    // Three centres and four corners of three stickers.
    expect(skewbApply(ids(), t).filter((v, i) => v !== i).length).toBe(15);
  }
});

test("turns on different corners don't commute", () => {
  expect(skewbApply(skewbSolved(), "R U")).not.toEqual(skewbApply(skewbSolved(), "U R"));
});

test("a scramble undone is solved", () => {
  for (let i = 0; i < 20; i++) {
    const scramble = scrambleFor("skewb");
    const undo = scramble.split(" ").reverse().map((t) => (t.endsWith("'") ? t.slice(0, -1) : `${t}'`)).join(" ");
    expect(skewbIsSolved(skewbApply(skewbApply(skewbSolved(), scramble), undo))).toBe(true);
  }
});
