/**
 * The Daily session: solves grouped by local calendar day, so progress reads by
 * date rather than by how many solves you happened to do. A day's solves come
 * from the Daily session of an event, plus old solves tagged `daily: N` by the
 * daily averages it replaced (`dailySolves` in `solves.ts` picks them). Pure
 * functions, no React, and no runtime import of `solves.ts` (the server uses this).
 */

import { resultValue } from "./events";
import type { Solve } from "./solves";
import { averageOf, bestAverage, linearRegression, trimmedAverage } from "./stats";

/** Sizes the old daily averages came in: the values `Solve.daily` may have. */
export const DAILY_SIZES = [5, 12, 25, 50];
/** Solves a day needs for an average, and to keep the streak going. */
export const DAILY_MIN = 5;

const DAY_MS = 86400000;

/** Local calendar day of a time, like `2026-10-22`. */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local midnight at the start of a day key. */
export function dayStart(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** The day key `offset` days from `key` (negative goes back). Safe across DST changes. */
export function shiftDay(key: string, offset: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + offset).getTime());
}

/** The ways to put one number on a day. Each is null without enough solves, and Infinity for a DNF. */
export type DailyScores = {
  /** Trimmed average of every solve, from `DAILY_MIN` solves up. */
  average: number | null;
  bestAo5: number | null;
  bestAo12: number | null;
  firstAo12: number | null;
};

export type DailyDay = DailyScores & {
  day: string;
  /** Oldest first. */
  solves: Solve[];
  /** Results that count, with penalties (DNF is Infinity). */
  times: number[];
};

/** Days with at least one solve, oldest first. */
export function dailyDays(solves: Solve[]): DailyDay[] {
  const byDay = new Map<string, Solve[]>();
  for (const s of solves) {
    const key = dayKey(s.at);
    const list = byDay.get(key);
    if (list) list.push(s);
    else byDay.set(key, [s]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, list]) => {
      list.sort((a, b) => a.at - b.at);
      const times = list.map(resultValue);
      return {
        day,
        solves: list,
        times,
        average: times.length >= DAILY_MIN ? trimmedAverage(times) : null,
        bestAo5: bestAverage(times, 5)?.value ?? null,
        bestAo12: bestAverage(times, 12)?.value ?? null,
        firstAo12: averageOf(times.slice(0, 12), 12),
      };
    });
}

/**
 * Days in a row with at least `DAILY_MIN` solves, up to today. A day that isn't
 * over yet doesn't break it: with today short, the streak counts back from yesterday.
 */
export function dailyStreak(days: DailyDay[], now = Date.now()): number {
  const done = new Set(days.filter((d) => d.solves.length >= DAILY_MIN).map((d) => d.day));
  let day = dayKey(now);
  if (!done.has(day)) day = shiftDay(day, -1);
  let n = 0;
  while (done.has(day)) {
    n++;
    day = shiftDay(day, -1);
  }
  return n;
}

/** Days with a real (non-DNF) average. */
export const scoredDays = (days: DailyDay[]) => days.filter((d): d is DailyDay & { average: number } => d.average !== null && Number.isFinite(d.average));

/**
 * Least-squares line through the days' averages against the date (x in epoch ms),
 * with the change per week and where the line will be 30 days after the last day.
 * Null with fewer than 3 days.
 */
export function dailyTrend(days: DailyDay[]) {
  const done = scoredDays(days);
  const fit = linearRegression(
    done.map((d) => dayStart(d.day)),
    done.map((d) => d.average),
  );
  if (!fit) return null;
  const last = dayStart(done.at(-1)!.day);
  return { ...fit, perWeek: fit.slope * 7 * DAY_MS, projected: fit.intercept + fit.slope * (last + 30 * DAY_MS) };
}

/** How the latest day with an average compares: a best day, and the change from the one before it. */
export function dailyBadges(days: DailyDay[]) {
  const done = scoredDays(days);
  const latest = done.at(-1);
  if (!latest) return null;
  const before = done.slice(0, -1);
  const previous = before.at(-1) ?? null;
  return {
    latest,
    isBest: before.length > 0 && before.every((d) => latest.average < d.average),
    previous,
    /** Negative is faster. */
    change: previous ? latest.average - previous.average : null,
  };
}
