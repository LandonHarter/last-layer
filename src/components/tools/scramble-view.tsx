"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { MoveSequence } from "@/components/algs/move-sequence";
import { CubeGuideLine, guideProgress } from "@/components/smartcube/cube-guide-line";
import { ScrambleNet } from "@/components/timer/scramble-net";
import { EventSelect } from "@/components/event-select";
import { Button } from "@/components/ui/button";
import { isSolved } from "@/lib/cube";
import { EVENTS, isTimerEvent, smartCubeEvent, type TimerEvent } from "@/lib/events";
import { cubeSize } from "@/lib/scramble";
import { ScrambleGuide, type GuideStatus } from "@/lib/smartcube/guide";
import { cubeState, onCubeTurn, useSmartCube } from "@/lib/smartcube/store";
import { createStore } from "@/lib/store";
import { useScrambler } from "@/lib/use-solver";
import { cn } from "@/lib/utils";

// Earlier scrambles kept for Back.
const HISTORY = 100;

// The field is older than events, and a puzzle's id is its event's.
const puzzleStore = createStore<{ puzzle: TimerEvent }>("last-layer:scramble-tool:v1", { puzzle: "3x3" });

/**
 * One scramble at a time, big and centred, with the scrambled puzzle under
 * it. A tap (or Space, or →) gives the next one; Back (or ←) the one before.
 * With a smart cube on the 3x3, the scramble follows the cube, and solving
 * it after the scramble brings the next one.
 */
export function ScrambleView() {
  const stored = puzzleStore.use().puzzle;
  const event = isTimerEvent(stored) ? stored : "3x3";
  const { puzzle } = EVENTS[event];
  const make = useScrambler();
  // Every scramble shown for this event, and which one is on screen.
  const [list, setList] = useState<{ event: TimerEvent; items: string[]; at: number }>({ event, items: [], at: 0 });
  const items = list.event === event ? list.items : [];
  const at = list.event === event ? list.at : 0;
  const scramble = items[at] ?? "";

  const next = useCallback(() => {
    // Forward through history first, after going back.
    if (list.event === event && list.at < list.items.length - 1) return setList({ ...list, at: list.at + 1 });
    make(event).then((text) => {
      // The event changed while it was being made.
      if (puzzleStore.read().puzzle !== event) return;
      setList((cur) => {
        const base = cur.event === event ? cur.items : [];
        const items = [...base, text].slice(-HISTORY);
        return { event, items, at: items.length - 1 };
      });
    });
  }, [list, event, make]);
  const back = useCallback(() => {
    if (list.event === event && list.at > 0) setList({ ...list, at: list.at - 1 });
  }, [list, event]);

  // The first scramble, and a fresh one after an event change.
  const nextRef = useRef(next);
  nextRef.current = next;
  // Once per event, so a second run of the effect (React's dev check) doesn't make two.
  const firstFor = useRef<TimerEvent | null>(null);
  useEffect(() => {
    if (items.length || firstFor.current === event) return;
    firstFor.current = event;
    nextRef.current();
  }, [items.length, event]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [role=listbox], [role=combobox]")) return;
      if (e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        nextRef.current();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  // Smart cube on the 3x3: follow the scramble, then wait for a solve and move on.
  const cube = useSmartCube();
  const connected = cube.status === "connected";
  const live = connected && smartCubeEvent(event);
  const guideRef = useRef<ScrambleGuide | null>(null);
  const [guide, setGuide] = useState<GuideStatus | null>(null);
  useEffect(() => {
    if (!live || !scramble) {
      guideRef.current = null;
      setGuide(null);
      return;
    }
    const g = new ScrambleGuide(scramble, cubeState());
    guideRef.current = g;
    setGuide(g.current);
    return onCubeTurn((t) => {
      const cur = guideRef.current;
      if (!cur) return;
      // Turns after the scramble are the solve: solved again brings the next scramble.
      if (cur.current.kind === "scrambled") {
        if (isSolved(t.state)) nextRef.current();
        return;
      }
      setGuide(cur.turn(t.move, t.state));
    });
  }, [live, scramble]);

  // Big-cube and megaminx scrambles run long, so they get smaller type.
  const long = puzzle === "megaminx" || (cubeSize(puzzle) ?? 0) >= 5;
  const size = long
    ? "text-[clamp(0.95rem,2.2vw,1.35rem)]"
    : puzzle === "4x4"
      ? "text-[clamp(1.2rem,3vw,2rem)]"
      : "text-[clamp(1.6rem,4.6vw,3.2rem)]";
  const scrambled = guide?.kind === "scrambled";

  return (
    <div className="relative flex min-h-[calc(100svh-var(--header-h)-var(--tabbar-h))] flex-col">
      {/* The whole page is the tap target for the next scramble; the controls sit above it. */}
      <button
        type="button"
        aria-label="Next scramble"
        className="absolute inset-0 cursor-pointer touch-manipulation select-none focus-visible:outline-none"
        onClick={() => next()}
      />
      <div className="pointer-events-none relative flex items-center gap-2 px-4 pt-4 sm:px-6">
        <Link
          href="/tools"
          className="pointer-events-auto inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeftIcon className="size-4" aria-hidden="true" />
          Tools
        </Link>
        <h1 className="sr-only">Scramble</h1>
        <div className="pointer-events-auto ml-auto flex items-center gap-1">
<EventSelect size="sm" align="end" value={event} onChange={(e) => puzzleStore.write({ puzzle: e })} />
        </div>
      </div>

      <div className="pointer-events-none relative flex flex-1 flex-col items-center justify-center gap-6 px-4 py-8 text-center sm:px-8">
        <div className="max-w-4xl">
          {scramble ? (
            <MoveSequence
              key={scramble}
              alg={scramble}
              progress={guideProgress(guide)}
              className={cn("animate-in justify-center leading-snug duration-200 fade-in-0", size)}
            />
          ) : (
            <p className={cn("font-mono text-muted-foreground", size)}>…</p>
          )}
        </div>
        {connected && (
          <div className="pointer-events-auto min-h-6">
            {scrambled ? (
              <p className="text-sm font-medium text-learned" aria-live="polite">
                Scrambled. Solve it for the next one.
              </p>
            ) : (
              <CubeGuideLine guide={guide} live={live} connected={connected} notLive="Smart cubes work on the 3x3." />
            )}
          </div>
        )}
        <ScrambleNet scramble={scramble} puzzle={puzzle} className="max-h-[38svh] w-full max-w-sm sm:max-w-md" />
      </div>

      <div className="pointer-events-none relative flex items-center justify-center gap-3 px-4 pb-6 text-sm text-muted-foreground">
        <Button variant="ghost" size="sm" className="pointer-events-auto" onClick={back} disabled={at === 0}>
          <ChevronLeftIcon data-icon="inline-start" />
          Back
        </Button>
        <span className="tabular-nums" aria-live="polite">
          {items.length ? `#${at + 1}` : ""}
        </span>
        <Button variant="ghost" size="sm" className="pointer-events-auto" onClick={() => next()}>
          Next
          <ChevronRightIcon data-icon="inline-end" />
        </Button>
      </div>
      <p className="pointer-events-none relative pb-4 text-center text-xs text-muted-foreground max-md:hidden">
        Tap anywhere or press Space for the next scramble, ← for the one before.
      </p>
    </div>
  );
}
