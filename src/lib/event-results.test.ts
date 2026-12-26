import { expect, test } from "bun:test";
import { isTimerEvent, resultValue } from "./events";
import { formatSolve, formatValue, sessionEvent, sessionPuzzle, type Solve } from "./solves";
import { averageOf } from "./stats";
import { cleanSolve, MAX_SCRAMBLE } from "./user-data";

const solve = (s: Partial<Solve>): Solve => ({ id: "a", ms: 10000, penalty: "none", scramble: "R", at: 1, session: "main", ...s });

test("sessions from before events keep their puzzle", () => {
  expect(sessionEvent({ id: "a", name: "A" })).toBe("3x3");
  expect(sessionEvent({ id: "a", name: "A", puzzle: "skewb" })).toBe("skewb");
  expect(sessionPuzzle({ id: "a", name: "A", puzzle: "3x3", event: "4x4-bld" })).toBe("4x4");
  expect(isTimerEvent("toString")).toBe(false);
});

test("results read the way their event writes them", () => {
  expect(formatSolve(solve({ penalty: "+2" }))).toBe("12.00+");
  expect(formatSolve(solve({ moveCount: 28 }))).toBe("28");
  expect(formatSolve(solve({ cubesTried: 6, cubesSolved: 5, ms: 1930400 }))).toBe("5/6 32:10");
  expect(formatSolve(solve({ cubesTried: 2, cubesSolved: 1, penalty: "dnf" }))).toBe("DNF (1/2)");
  expect(formatSolve(solve({ cubesTried: 20, cubesSolved: 20, ms: 3600000 }))).toBe("20/20 1:00:00");
  const moves = [28, 27, 27].map((moveCount) => resultValue(solve({ moveCount })));
  expect(formatValue(averageOf(moves, 3), "moves")).toBe("27.33");
  expect(formatValue(28000, "moves")).toBe("28");
  expect(formatValue(Infinity, "moves")).toBe("DNF");
});

test("a sync keeps the new fields and drops nonsense", () => {
  expect(cleanSolve(solve({ memoMs: 4000.4 }))!.memoMs).toBe(4000);
  expect(cleanSolve(solve({ moveCount: 28 }))!.moveCount).toBe(28);
  expect(cleanSolve(solve({ moveCount: -1 }))!.moveCount).toBeUndefined();
  expect(cleanSolve(solve({ cubesTried: 5, cubesSolved: 9 }))).toMatchObject({ cubesTried: 5, cubesSolved: 5 });
  expect(cleanSolve(solve({ cubesSolved: 3 }))!.cubesSolved).toBeUndefined();
  expect(cleanSolve(solve({ cubesTried: 1000 }))!.cubesTried).toBeUndefined();
  const long = "R U ".repeat(MAX_SCRAMBLE / 4);
  expect(cleanSolve(solve({ scramble: long }))!.scramble).toBe(long);
  expect(cleanSolve(solve({ scramble: `${long}x` }))!.scramble).toBe("");
});
