import { describe, expect, test } from "bun:test";
import { isBlackFrame, sampleTimes } from "./black";

/** A 100-pixel picture with `lit` pixels at `bright` and the rest at `dark`. */
const frame = (lit: number, bright = 200, dark = 0) => Array.from({ length: 100 }, (_, i) => (i < lit ? [bright, bright, bright, 255] : [dark, dark, dark, 255])).flat();

describe("isBlackFrame", () => {
  test("black, video black and sensor noise are black", () => {
    expect(isBlackFrame(frame(0))).toBe(true);
    expect(isBlackFrame(frame(0, 0, 16))).toBe(true);
    expect(isBlackFrame(frame(50, 28, 5))).toBe(true);
    expect(isBlackFrame(frame(1))).toBe(true);
  });

  test("a dim picture is not", () => {
    expect(isBlackFrame(frame(30, 50, 10))).toBe(false);
    expect(isBlackFrame(frame(100))).toBe(false);
  });

  test("no picture is not called black", () => {
    expect(isBlackFrame([])).toBe(false);
  });
});

test("sampleTimes spreads over the clip", () => {
  expect(sampleTimes(10000)).toEqual([1, 3, 5, 7, 9]);
});
