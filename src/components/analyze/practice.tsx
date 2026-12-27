"use client";

import { useMemo, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { CalendarHeatmap, Legend, StackedBarChart, type CalendarDay, type StackBar, type StackSeries } from "@/components/analyze/charts";
import { Figures, Panel } from "@/components/analyze/tests";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dayKey, dayStart, shiftDay } from "@/lib/daily";
import { eventName } from "@/lib/events";
import { formatDuration, GAP_MS, practiceDays, practiceGroups, practiceStretches, practiceSummary, type PracticeGroup, type Stretch } from "@/lib/practice";
import { sessionEvent, type Session, type Solve } from "@/lib/solves";
import { cn } from "@/lib/utils";

const longDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_MS = 86400000;
const BAR_DAYS = 30;
const TOGGLE_ITEM = "px-2.5 aria-pressed:bg-foreground aria-pressed:text-background";
const HOURS = [0, 6, 12, 18, 24];

type GroupBy = "event" | "session";
const DELETED = "deleted";
const OTHER = "other";

// The groups with the most time get a color each; the rest share a gray "Other".
const COLORS = [
  { fill: "fill-chart-1", swatch: "bg-chart-1" },
  { fill: "fill-chart-2", swatch: "bg-chart-2" },
  { fill: "fill-chart-3", swatch: "bg-chart-3" },
  { fill: "fill-chart-4", swatch: "bg-chart-4" },
];
const OTHER_COLOR = { fill: "fill-muted-foreground/60", swatch: "bg-muted-foreground/60" };

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** How long you spend cubing over every session, split by event or session: stretches of solves separated by breaks of more than 5 minutes. */
export function PracticeSection({ solves, sessions }: { solves: Solve[]; sessions: Session[] }) {
  const [groupBy, setGroupBy] = useState<GroupBy>("event");
  const byId = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const stretches = useMemo(
    () =>
      practiceStretches(solves, (s) => {
        const session = byId.get(s.session);
        return !session ? DELETED : groupBy === "event" ? sessionEvent(session) : session.id;
      }),
    [solves, byId, groupBy],
  );
  const days = useMemo(() => practiceDays(stretches), [stretches]);
  const now = Date.now();
  const sum = practiceSummary(days, stretches, now);

  const groups = useMemo(() => practiceGroups(days), [days]);
  const series: StackSeries[] = useMemo(() => {
    const nameOf = (key: string) => {
      if (key === DELETED) return "Deleted sessions";
      if (groupBy === "event") return eventName(key as ReturnType<typeof sessionEvent>);
      const session = byId.get(key);
      return session?.slow ? `${session.name} (slow)` : (session?.name ?? key);
    };
    return groups.map((g, i) => ({ key: g.key, label: nameOf(g.key), ...(COLORS[i] ?? OTHER_COLOR) }));
  }, [groups, groupBy, byId]);
  // A single leftover group keeps its own name instead of being an "Other" of one.
  const folds = series.length > COLORS.length + 1;
  const chartSeries = folds ? [...series.slice(0, COLORS.length), { key: OTHER, label: "Other", ...OTHER_COLOR }] : series;

  const bars: StackBar[] = useMemo(() => {
    const byDay = new Map(days.map((d) => [d.day, d]));
    const today = dayKey(Date.now());
    return Array.from({ length: BAR_DAYS }, (_, i) => {
      const key = shiftDay(today, i - BAR_DAYS + 1);
      const d = byDay.get(key);
      const values: Record<string, number> = {};
      series.forEach((s, rank) => {
        const slot = folds && rank >= COLORS.length ? OTHER : s.key;
        values[slot] = (values[slot] ?? 0) + (d?.byKey[s.key] ?? 0) / 60000;
      });
      return { label: shortDate.format(dayStart(key)), values, note: `in ${plural(d?.stretches ?? 0, "stretch", "stretches")}` };
    });
  }, [days, series, folds]);
  const calendar: CalendarDay[] = days.map((d) => ({
    at: dayStart(d.day),
    value: d.ms,
    title: longDate.format(dayStart(d.day)),
    detail: `${plural(d.stretches, "stretch", "stretches")}, ${plural(d.solves, "solve")}`,
  }));

  if (!stretches.length) return null;
  const minutes = (m: number) => formatDuration(m * 60000);

  return (
    <section aria-labelledby="time-cubing" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="time-cubing" className="text-2xl font-extrabold tracking-tight">
            Time cubing
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            How long you spend at it over all sessions; the filters above don&apos;t apply. A stretch starts with a solve and ends after {GAP_MS / 60000} minutes without one.
          </p>
        </div>
        {sessions.length > 1 && (
          <ToggleGroup value={[groupBy]} onValueChange={(v) => v[0] && setGroupBy(v[0] as GroupBy)} variant="outline" size="sm" spacing={0} aria-label="Split time by">
            <ToggleGroupItem value="event" className={TOGGLE_ITEM}>
              By event
            </ToggleGroupItem>
            <ToggleGroupItem value="session" className={TOGGLE_ITEM}>
              By session
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel title="Time spent">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-4xl font-extrabold tracking-tight tabular-nums">{formatDuration(sum.today)}</span>
            <span className="text-sm text-muted-foreground">today</span>
          </div>
          <Figures
            items={[
              ["Last 7 days", formatDuration(sum.week)],
              ["Last 30 days", formatDuration(sum.month)],
              ["All time", formatDuration(sum.total)],
              ["Per day you cubed", formatDuration(sum.perDay)],
              ["Longest stretch", sum.longest ? formatDuration(sum.longest.end - sum.longest.start) : "–"],
              ["Streak", plural(sum.streak, "day")],
              ["On the clock", sum.onClock == null ? "–" : `${Math.round(sum.onClock * 100)}%`],
              ["Stretches", String(stretches.length)],
            ]}
          />
          {chartSeries.length > 1 && <Legend items={chartSeries.map((s) => ({ label: s.label, swatch: s.swatch, kind: "bar" }))} />}
          <StackedBarChart
            bars={bars}
            series={chartSeries}
            valueFormat={minutes}
            yFormat={(m) => `${Number(m.toFixed(1))}m`}
            height={200}
            label={`Minutes cubing a day, last ${BAR_DAYS} days`}
          />
          {groups.length > 1 && <GroupTable groups={groups} series={series} total={sum.total} heading={groupBy === "event" ? "Event" : "Session"} />}
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          <DayStrip stretches={stretches} activeDays={days.map((d) => d.day)} series={series} />
          <Panel title="Calendar">
            <CalendarHeatmap days={calendar} end={now} valueFormat={formatDuration} label="Time cubing by day" higher="darker" />
          </Panel>
        </div>
      </div>
    </section>
  );
}

/** Every group's time, the ones the chart folds into Other included. */
function GroupTable({ groups, series, total, heading }: { groups: PracticeGroup[]; series: StackSeries[]; total: number; heading: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-border text-right whitespace-nowrap text-muted-foreground">
            <th className="py-2 pr-4 text-left font-medium">{heading}</th>
            <th className="py-2 pr-4 font-medium">Last 7 days</th>
            <th className="py-2 pr-4 font-medium">Last 30 days</th>
            <th className="py-2 pr-4 font-medium">All time</th>
            <th className="py-2 font-medium">Share</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g, i) => {
            const share = total > 0 ? (g.total / total) * 100 : 0;
            return (
              <tr key={g.key} className="border-b border-border text-right whitespace-nowrap last:border-0">
                <th scope="row" className="py-2 pr-4 text-left font-semibold">
                  <span className="flex items-center gap-2">
                    <span className={cn("size-2.5 shrink-0 rounded-[2px]", series[i].swatch)} />
                    {series[i].label}
                  </span>
                </th>
                <td className="py-2 pr-4">{g.week ? formatDuration(g.week) : "–"}</td>
                <td className="py-2 pr-4">{g.month ? formatDuration(g.month) : "–"}</td>
                <td className="py-2 pr-4">{formatDuration(g.total)}</td>
                <td className="py-2">{share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One day on a 24-hour line, each stretch a block colored by group. Starts on today, or the latest day you cubed. */
function DayStrip({ stretches, activeDays, series }: { stretches: Stretch[]; activeDays: string[]; series: StackSeries[] }) {
  const today = dayKey(Date.now());
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? (activeDays.includes(today) ? today : (activeDays.at(-1) ?? today));
  const before = activeDays.findLast((d) => d < day);
  const after = activeDays.find((d) => d > day);
  const from = dayStart(day);
  const to = dayStart(shiftDay(day, 1));
  const span = to - from || DAY_MS;
  const shown = stretches.filter((s) => s.end > from && s.start < to);
  const total = shown.reduce((t, s) => t + Math.min(s.end, to) - Math.max(s.start, from), 0);
  const seriesOf = new Map(series.map((s) => [s.key, s]));
  /** Time per group in a stretch, most first. */
  const splitOf = (s: Stretch) => {
    const ms = new Map<string, number>();
    for (const p of s.parts) ms.set(p.key, (ms.get(p.key) ?? 0) + p.end - p.start);
    return [...ms].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, value, label: seriesOf.get(key)?.label ?? key, swatch: seriesOf.get(key)?.swatch }));
  };
  const pct = (at: number) => ((Math.min(to, Math.max(from, at)) - from) / span) * 100;

  return (
    <Panel
      title={day === today ? "Today" : longDate.format(from)}
      controls={
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Day before" disabled={!before} onClick={() => before && setPicked(before)}>
            <ChevronLeftIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Day after" disabled={!after} onClick={() => after && setPicked(after)}>
            <ChevronRightIcon />
          </Button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground">
        {shown.length ? `${formatDuration(total)} over ${plural(shown.length, "stretch", "stretches")}` : "No cubing this day yet."}
      </p>
      <div>
        <div className="relative h-10 overflow-hidden rounded-md bg-muted" role="img" aria-label={`Stretches on ${longDate.format(from)}`}>
          {HOURS.slice(1, -1).map((h) => (
            <div key={h} className="absolute inset-y-0 w-px bg-border" style={{ left: `${(h / 24) * 100}%` }} />
          ))}
          {shown.map((s) => (
            <div
              key={s.start}
              className="absolute inset-y-1.5 flex min-w-1 overflow-hidden rounded-sm"
              style={{ left: `${pct(s.start)}%`, width: `${pct(s.end) - pct(s.start)}%` }}
              title={`${clock.format(s.start)} to ${clock.format(s.end)}: ${formatDuration(s.end - s.start)}, ${plural(s.solves, "solve")}`}
            >
              {s.parts
                .filter((p) => p.end > from && p.start < to)
                .map((p) => (
                  <div
                    key={p.start}
                    className={cn("min-w-0 basis-0", seriesOf.get(p.key)?.swatch)}
                    style={{ flexGrow: Math.max(1, Math.min(p.end, to) - Math.max(p.start, from)) }}
                  />
                ))}
            </div>
          ))}
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-muted-foreground tabular-nums">
          {HOURS.map((h) => (
            <span
              key={h}
              className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
              style={{ left: `${(h / 24) * 100}%` }}
            >
              {clock.format(from + h * 3600000).replace(":00", "")}
            </span>
          ))}
        </div>
      </div>
      {shown.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm tabular-nums">
          {shown.map((s) => {
            const split = splitOf(s);
            return (
              <li key={s.start}>
                <div className="flex justify-between gap-4">
                  <span>
                    {clock.format(s.start)} to {clock.format(s.end)}
                  </span>
                  <span className="text-muted-foreground">
                    {formatDuration(s.end - s.start)}, {plural(s.solves, "solve")}
                  </span>
                </div>
                {series.length > 1 && (
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {split.map((g) => (
                      <span key={g.key} className="flex items-center gap-1.5">
                        <span className={cn("size-2 shrink-0 rounded-[2px]", g.swatch)} />
                        {split.length > 1 ? `${g.label} ${formatDuration(g.value)}` : g.label}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
