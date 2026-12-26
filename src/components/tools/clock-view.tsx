"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCwIcon } from "lucide-react";
import { MoveSequence } from "@/components/algs/move-sequence";
import { ClockFace, ScrambleNet } from "@/components/timer/scramble-net";
import { Button } from "@/components/ui/button";
import { clockApply, clockScramble, clockSolved } from "@/lib/clock";
import { clockSteps, type ClockStep } from "@/lib/clock-method";

const PARTS: { title: string; text: string; from: number; to: number }[] = [
  { title: "First cross", text: "Two pins up at a time. The edge between the two pins that are down waits while the centre turns to meet it.", from: 0, to: 5 },
  { title: "Turn it over, second cross", text: "Same four steps. The first side's cross can't move any more, because only its corners are linked to this side.", from: 5, to: 9 },
  { title: "Corners", text: "Three pins up, one down. That corner waits while everything else turns to match it. Corners you've matched move along with the cross.", from: 9, to: 14 },
];

/** A scramble solved step by step with the beginner's method. */
export function ClockView() {
  // Random, so only on the client.
  const [scramble, setScramble] = useState("");
  useEffect(() => setScramble(clockScramble()), []);
  const steps = useMemo(() => (scramble ? clockSteps(clockApply(clockSolved(), scramble)) : []), [scramble]);

  return (
    <div className="flex flex-col gap-10">
      <section aria-label="Scramble" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-h-24 flex-1 flex-col items-start gap-3">
          <MoveSequence alg={scramble} className="text-[clamp(1rem,2vw,1.3rem)] leading-snug" />
          <p className="max-w-prose text-sm text-muted-foreground">
            UR3+ means: the top right pin up, turn a wheel next to it three hours clockwise, all pins down again. y2 turns the clock over, 12 still on top.
          </p>
          <Button variant="outline" size="sm" onClick={() => setScramble(clockScramble())}>
            <RefreshCwIcon data-icon="inline-start" />
            New scramble
          </Button>
        </div>
        <ScrambleNet scramble={scramble} puzzle="clock" className="w-full max-w-72 shrink-0" />
      </section>

      {PARTS.map((part) => (
        <section key={part.title} aria-label={part.title} className="flex flex-col gap-4">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">{part.title}</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{part.text}</p>
          </div>
          <ol start={part.from + 1} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {steps.slice(part.from, part.to).map((s, i) => (
              <Step key={i} n={part.from + i + 1} step={s} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Step({ n, step }: { n: number; step: ClockStep }) {
  return (
    <li className="flex gap-3 rounded-xl border border-border bg-card p-3 sm:flex-col">
      <ClockFace dials={step.after.sides[step.after.facing]} dark={step.after.facing === 0} label={`After step ${n}`} className="w-24 shrink-0 self-center sm:w-full sm:max-w-36" />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-semibold">
          {n}. {step.pins}
        </p>
        <p className="text-muted-foreground">Turn until {step.until}.</p>
        <p className="font-mono font-medium">{step.turn || "Already there"}</p>
      </div>
    </li>
  );
}
