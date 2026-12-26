"use client";

import { useMemo } from "react";
import { TrendChart, type TrendPoint } from "@/components/analyze/charts";
import { Figures, Panel } from "@/components/analyze/tests";
import { slowStatsOf } from "@/components/timer/slow-practice";
import { sessionSlow, type Session, type Solve } from "@/lib/solves";
import { mean } from "@/lib/stats";

const ROLLING = 5;
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const rollingMean = (xs: number[], n: number) => xs.map((_, i) => (i + 1 < n ? null : mean(xs.slice(i + 1 - n, i + 1))));

/**
 * Slow practice sessions in the picked sessions: pauses per solve (smart cube
 * solves) and the tempo over time, so you can see the look-ahead getting
 * smoother as the metronome speeds up.
 */
export function SlowPracticeSection({ solves, sessions }: { solves: Solve[]; sessions: Session[] }) {
  const slowSessions = useMemo(() => new Map(sessions.filter((s) => s.slow).map((s) => [s.id, sessionSlow(s)!])), [sessions]);
  const rows = useMemo(
    () =>
      solves
        .filter((s) => slowSessions.has(s.session))
        .map((s) => ({ solve: s, stats: slowStatsOf(s, slowSessions.get(s.session)!.pauseMs) })),
    [solves, slowSessions],
  );
  const tracked = rows.filter((r) => r.stats !== null);
  const timed = rows.filter((r) => r.solve.bpm);

  if (!rows.length) return null;

  const pausePoints: TrendPoint[] = tracked.map((r, i) => ({ x: i + 1, y: r.stats!.count, title: `Solve ${i + 1}, ${dateTime.format(r.solve.at)}` }));
  const pauseRolling = rollingMean(
    tracked.map((r) => r.stats!.count),
    ROLLING,
  );
  const tempoPoints: TrendPoint[] = timed.map((r, i) => ({ x: i + 1, y: r.solve.bpm!, title: `Solve ${i + 1}, ${dateTime.format(r.solve.at)}` }));
  const beats = tracked.map((r) => r.stats!.onBeat).filter((v): v is number => v !== null);
  const firstLast = (xs: number[], n = 12) => (xs.length >= 2 * n ? [mean(xs.slice(0, n)), mean(xs.slice(-n))] : null);
  const change = firstLast(tracked.map((r) => r.stats!.count));
  const count = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

  return (
    <section aria-labelledby="slow-practice" className="flex flex-col gap-4">
      <div>
        <h2 id="slow-practice" className="text-2xl font-extrabold tracking-tight">
          Slow practice
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Solves in slow practice sessions. Pauses are counted from smart cube turns; fewer at a faster tempo means your look-ahead is keeping up.
        </p>
      </div>
      <Panel title="Summary">
        <Figures
          items={[
            ["Slow solves", String(rows.length)],
            ["With a smart cube", String(tracked.length)],
            ["Pauses per solve", tracked.length ? mean(tracked.map((r) => r.stats!.count)).toFixed(1) : "–"],
            ["First 12 → last 12", change ? `${change[0].toFixed(1)} → ${change[1].toFixed(1)}` : "–"],
            ["Turns on the beat", beats.length ? `${Math.round(mean(beats) * 100)}%` : "–"],
            ["Latest tempo", timed.length ? `${timed.at(-1)!.solve.bpm} bpm` : "–"],
          ]}
        />
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {tracked.length > 0 && (
          <Panel title="Pauses per solve">
            <TrendChart
              points={pausePoints}
              lines={[{ id: "rolling", label: `Mean of last ${ROLLING}`, stroke: "stroke-chart-2", swatch: "bg-chart-2", values: pauseRolling }]}
              xMode="index"
              height={240}
              yFormat={count}
              valueFormat={(v) => `${count(v)} ${v === 1 ? "pause" : "pauses"}`}
              yDomain={[0, Math.max(3, ...pausePoints.map((p) => p.y))]}
              label="Pauses per slow practice solve"
            />
          </Panel>
        )}
        {tempoPoints.length > 0 && (
          <Panel title="Tempo">
            <TrendChart
              points={tempoPoints}
              lines={[]}
              xMode="index"
              height={240}
              yFormat={(v) => `${Math.round(v)}`}
              valueFormat={(v) => `${Math.round(v)} bpm`}
              label="Metronome tempo per slow practice solve"
            />
          </Panel>
        )}
      </div>
    </section>
  );
}
