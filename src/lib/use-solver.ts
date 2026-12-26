"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EVENTS, type TimerEvent } from "./events";
import { faceTurnsOnly } from "./notation";
import { orientationTurns, scrambleFor } from "./scramble";
import type { SolverRequest, SolverResponse } from "./solver.worker";

type Pending = Map<number, { resolve: (s: string) => void; reject: (e: Error) => void }>;

/**
 * The 3x3 two-phase solver in a web worker. `solve` takes any 3x3 alg (wide,
 * slice and rotation moves too) and returns face turns, at most 22 of them.
 * `scramble` gives a scramble for an event the way the WCA makes them
 * (`event-scramble.ts`).
 */
export function useSolver() {
  const worker = useRef<Worker | null>(null);
  const pending = useRef<Pending>(new Map());
  const nextId = useRef(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const w = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
    const waiting = pending.current;
    w.onmessage = (e: MessageEvent<SolverResponse>) => {
      const p = waiting.get(e.data.id);
      if (!p) return;
      waiting.delete(e.data.id);
      if (!waiting.size) setBusy(false);
      if ("error" in e.data) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result);
    };
    worker.current = w;
    return () => {
      w.terminate();
      worker.current = null;
      for (const p of waiting.values()) p.reject(new DOMException("Solver stopped", "AbortError"));
      waiting.clear();
    };
  }, []);

  const send = useCallback((req: Omit<SolverRequest, "id">) => {
    const w = worker.current;
    if (!w) return Promise.reject(new Error("Solver isn't running"));
    const id = nextId.current++;
    setBusy(true);
    return new Promise<string>((resolve, reject) => {
      pending.current.set(id, { resolve, reject });
      w.postMessage({ ...req, id } as SolverRequest);
    });
  }, []);

  const solve = useCallback((alg: string) => send({ type: "solve", moves: faceTurnsOnly(alg) } as Omit<SolverRequest, "id">), [send]);
  const scramble = useCallback((event: TimerEvent = "3x3") => send({ type: "scramble", event } as Omit<SolverRequest, "id">), [send]);
  return { solve, scramble, busy };
}

/**
 * `next(event, count)` gives scrambles for an event, one line each, and makes
 * the following ones ahead so the next call answers at once. A worker that
 * stopped (a remount) takes its requests with it; those are asked again, then
 * made on this thread.
 */
export function useScrambler() {
  const { scramble } = useSolver();
  const ahead = useRef<{ key: string; text: Promise<string> } | null>(null);
  return useCallback(
    (event: TimerEvent, count = 1): Promise<string> => {
      const make = () => Promise.all(Array.from({ length: count }, () => scramble(event))).then((s) => s.join("\n"));
      const key = `${event}:${count}`;
      const now = ahead.current?.key === key ? ahead.current.text : make();
      const later = make();
      later.catch(() => {});
      ahead.current = { key, text: later };
      return now.catch(make).catch(() => Array.from({ length: count }, () => quickScramble(event)).join("\n"));
    },
    [scramble],
  );
}

/** Random turns, for when the worker can't answer. */
function quickScramble(event: TimerEvent): string {
  const { puzzle, blind } = EVENTS[event];
  const text = scrambleFor(puzzle);
  return blind ? `${text} ${orientationTurns(puzzle)}`.trim() : text;
}
