import { expect, test } from "bun:test";
import { megaIdentity, megaIsSolved, megaScrambleApply, megaSlots, megaSolved } from "./megaminx";
import { scrambleFor } from "./scramble";

test("Pochmann moves undo and come back after five", () => {
  for (const m of ["R", "D"]) {
    expect(megaIsSolved(megaScrambleApply(megaSolved(), `${m}++ ${m}--`))).toBe(true);
    expect(megaIsSolved(megaScrambleApply(megaSolved(), Array(5).fill(`${m}++`).join(" ")))).toBe(true);
    expect(megaIsSolved(megaScrambleApply(megaSolved(), `${m}++`))).toBe(false);
  }
});

test("R++ keeps the L layer still, D++ the U layer", () => {
  const r = megaScrambleApply(megaIdentity(), "R++");
  const d = megaScrambleApply(megaIdentity(), "D--");
  megaSlots.forEach((s, i) => {
    if (s.piece.includes("L")) expect(r[i]).toBe(i);
    else if (!(s.piece.length === 1 && s.face === "DBR")) expect(r[i]).not.toBe(i);
    if (s.piece.includes("U")) expect(d[i]).toBe(i);
  });
});

test("a WCA scramble applies", () => {
  expect(megaIsSolved(megaScrambleApply(megaSolved(), scrambleFor("megaminx")))).toBe(false);
});
