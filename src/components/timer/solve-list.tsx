"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { VideoIcon } from "lucide-react";
import { MoveSequence } from "@/components/algs/move-sequence";
import { MultiResult } from "@/components/timer/multi-result";
import { CasePicker } from "@/components/timer/case-picker";
import { PenaltyToggle } from "@/components/timer/penalty-toggle";
import { SolveReplay } from "@/components/timer/solve-replay";
import { ClipDialog } from "@/components/timer/clip-dialog";
import { slowLine } from "@/components/timer/slow-practice";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EVENTS, splitScrambles, type TimerEvent } from "@/lib/events";
import { formatMs, formatSolve, formatValue, type Solve } from "@/lib/solves";
import { rollingAverage } from "@/lib/stats";
import { useRecorder } from "@/lib/video/recorder";

const SHOWN = 200;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "Memo 21.40, execution 33.02" for a blind solve with a split. */
export const memoLine = (s: Solve) => (s.memoMs === undefined ? "" : `Memo ${formatMs(s.memoMs)}, execution ${formatMs(s.ms - s.memoMs)}`);

/** Newest-first list of a session's solves. Each row opens its details. */
export function SolveList({
  solves,
  times,
  event = "3x3",
  onDelete,
  pauseMs,
  readOnly = false,
}: {
  solves: Solve[];
  times: number[];
  event?: TimerEvent;
  onDelete: (s: Solve) => void;
  /** Slow practice sessions: what counts as a pause, for each solve's line. */
  pauseMs?: number;
  /** A past day of Daily: rows open, but nothing in them can be changed. */
  readOnly?: boolean;
}) {
  const { format, unit, puzzle } = EVENTS[event];
  // Events ranked by a mean of 3 list that instead; multi-blind has no average.
  const window = format === "mo3" || format === "bo3" ? 3 : 5;
  const ao5 = useMemo(() => rollingAverage(times, window), [times, window]);
  const rows = solves.map((s, i) => ({ solve: s, index: i + 1, ao5: ao5[i] })).slice(-SHOWN).reverse();
  const [replay, setReplay] = useState<Solve | null>(null);
  const [watch, setWatch] = useState<Solve | null>(null);
  const recorder = useRecorder();
  const hasClip = (s: Solve) => recorder.saved.has(s.id) || recorder.last?.solveId === s.id;

  return (
    <section aria-labelledby="solves-heading" className="flex min-h-0 flex-1 flex-col gap-2">
      <h2 id="solves-heading" className="text-base font-extrabold tracking-tight">
        Solves
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Your solves show up here. Each one keeps its scramble.</p>
      ) : (
        <ol className="-mx-2 min-h-0 flex-1 overflow-y-auto text-sm tabular-nums">
          {rows.map(({ solve, index, ao5 }) => (
            <li key={solve.id}>
              <Popover>
                <PopoverTrigger className="grid w-full grid-cols-[3rem_1fr_1fr] items-baseline rounded-md px-2 py-1 text-left hover:bg-muted">
                  <span className="text-muted-foreground">{index}</span>
                  <span className={solve.penalty === "dnf" ? "font-semibold text-missed" : "font-semibold"}>
                    {formatSolve(solve)}
                    {recorder.saved.has(solve.id) && <VideoIcon aria-label="Saved clip" className="ml-1.5 inline size-3.5 align-[-0.15em] text-muted-foreground" />}
                  </span>
                  <span className="text-right text-muted-foreground">{ao5 === null || unit === "multi" ? "" : formatValue(ao5, unit)}</span>
                </PopoverTrigger>
                <PopoverContent side="left" align="start" className="w-80 gap-3 p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-clock text-4xl">{formatSolve(solve)}</span>
                    <span className="text-xs text-muted-foreground">Solve {index}</span>
                  </div>
                  <div className="flex max-h-60 flex-col gap-2 overflow-y-auto">
                    {splitScrambles(solve.scramble).map((s, i) => (
                      <MoveSequence key={i} alg={s} className="text-sm leading-snug" />
                    ))}
                  </div>
                  {solve.memoMs !== undefined && <p className="text-xs text-muted-foreground tabular-nums">{memoLine(solve)}</p>}
                  <p className="text-xs text-muted-foreground">
                    {dateFormat.format(solve.at)}
                    {solve.inspectionMs !== undefined && `. Inspection ${formatMs(solve.inspectionMs, 1)} s`}
                  </p>
                  {pauseMs !== undefined && slowLine(solve, pauseMs) && <p className="text-xs text-muted-foreground tabular-nums">{slowLine(solve, pauseMs)}</p>}
                  {!readOnly && puzzle === "3x3" && unit === "time" && !EVENTS[event].blind && (
                    <div className="-ml-2.5 flex items-center gap-1">
                      <CasePicker solve={solve} step="oll" />
                      <CasePicker solve={solve} step="pll" />
                    </div>
                  )}
                  {(solve.moves || hasClip(solve)) && (
                    <div className="flex flex-wrap gap-2">
                      {solve.moves && (
                        <Button variant="outline" size="sm" onClick={() => setReplay(solve)}>
                          Replay and splits
                        </Button>
                      )}
                      {hasClip(solve) && (
                        <Button variant="outline" size="sm" onClick={() => setWatch(solve)}>
                          Watch clip
                        </Button>
                      )}
                    </div>
                  )}
                  {!readOnly && <div className="flex items-center justify-between gap-2">
                    {solve.cubesTried !== undefined ? <MultiResult solve={solve} /> : <PenaltyToggle solve={solve} />}
                    <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-missed" onClick={() => onDelete(solve)}>
                      Delete
                    </Button>
                  </div>}
                </PopoverContent>
              </Popover>
            </li>
          ))}
        </ol>
      )}
      {replay && <SolveReplay solve={replay} open onOpenChange={(open) => !open && setReplay(null)} />}
      {watch && <ClipDialog solve={watch} open onOpenChange={(open) => !open && setWatch(null)} />}
      {solves.length > SHOWN && (
        <p className="text-xs text-muted-foreground">
          Showing your latest {SHOWN}.{" "}
          <Link href="/analyze" className="underline underline-offset-4 hover:text-foreground">
            See all in Analyze
          </Link>
        </p>
      )}
    </section>
  );
}
