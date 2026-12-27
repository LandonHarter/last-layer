"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CalendarHeatmap, Legend, TrendChart, type CalendarDay, type TrendPoint } from "@/components/analyze/charts";
import { Panel } from "@/components/analyze/tests";
import { EventSelect } from "@/components/event-select";
import { DAILY_MIN, dailyBadges, dailyDays, dailyStreak, dailyTrend, dayStart, scoredDays, type DailyScores } from "@/lib/daily";
import { EVENT_IDS, EVENTS, eventName, type ResultUnit, type TimerEvent } from "@/lib/events";
import { dailySolves, formatValue, sessionEvent, type Session, type Solve } from "@/lib/solves";

const longDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

const LINES: { id: keyof DailyScores; label: string; stroke: string; swatch: string; dot: string }[] = [
  { id: "average", label: "Average of all solves", stroke: "stroke-chart-1", swatch: "bg-chart-1", dot: "fill-chart-1" },
  { id: "bestAo5", label: "Best ao5", stroke: "stroke-chart-2", swatch: "bg-chart-2", dot: "fill-chart-2" },
  { id: "bestAo12", label: "Best ao12", stroke: "stroke-chart-3", swatch: "bg-chart-3", dot: "fill-chart-3" },
  { id: "firstAo12", label: "First ao12", stroke: "stroke-chart-4", swatch: "bg-chart-4", dot: "fill-chart-4" },
];

/** "1.20 s", "0.67 moves". */
const amount = (v: number, unit: ResultUnit) => `${formatValue(Math.abs(v), unit)} ${unit === "moves" ? "moves" : "s"}`;
/** "1.20 s faster", "0.67 moves more". */
const change = (v: number, unit: ResultUnit) => `${amount(v, unit)} ${unit === "moves" ? (v < 0 ? "fewer" : "more") : v < 0 ? "faster" : "slower"}`;

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * The Daily session by date, one event at a time: a line per way of scoring a
 * day, a calendar, the streak. Hidden until an event with averages has a day.
 */
export function DailySection({ solves, sessions, near }: { solves: Solve[]; sessions: Session[]; /** Start on this session's event if Daily has it. */ near?: string }) {
  const [picked, setPicked] = useState<TimerEvent | null>(null);
  const [shown, setShown] = useState<Set<keyof DailyScores>>(new Set(["average", "bestAo5", "bestAo12"]));
  const events = useMemo(() => {
    const byId = new Map(sessions.map((s) => [s.id, s]));
    const used = new Set(solves.filter((s) => s.daily || byId.get(s.session)?.daily).map((s) => sessionEvent(byId.get(s.session))));
    // Multi-blind has no averages.
    return EVENT_IDS.filter((e) => used.has(e) && EVENTS[e].unit !== "multi");
  }, [solves, sessions]);
  const nearEvent = sessionEvent(sessions.find((s) => s.id === near));
  const event = picked && events.includes(picked) ? picked : events.includes(nearEvent) ? nearEvent : events[0];
  const days = useMemo(() => (event ? dailyDays(dailySolves({ solves, sessions }, event)) : []), [solves, sessions, event]);
  if (!event) return null;

  const { unit } = EVENTS[event];
  const show = (v: number | null | undefined) => formatValue(v, unit);
  const done = scoredDays(days);
  const trend = dailyTrend(days);
  const badges = dailyBadges(days);
  const streak = dailyStreak(days);
  const plural = (n: number) => `${n} ${n === 1 ? "solve" : "solves"}`;

  const points: TrendPoint[] = days.map((d) => ({ x: dayStart(d.day), y: d.average ?? Infinity, title: `${longDate.format(dayStart(d.day))}, ${plural(d.solves.length)}` }));
  const lines = LINES.filter((l) => shown.has(l.id)).map((l) => ({ ...l, values: days.map((d) => d[l.id]) }));
  const calendar: CalendarDay[] = days.map((d) => ({
    at: dayStart(d.day),
    value: d.average,
    partial: d.average === null,
    title: longDate.format(dayStart(d.day)),
    detail: plural(d.solves.length),
  }));
  const toggle = (id: keyof DailyScores) =>
    setShown((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const showTrend = trend !== null && shown.has("average");

  return (
    <section aria-labelledby="daily" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="daily" className="text-2xl font-extrabold tracking-tight">
            Daily
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Your Daily session in {eventName(event)}, one day at a time. The filters above don&apos;t apply.</p>
        </div>
        {events.length > 1 && <EventSelect size="sm" value={event} events={events} onChange={setPicked} align="end" />}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel title="Day by day">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            <Figure label="Latest average">{show(badges?.latest.average)}</Figure>
            <Figure label="Best day">{show(done.length ? Math.min(...done.map((d) => d.average)) : null)}</Figure>
            <Figure label="Streak">
              {streak} {streak === 1 ? "day" : "days"}
            </Figure>
            <Figure label="Vs last day">{badges?.change == null ? "–" : change(badges.change, unit)}</Figure>
            <Figure label="Trend">{trend ? `${change(trend.perWeek, unit)} a week` : "–"}</Figure>
            <Figure label="In 30 days">{trend && trend.projected > 0 ? show(trend.projected) : "–"}</Figure>
          </dl>
          {done.length === 0 ? (
            <p className="text-sm text-muted-foreground">Do {DAILY_MIN} solves in a day to see it here.</p>
          ) : (
            <>
              <Legend
                items={[
                  ...LINES.map((l) => ({ label: l.label, swatch: l.swatch, checked: shown.has(l.id), onToggle: () => toggle(l.id) })),
                  ...(showTrend ? [{ label: "Trend of the average", swatch: "bg-foreground/50" }] : []),
                ]}
              />
              {lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">Turn on a line above to see the graph.</p>
              ) : (
                <TrendChart
                  points={points}
                  lines={lines}
                  trend={showTrend ? trend : null}
                  xMode="date"
                  showPoints={false}
                  height={260}
                  valueFormat={show}
                  {...(unit === "moves" && { yFormat: show })}
                  label="Daily scores by date"
                />
              )}
            </>
          )}
          {trend && (
            <p className="text-sm leading-relaxed">
              {Math.abs(trend.perWeek) < 50
                ? "Your daily average is holding steady."
                : `Your daily average is getting ${trend.perWeek < 0 ? "better" : "worse"} by about ${amount(trend.perWeek, unit)} a week over ${done.length} days.`}
              {trend.p >= 0.05 && " It's early to tell: the days still vary more than the trend."}
            </p>
          )}
        </Panel>
        <Panel title="Calendar">
          <CalendarHeatmap days={calendar} end={Date.now()} valueFormat={show} label="Daily average by day" />
        </Panel>
      </div>
    </section>
  );
}
