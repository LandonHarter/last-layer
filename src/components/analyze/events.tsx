"use client";

import { useMemo } from "react";
import { Figures, Panel } from "@/components/analyze/tests";
import { multiPoints, resultValue } from "@/lib/events";
import { formatMs, formatSolve, type Solve } from "@/lib/solves";
import { mean } from "@/lib/stats";

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** Multi-blind results: points don't average like times, so they get their own figures instead of the charts and tests. */
export function MultiSection({ solves }: { solves: Solve[] }) {
  const attempts = useMemo(() => solves.filter((s) => s.cubesTried !== undefined), [solves]);
  if (!attempts.length) return null;
  const ranked = [...attempts].sort((a, b) => resultValue(a) - resultValue(b));
  const counted = ranked.filter((s) => s.penalty !== "dnf");
  const solved = attempts.reduce((n, s) => n + (s.cubesSolved ?? 0), 0);
  const tried = attempts.reduce((n, s) => n + (s.cubesTried ?? 0), 0);
  const perCube = attempts.filter((s) => s.ms > 0).map((s) => s.ms / s.cubesTried!);
  return (
    <section aria-labelledby="multi" className="flex flex-col gap-4">
      <h2 id="multi" className="text-2xl font-extrabold tracking-tight">
        Multi-blind
      </h2>
      <Panel title="Your attempts">
        <Figures
          items={[
            ["Best", counted[0] ? formatSolve(counted[0]) : "–"],
            ["Attempts", `${attempts.length}${attempts.length > counted.length ? `, ${attempts.length - counted.length} DNF` : ""}`],
            ["Cubes solved", `${solved} of ${tried} (${Math.round((solved / tried) * 100)}%)`],
            ["Time per cube", perCube.length ? formatMs(mean(perCube)) : "–"],
          ]}
        />
        <div className="overflow-x-auto border-t border-border pt-3">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1 pr-4 font-medium">Result</th>
                <th scope="col" className="py-1 pr-4 font-medium">Points</th>
                <th scope="col" className="py-1 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {ranked.slice(0, 10).map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="py-1.5 pr-4 font-semibold">{formatSolve(s)}</td>
                  <td className="py-1.5 pr-4">{s.penalty === "dnf" ? "–" : multiPoints(s.cubesSolved ?? 0, s.cubesTried!)}</td>
                  <td className="py-1.5">{date.format(s.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  );
}

/** Blind solves with a memo split: where the time goes, and how often they come out solved. */
export function MemoSection({ solves }: { solves: Solve[] }) {
  const split = useMemo(() => solves.filter((s) => s.memoMs !== undefined && s.cubesTried === undefined), [solves]);
  if (!split.length) return null;
  const good = split.filter((s) => s.penalty !== "dnf");
  const memo = good.map((s) => s.memoMs!);
  const execution = good.map((s) => s.ms - s.memoMs!);
  return (
    <section aria-labelledby="memo" className="flex flex-col gap-4">
      <h2 id="memo" className="text-2xl font-extrabold tracking-tight">
        Memo and execution
      </h2>
      <Panel title="Split solves">
        <Figures
          items={[
            ["Solved", `${good.length} of ${split.length} (${Math.round((good.length / split.length) * 100)}%)`],
            ["Mean memo", good.length ? formatMs(mean(memo)) : "–"],
            ["Mean execution", good.length ? formatMs(mean(execution)) : "–"],
            ["Share spent on memo", good.length ? `${Math.round((mean(memo) / (mean(memo) + mean(execution))) * 100)}%` : "–"],
          ]}
        />
        <p className="text-sm text-muted-foreground">Means leave out DNFs.</p>
      </Panel>
    </section>
  );
}
