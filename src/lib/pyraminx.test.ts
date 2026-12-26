import { expect, test } from "bun:test";
import { PYRA_FACES, PYRA_STICKERS, pyraApply, pyraIsSolved, pyraSolved } from "./pyraminx";
import { scrambleFor } from "./scramble";

const ids = () => Uint8Array.from(PYRA_STICKERS, (_, i) => i);
const moved = (alg: string) => pyraApply(ids(), alg).filter((v, i) => v !== i).length;

test("every turn comes back after three", () => {
  for (const t of ["U", "L", "R", "B", "u", "l", "r", "b"]) {
    expect(pyraIsSolved(pyraApply(pyraSolved(), `${t} ${t} ${t}`))).toBe(true);
    expect(pyraIsSolved(pyraApply(pyraSolved(), `${t} ${t}'`))).toBe(true);
    expect(pyraIsSolved(pyraApply(pyraSolved(), t))).toBe(false);
  }
});

test("a tip moves three stickers, a layer twelve", () => {
  expect(moved("u")).toBe(3);
  expect(moved("U")).toBe(12);
  expect(moved("B")).toBe(12);
});

test("U turns clockwise seen from above: the front's top goes to the left face", () => {
  const s = pyraApply(pyraSolved(), "u");
  const F = PYRA_FACES.indexOf("F");
  // The L face's tip at U is its first sticker (weight on U).
  const lTip = PYRA_STICKERS.findIndex((st) => st.face === "L" && st.tri.some((w) => w[0] === 3));
  expect(s[lTip]).toBe(F);
});

test("a scramble undone is solved", () => {
  for (let i = 0; i < 20; i++) {
    const scramble = scrambleFor("pyraminx");
    const undo = scramble.split(" ").reverse().map((t) => (t.endsWith("'") ? t.slice(0, -1) : `${t}'`)).join(" ");
    expect(pyraIsSolved(pyraApply(pyraApply(pyraSolved(), scramble), undo))).toBe(true);
  }
});
