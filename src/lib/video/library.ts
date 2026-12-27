import { decodeMoves } from "../smartcube/moves";
import { identifyCases, splitsOf, type StepName } from "../smartcube/splits";
import type { Face } from "../cube";
import { isTimerEvent, type TimerEvent } from "../events";
import { effectiveMs, sessionEvent, type Session, type Solve } from "../solves";
import { buildTimeline } from "./timeline";

/**
 * The clip library: every saved clip joined with its solve, filtered and
 * sorted. Pure, so it can be tested; the page keeps the filters in the URL.
 */

/** A saved clip as `GET /api/clips` gives it. */
export type ClipRow = {
  solveId: string;
  mime: string;
  bytes: number;
  durationMs: number;
  stopMs: number | null;
  createdAt: string;
  posterUrl: string | null;
};

export type ClipEntry = ClipRow & {
  solve: Solve;
  session: Session | undefined;
  event: TimerEvent;
  /** Effective time: +2 added, DNF is Infinity. Multi-blind keeps its clock time. */
  time: number;
  /** OLL and PLL case: the solve's tag, or what a smart cube solve showed. */
  oll?: string;
  pll?: string;
  /** Whether the case came from the smart cube rather than a tag. */
  detected: { oll: boolean; pll: boolean };
};

const detectedCases = new WeakMap<Solve, { oll?: string; pll?: string }>();

/** OLL and PLL a smart cube solve went through, worked out once per solve. */
function casesOf(solve: Solve): { oll?: string; pll?: string } {
  if (!solve.moves) return {};
  let found = detectedCases.get(solve);
  if (!found) {
    try {
      found = identifyCases(solve.scramble, decodeMoves(solve.moves), splitsOf(solve));
    } catch {
      found = {};
    }
    detectedCases.set(solve, found);
  }
  return found;
}

/** Clips whose solve isn't in this account's data any more are left out. */
export function joinClips(rows: ClipRow[], solves: Solve[], sessions: Session[]): ClipEntry[] {
  const byId = new Map(solves.map((s) => [s.id, s]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  return rows.flatMap((row) => {
    const solve = byId.get(row.solveId);
    if (!solve) return [];
    const session = sessionById.get(solve.session);
    const found = solve.oll && solve.pll ? {} : casesOf(solve);
    return [
      {
        ...row,
        solve,
        session,
        event: sessionEvent(session),
        time: solve.cubesTried !== undefined && solve.penalty !== "dnf" ? solve.ms : effectiveMs(solve),
        oll: solve.oll ?? found.oll,
        pll: solve.pll ?? found.pll,
        detected: { oll: !solve.oll && !!found.oll, pll: !solve.pll && !!found.pll },
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// Metrics: every number a clip or its solve has. Each can sort the library
// (either way) and limit it to a range.

export type MetricKey =
  | "date"
  | "time"
  | "clock"
  | "inspection"
  | "turns"
  | "tps"
  | "cross"
  | "f2l"
  | "oll"
  | "pll"
  | "recog"
  | "ollRecog"
  | "pllRecog"
  | "length"
  | "size"
  | "saved";

export type Metric = {
  key: MetricKey;
  label: string;
  /** What the range inputs are typed in; values are converted with `scale`. */
  unit: "s" | "MB" | "turns" | "tps" | "date";
  /** Value in base units (ms, bytes, epoch ms …); undefined when the clip doesn't have it. */
  value: (e: ClipEntry) => number | undefined;
  /** Base units per typed unit (1000 for seconds). */
  scale: number;
  /** Which sort direction reads as "best first" is ascending for times. */
  ascLabel: string;
  descLabel: string;
};

const stepTime = (e: ClipEntry, name: StepName) => {
  const steps = splitsOf(e.solve)?.steps;
  if (!steps) return undefined;
  const i = steps.findIndex((s) => s.name === name);
  if (i < 0) return undefined;
  return steps[i].at - (i > 0 ? steps[i - 1].at : 0);
};
const stepRecog = (e: ClipEntry, name: StepName) => splitsOf(e.solve)?.steps.find((s) => s.name === name)?.recogMs;
const turnsOf = (e: ClipEntry) => (e.solve.moves ? decodeMoves(e.solve.moves).length : undefined);
const finite = (n: number) => (Number.isFinite(n) ? n : undefined);

const fastSlow = { ascLabel: "Fastest first", descLabel: "Slowest first" };
export const METRICS: Metric[] = [
  { key: "date", label: "Date", unit: "date", scale: 1, value: (e) => e.solve.at, ascLabel: "Oldest first", descLabel: "Newest first" },
  { key: "time", label: "Time", unit: "s", scale: 1000, value: (e) => e.time, ...fastSlow },
  { key: "clock", label: "Clock time (before penalty)", unit: "s", scale: 1000, value: (e) => e.solve.ms, ...fastSlow },
  { key: "inspection", label: "Inspection", unit: "s", scale: 1000, value: (e) => e.solve.inspectionMs, ascLabel: "Shortest first", descLabel: "Longest first" },
  { key: "turns", label: "Turns", unit: "turns", scale: 1, value: turnsOf, ascLabel: "Fewest first", descLabel: "Most first" },
  {
    key: "tps",
    label: "Turns per second",
    unit: "tps",
    scale: 1,
    value: (e) => {
      const n = turnsOf(e);
      return n && e.solve.ms > 0 ? (n / e.solve.ms) * 1000 : undefined;
    },
    ascLabel: "Slowest first",
    descLabel: "Fastest first",
  },
  { key: "cross", label: "Cross", unit: "s", scale: 1000, value: (e) => stepTime(e, "cross"), ...fastSlow },
  { key: "f2l", label: "F2L", unit: "s", scale: 1000, value: (e) => stepTime(e, "f2l"), ...fastSlow },
  { key: "oll", label: "OLL", unit: "s", scale: 1000, value: (e) => stepTime(e, "oll"), ...fastSlow },
  { key: "pll", label: "PLL", unit: "s", scale: 1000, value: (e) => stepTime(e, "pll"), ...fastSlow },
  {
    key: "recog",
    label: "Recognition, all steps",
    unit: "s",
    scale: 1000,
    value: (e) => {
      const steps = splitsOf(e.solve)?.steps.filter((s) => s.name !== "cross");
      return steps?.length ? steps.reduce((sum, s) => sum + s.recogMs, 0) : undefined;
    },
    ...fastSlow,
  },
  { key: "ollRecog", label: "OLL recognition", unit: "s", scale: 1000, value: (e) => stepRecog(e, "oll"), ...fastSlow },
  { key: "pllRecog", label: "PLL recognition", unit: "s", scale: 1000, value: (e) => stepRecog(e, "pll"), ...fastSlow },
  { key: "length", label: "Clip length", unit: "s", scale: 1000, value: (e) => (e.durationMs > 0 ? e.durationMs : undefined), ascLabel: "Shortest first", descLabel: "Longest first" },
  { key: "size", label: "File size", unit: "MB", scale: 1024 * 1024, value: (e) => e.bytes, ascLabel: "Smallest first", descLabel: "Largest first" },
  { key: "saved", label: "Date saved", unit: "date", scale: 1, value: (e) => finite(Date.parse(e.createdAt)), ascLabel: "Oldest first", descLabel: "Newest first" },
];
export const METRIC_BY_KEY = new Map(METRICS.map((m) => [m.key, m]));
export const isMetricKey = (k: unknown): k is MetricKey => METRIC_BY_KEY.has(k as MetricKey);

/** A range on one metric, in base units; either end may be open. */
export type Range = { min?: number; max?: number };

export type SortDir = "asc" | "desc";
export type Penalty = Solve["penalty"];
/** Cross colour of a smart cube solve, by the face it was on in the cube's own frame (white up, green front). */
export const CROSS_COLORS: Record<Face, string> = { U: "White", D: "Yellow", F: "Green", B: "Blue", R: "Red", L: "Orange" };

/** `"any"` (or missing) matches every clip, `"none"` only clips without a case, otherwise a case id. */
export type CaseFilter = string;
export type YesNo = "yes" | "no";

export type ClipFilters = {
  /** Words that must all appear in the scramble, the session name or the case names. */
  text?: string;
  event?: TimerEvent;
  session?: string;
  oll?: CaseFilter;
  pll?: CaseFilter;
  /** Penalties to show; missing or empty shows every one. */
  penalties?: Penalty[];
  cross?: Face;
  /** Smart cube solves (they have turns and splits). */
  smart?: YesNo;
  /** Done in the Daily session, or counted toward an old daily average. */
  daily?: YesNo;
  /** Had inspection. */
  inspected?: YesNo;
  format?: "webm" | "mp4";
  ranges: Partial<Record<MetricKey, Range>>;
  sort: MetricKey;
  dir: SortDir;
};

export const DEFAULT_FILTERS: ClipFilters = { ranges: {}, sort: "date", dir: "desc" };

const startOfDay = (date: string) => new Date(`${date}T00:00:00`).getTime();

function caseMatches(filter: CaseFilter | undefined, id: string | undefined) {
  if (!filter || filter === "any") return true;
  if (filter === "none") return !id;
  return id === filter;
}

const yesNo = (want: YesNo | undefined, has: boolean) => !want || (want === "yes") === has;
const normalize = (s: string) => s.toLowerCase().replace(/[\s-]+/g, " ").trim();

/** `caseName` turns a case id into its name for the text search. */
export function filterClips(entries: ClipEntry[], f: ClipFilters, caseName: (id: string) => string = (id) => id): ClipEntry[] {
  const words = f.text ? normalize(f.text).split(" ").filter(Boolean) : [];
  const ranges = Object.entries(f.ranges).flatMap(([k, r]) => {
    const m = METRIC_BY_KEY.get(k as MetricKey);
    return m && r && (r.min !== undefined || r.max !== undefined) ? [{ m, r }] : [];
  });
  return entries.filter((e) => {
    if (f.event && e.event !== f.event) return false;
    if (f.session && e.solve.session !== f.session) return false;
    if (!caseMatches(f.oll, e.oll) || !caseMatches(f.pll, e.pll)) return false;
    if (f.penalties?.length && !f.penalties.includes(e.solve.penalty)) return false;
    if (f.cross && splitsOf(e.solve)?.cross !== f.cross) return false;
    if (!yesNo(f.smart, !!e.solve.moves) || !yesNo(f.daily, !!(e.solve.daily || e.session?.daily)) || !yesNo(f.inspected, e.solve.inspectionMs !== undefined)) return false;
    if (f.format && !e.mime.endsWith(f.format)) return false;
    for (const { m, r } of ranges) {
      const v = m.value(e);
      if (v === undefined || !Number.isFinite(v)) return false;
      if ((r.min !== undefined && v < r.min) || (r.max !== undefined && v > r.max)) return false;
    }
    if (words.length) {
      const hay = normalize([e.solve.scramble, e.session?.name ?? "", e.oll ? caseName(e.oll) : "", e.pll ? caseName(e.pll) : "", e.oll ?? "", e.pll ?? ""].join(" "));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Sorted by one metric. Clips without it (and DNFs on times) always go last. */
export function sortClips(entries: ClipEntry[], key: MetricKey, dir: SortDir): ClipEntry[] {
  const m = METRIC_BY_KEY.get(key) ?? METRIC_BY_KEY.get("date")!;
  const sign = dir === "asc" ? 1 : -1;
  return entries
    .map((e) => ({ e, v: m.value(e) }))
    .sort((a, b) => {
      const av = a.v !== undefined && Number.isFinite(a.v) ? a.v : null;
      const bv = b.v !== undefined && Number.isFinite(b.v) ? b.v : null;
      if (av === null || bv === null) return av === bv ? b.e.solve.at - a.e.solve.at : av === null ? 1 : -1;
      return av === bv ? b.e.solve.at - a.e.solve.at : (av - bv) * sign;
    })
    .map((x) => x.e);
}

/** Case ids that appear in these clips, for the filter menus. */
export function casesIn(entries: ClipEntry[], step: "oll" | "pll"): string[] {
  return [...new Set(entries.flatMap((e) => (e[step] ? [e[step]!] : [])))];
}

/** Metrics that at least one of these clips has, so the menus don't offer empty ones. */
export const metricsIn = (entries: ClipEntry[]) => METRICS.filter((m) => entries.some((e) => m.value(e) !== undefined));

// ---------------------------------------------------------------------------
// Filters in the URL. Ranges are typed units (seconds, MB), `r.time=10~15`.

const num = (v: string | undefined) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const oneOf = <T extends string>(v: string | null, all: readonly T[]) => (all.includes(v as T) ? (v as T) : undefined);
const PENALTIES: Penalty[] = ["none", "+2", "dnf"];
const FACES = Object.keys(CROSS_COLORS) as Face[];

/** Dates in a range are typed as `YYYY-MM-DD`; other units are scaled. */
function rangeFromText(m: Metric, text: string): Range | undefined {
  const [lo, hi] = text.split("~");
  const parse = (v: string | undefined) => (m.unit === "date" ? (date(v ?? null) ? startOfDay(v!) : undefined) : num(v) === undefined ? undefined : num(v)! * m.scale);
  const r: Range = { min: parse(lo), max: parse(hi) };
  if (m.unit === "date" && r.max !== undefined) r.max += 86_400_000 - 1;
  return r.min === undefined && r.max === undefined ? undefined : r;
}

/** A range value as typed in its unit (or `YYYY-MM-DD` for dates). */
export function rangeText(m: Metric, v: number | undefined): string {
  if (v === undefined) return "";
  if (m.unit === "date") {
    const d = new Date(v);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return String(Math.round((v / m.scale) * 1000) / 1000);
}

/** Parse a typed range end in the metric's unit; undefined when blank or not a number. */
export function rangeValue(m: Metric, text: string, end: "min" | "max"): number | undefined {
  const r = rangeFromText(m, end === "min" ? `${text}~` : `~${text}`);
  return r?.[end];
}

export function filtersFromParams(p: URLSearchParams): ClipFilters {
  const ranges: ClipFilters["ranges"] = {};
  for (const [k, v] of p) {
    if (!k.startsWith("r.")) continue;
    const m = METRIC_BY_KEY.get(k.slice(2) as MetricKey);
    const r = m && rangeFromText(m, v);
    if (m && r) ranges[m.key] = r;
  }
  const sort = p.get("sort");
  const penalties = (p.get("penalty") ?? "").split(",").filter((x): x is Penalty => PENALTIES.includes(x as Penalty));
  return {
    text: p.get("q") ?? undefined,
    // The parameter is older than events, and a puzzle's id is its event's.
    event: isTimerEvent(p.get("puzzle")) ? (p.get("puzzle") as TimerEvent) : undefined,
    session: p.get("session") ?? undefined,
    oll: p.get("oll") ?? undefined,
    pll: p.get("pll") ?? undefined,
    penalties: penalties.length ? penalties : undefined,
    cross: oneOf(p.get("cross"), FACES),
    smart: oneOf(p.get("smart"), ["yes", "no"] as const),
    daily: oneOf(p.get("daily"), ["yes", "no"] as const),
    inspected: oneOf(p.get("inspected"), ["yes", "no"] as const),
    format: oneOf(p.get("format"), ["webm", "mp4"] as const),
    ranges,
    sort: isMetricKey(sort) ? sort : "date",
    dir: p.get("dir") === "asc" ? "asc" : "desc",
  };
}

export function paramsFromFilters(f: ClipFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.text?.trim()) p.set("q", f.text.trim());
  if (f.event) p.set("puzzle", f.event);
  if (f.session) p.set("session", f.session);
  if (f.oll && f.oll !== "any") p.set("oll", f.oll);
  if (f.pll && f.pll !== "any") p.set("pll", f.pll);
  if (f.penalties?.length) p.set("penalty", f.penalties.join(","));
  if (f.cross) p.set("cross", f.cross);
  if (f.smart) p.set("smart", f.smart);
  if (f.daily) p.set("daily", f.daily);
  if (f.inspected) p.set("inspected", f.inspected);
  if (f.format) p.set("format", f.format);
  for (const m of METRICS) {
    const r = f.ranges[m.key];
    if (!r || (r.min === undefined && r.max === undefined)) continue;
    p.set(`r.${m.key}`, `${rangeText(m, r.min)}~${rangeText(m, r.max)}`);
  }
  if (f.sort !== "date") p.set("sort", f.sort);
  if (f.dir !== "desc") p.set("dir", f.dir);
  return p;
}

/** How many filters are on (sort not counted). */
export function activeFilters(f: ClipFilters): number {
  const p = paramsFromFilters({ ...f, sort: "date", dir: "desc" });
  return [...p.keys()].length;
}

// ---------------------------------------------------------------------------
// Export window

/** Extra seconds kept around the solve when trimming. */
export const TRIM_BEFORE_MS = 500;
export const TRIM_AFTER_MS = 1000;

/** The part of the clip from inspection (or the clock start) to just after the stop, in ms. */
export function trimWindow(solve: Solve, stopMs: number | null, durationMs: number, tailMs = 3000): { start: number; end: number } {
  const tl = buildTimeline(solve, stopMs, durationMs, tailMs);
  const start = Math.max(0, (tl.inspectStart ?? tl.clockStart) - TRIM_BEFORE_MS);
  const end = Math.min(durationMs, tl.stop + TRIM_AFTER_MS);
  return end > start ? { start, end } : { start: 0, end: durationMs };
}

/** A file name for a downloaded clip: `solve-12.34-2026-12-11.mp4`. */
export function clipFileName(solve: Solve, ext: string, trimmed = false): string {
  const d = new Date(solve.at);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const time = solve.penalty === "dnf" ? "DNF" : `${(effectiveMs(solve) / 1000).toFixed(2)}${solve.penalty === "+2" ? "+" : ""}`;
  return `solve-${time}-${day}${trimmed ? "-trim" : ""}.${ext}`;
}
