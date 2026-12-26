import { describe, expect, test } from "bun:test";
import type { Session, Solve } from "../solves";
import { DEFAULT_FILTERS, activeFilters, clipFileName, filterClips, filtersFromParams, joinClips, paramsFromFilters, sortClips, trimWindow, type ClipFilters, type ClipRow } from "./library";

const day = (d: string) => new Date(`${d}T12:00:00`).getTime();
const solve = (id: string, extra: Partial<Solve> = {}): Solve => ({ id, ms: 10000, penalty: "none", scramble: "R U F", at: day("2026-12-01"), session: "main", ...extra });
const row = (solveId: string, extra: Partial<ClipRow> = {}): ClipRow => ({ solveId, mime: "video/webm", bytes: 1_000_000, durationMs: 15000, stopMs: 12000, createdAt: "2026-12-01T12:00:00.000Z", posterUrl: null, ...extra });

const sessions: Session[] = [
  { id: "main", name: "Main" },
  { id: "two", name: "Two by two", puzzle: "2x2" },
];
const solves = [
  solve("a", { ms: 9000, pll: "pll-t", oll: "oll-21" }),
  solve("b", { ms: 12000, penalty: "+2", at: day("2026-12-03"), inspectionMs: 7000 }),
  solve("c", { ms: 8000, penalty: "dnf", at: day("2026-12-05") }),
  solve("d", { ms: 4000, session: "two", scramble: "R2 U' F", daily: 5 }),
];
const rows = [row("a", { bytes: 3_000_000 }), row("b"), row("c", { mime: "video/mp4" }), row("d"), row("gone")];
const entries = joinClips(rows, solves, sessions);
const ids = (es: { solveId: string }[]) => es.map((e) => e.solveId);
const f = (change: Partial<ClipFilters>): ClipFilters => ({ ...DEFAULT_FILTERS, ...change });

describe("joinClips", () => {
  test("drops clips whose solve is gone and adds puzzle and time", () => {
    expect(ids(entries)).toEqual(["a", "b", "c", "d"]);
    expect(entries.find((e) => e.solveId === "d")!.event).toBe("2x2");
    expect(entries.find((e) => e.solveId === "b")!.time).toBe(14000);
    expect(entries.find((e) => e.solveId === "c")!.time).toBe(Infinity);
  });
});

describe("filterClips", () => {
  test("puzzle, session and cases", () => {
    expect(ids(filterClips(entries, f({ event: "2x2" })))).toEqual(["d"]);
    expect(ids(filterClips(entries, f({ session: "main" })))).toEqual(["a", "b", "c"]);
    expect(ids(filterClips(entries, f({ pll: "pll-t" })))).toEqual(["a"]);
    expect(ids(filterClips(entries, f({ pll: "none" })))).toEqual(["b", "c", "d"]);
  });

  test("penalties, yes/no properties and format", () => {
    expect(ids(filterClips(entries, f({ penalties: ["none", "+2"] })))).toEqual(["a", "b", "d"]);
    expect(ids(filterClips(entries, f({ inspected: "yes" })))).toEqual(["b"]);
    expect(ids(filterClips(entries, f({ daily: "yes" })))).toEqual(["d"]);
    expect(ids(filterClips(entries, f({ format: "mp4" })))).toEqual(["c"]);
    expect(ids(filterClips(entries, f({ smart: "yes" })))).toEqual([]);
  });

  test("ranges on any number leave out clips without it and DNFs on times", () => {
    expect(ids(filterClips(entries, f({ ranges: { time: { min: 8000, max: 15000 } } })))).toEqual(["a", "b"]);
    expect(ids(filterClips(entries, f({ ranges: { inspection: { max: 10000 } } })))).toEqual(["b"]);
    expect(ids(filterClips(entries, f({ ranges: { date: { min: day("2026-12-02") } } })))).toEqual(["b", "c"]);
  });

  test("text matches scramble, session and case names", () => {
    expect(ids(filterClips(entries, f({ text: "R2" })))).toEqual(["d"]);
    expect(ids(filterClips(entries, f({ text: "two by" })))).toEqual(["d"]);
    expect(ids(filterClips(entries, f({ text: "t perm" }), (id) => (id === "pll-t" ? "T perm" : id)))).toEqual(["a"]);
  });
});

describe("sortClips", () => {
  test("times either way, DNFs last both ways", () => {
    expect(ids(sortClips(entries, "time", "asc"))).toEqual(["d", "a", "b", "c"]);
    expect(ids(sortClips(entries, "time", "desc"))).toEqual(["b", "a", "d", "c"]);
  });

  test("missing values go last", () => {
    expect(ids(sortClips(entries, "inspection", "asc"))[0]).toBe("b");
    expect(ids(sortClips(entries, "size", "desc"))[0]).toBe("a");
  });
});

describe("URL", () => {
  test("round trip", () => {
    const filters = f({ text: "R2", event: "3x3", oll: "oll-21", penalties: ["none", "dnf"], smart: "no", format: "webm", ranges: { time: { min: 8000, max: 12500 }, date: { min: new Date("2026-12-02T00:00:00").getTime() } }, sort: "cross", dir: "asc" });
    const back = filtersFromParams(paramsFromFilters(filters));
    expect(back).toEqual(filters);
    expect(paramsFromFilters(filters).get("r.time")).toBe("8~12.5");
  });

  test("defaults leave the URL empty", () => {
    expect(paramsFromFilters(DEFAULT_FILTERS).toString()).toBe("");
    expect(activeFilters(DEFAULT_FILTERS)).toBe(0);
    expect(filtersFromParams(new URLSearchParams("sort=bogus&r.nope=1~2"))).toEqual(DEFAULT_FILTERS);
  });
});

describe("export helpers", () => {
  test("trim runs from inspection to just after the stop", () => {
    expect(trimWindow(solve("x", { inspectionMs: 5000 }), 20000, 23000)).toEqual({ start: 4500, end: 21000 });
    expect(trimWindow(solve("x"), 12000, 12500)).toEqual({ start: 1500, end: 12500 });
  });

  test("file names", () => {
    expect(clipFileName(solve("x", { at: new Date(2026, 11, 1).getTime() }), "mp4")).toBe("solve-10.00-2026-12-01.mp4");
    expect(clipFileName(solve("x", { penalty: "dnf", at: new Date(2026, 11, 1).getTime() }), "webm", true)).toBe("solve-DNF-2026-12-01-trim.webm");
  });
});
