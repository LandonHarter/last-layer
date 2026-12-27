import { beforeEach, describe, expect, test } from "bun:test";
import { dailyBadges, dailyDays, dailyStreak, dailyTrend, dayKey, dayStart, shiftDay } from "./daily";
import { addSession, addSolveTo, dailySolves, deleteSession, getTimerData, importTimerData, openDaily, restoreSession, type Penalty, type Solve } from "./solves";

let n = 0;
/** A solve at `hour` o'clock local time on the day `day`. */
const solve = (day: string, ms: number, opts: { hour?: number; daily?: number; penalty?: Penalty; session?: string } = {}): Solve => ({
  id: `s${n++}`,
  ms,
  penalty: opts.penalty ?? "none",
  scramble: "",
  at: dayStart(day) + (opts.hour ?? 12) * 3600000 + n,
  session: opts.session ?? "daily-3x3",
  daily: opts.daily,
});
/** Five solves on a day whose average is `avg`. */
const five = (day: string, avg: number) => [avg - 1000, avg, avg, avg, avg + 1000].map((ms) => solve(day, ms));

describe("days", () => {
  test("day keys are local calendar days", () => {
    const start = dayStart("2026-10-22");
    expect(dayKey(start)).toBe("2026-10-22");
    expect(dayKey(start - 1)).toBe("2026-10-21");
    expect(dayKey(start + 86400000 - 1)).toBe("2026-10-22");
  });

  test("shifting crosses months and years", () => {
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("dailyDays", () => {
  test("splits solves at local midnight, by when they finished", () => {
    const midnight = dayStart("2026-10-21");
    const days = dailyDays([
      { ...solve("2026-10-21", 20000), at: midnight },
      { ...solve("2026-10-20", 10000), at: midnight - 1 },
    ]);
    expect(days.map((d) => [d.day, d.times])).toEqual([
      ["2026-10-20", [10000]],
      ["2026-10-21", [20000]],
    ]);
  });

  test("under five solves there are no scores", () => {
    const [d] = dailyDays([1, 2, 3, 4].map((x) => solve("2026-10-20", x * 1000)));
    expect(d.solves).toHaveLength(4);
    expect([d.average, d.bestAo5, d.bestAo12, d.firstAo12]).toEqual([null, null, null, null]);
  });

  test("penalties count", () => {
    const day = "2026-10-20";
    const [d] = dailyDays([solve(day, 10000), solve(day, 10000, { penalty: "+2" }), solve(day, 10000), solve(day, 10000), solve(day, 10000, { penalty: "dnf" })]);
    // Drops a 10.00 and the DNF: (10 + 10 + 12) / 3.
    expect(d.average).toBeCloseTo(32000 / 3, 6);
  });

  test("the four scores", () => {
    // Twelve 20s, then five 10s.
    const times = [...Array(12).fill(20000), ...Array(5).fill(10000)];
    const [d] = dailyDays(times.map((ms) => solve("2026-10-20", ms)));
    expect(d.firstAo12).toBeCloseTo(20000, 6);
    expect(d.bestAo5).toBeCloseTo(10000, 6);
    // The last twelve: seven 20s and five 10s, one dropped each end.
    expect(d.bestAo12).toBeCloseTo((6 * 20000 + 4 * 10000) / 10, 6);
    expect(d.average).toBeCloseTo((11 * 20000 + 4 * 10000) / 15, 6);
  });
});

describe("dailyStreak", () => {
  const solves = [...five("2026-10-18", 10000), ...five("2026-10-20", 10000), ...five("2026-10-21", 10000)];
  const today = dayStart("2026-10-22") + 3600000;

  test("counts back from yesterday while today is short", () => {
    expect(dailyStreak(dailyDays(solves), today)).toBe(2);
    expect(dailyStreak(dailyDays([...solves, solve("2026-10-22", 1)]), today)).toBe(2);
  });

  test("a missed day, or one with four solves, ends it", () => {
    expect(dailyStreak(dailyDays(solves), dayStart("2026-10-24"))).toBe(0);
    expect(dailyStreak(dailyDays(solves.slice(0, -1)), today)).toBe(0);
  });

  test("today counts from its fifth solve, DNFs included", () => {
    const dnfs = [1, 2, 3, 4, 5].map(() => solve("2026-10-22", 1, { penalty: "dnf" }));
    expect(dailyStreak(dailyDays([...solves, ...dnfs]), today)).toBe(3);
  });
});

describe("trend and badges", () => {
  const solves = [...five("2026-10-01", 20000), ...five("2026-10-08", 19000), ...five("2026-10-15", 18000)];
  const days = dailyDays(solves);

  test("change per week from the dates, not the solve count", () => {
    const trend = dailyTrend(days)!;
    expect(trend.perWeek).toBeCloseTo(-1000, 0);
    expect(trend.projected).toBeLessThan(18000);
  });

  test("needs three days", () => {
    expect(dailyTrend(days.slice(0, 2))).toBeNull();
  });

  test("best day and change from the one before, skipping days without an average", () => {
    const b = dailyBadges(days)!;
    expect(b.isBest).toBe(true);
    expect(b.change).toBeCloseTo(-1000, 6);
    const slower = dailyBadges(dailyDays([...solves, solve("2026-10-16", 1), ...five("2026-10-17", 19500)]))!;
    expect(slower.isBest).toBe(false);
    expect(slower.change).toBeCloseTo(1500, 6);
  });
});

describe("the Daily session", () => {
  const time = { ms: 10000, penalty: "none" as const, scramble: "", at: 1 };
  const current = () => getTimerData().sessions.find((s) => s.id === getTimerData().current)!;
  beforeEach(() => {
    for (const s of getTimerData().sessions) deleteSession(s.id);
  });

  test("one session per event, made once", () => {
    openDaily("2x2");
    openDaily("3x3");
    openDaily("2x2");
    expect(current()).toMatchObject({ id: "daily-2x2", name: "Daily 2x2", event: "2x2", daily: true });
    expect(getTimerData().sessions.filter((s) => s.daily)).toHaveLength(2);
  });

  test("opens on the event last done in Daily, or the one you're on", () => {
    const normal = addSession("Big", "5x5");
    openDaily();
    expect(current().event).toBe("5x5");
    openDaily("4x4");
    addSolveTo("daily-4x4", time);
    addSolveTo(normal.id, time);
    addSession("Small", "2x2");
    openDaily();
    expect(current().event).toBe("4x4");
  });

  test("old tagged solves count under their session's event", () => {
    const s = addSession("Practice", "2x2");
    openDaily("2x2");
    addSolveTo("daily-2x2", time);
    importTimerData({ solves: [solve("2026-10-20", 1, { session: s.id, daily: 5 }), solve("2026-10-20", 1, { session: s.id })] });
    expect(dailySolves(getTimerData(), "2x2")).toHaveLength(2);
    expect(dailySolves(getTimerData(), "3x3")).toHaveLength(0);
  });

  test("deleting the last normal session leaves Main, and undo takes it away again", () => {
    openDaily("3x3");
    const [main] = getTimerData().sessions.filter((s) => !s.daily);
    const standIn = deleteSession(main.id);
    expect(standIn).not.toBeNull();
    expect(getTimerData().sessions.filter((s) => !s.daily).map((s) => s.name)).toEqual(["Main"]);
    expect(getTimerData().current).toBe("daily-3x3");
    restoreSession(main, [], false, standIn);
    expect(getTimerData().sessions.filter((s) => !s.daily)).toEqual([main]);
  });
});
