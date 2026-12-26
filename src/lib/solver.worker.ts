/// <reference lib="webworker" />
import Cube from "@/vendor/cubejs";
import { eventScramble } from "./event-scramble";
import type { TimerEvent } from "./events";

/**
 * Runs the solvers off the main thread. The 3x3 two-phase solver takes about a
 * second to build its tables and a few hundred milliseconds to solve; the
 * Square-1 one about half a second to build and up to a second for a scramble;
 * the small puzzles' a fraction of that. Each builds its tables on its first
 * request.
 */

export type SolverRequest =
  | { id: number; type: "solve"; moves: string }
  | { id: number; type: "scramble"; event: TimerEvent };
export type SolverResponse = { id: number; result: string } | { id: number; error: string };

let ready = false;

self.onmessage = (e: MessageEvent<SolverRequest>) => {
  const req = e.data;
  try {
    if (req.type === "scramble") return post({ id: req.id, result: eventScramble(req.event) });
    if (!ready) {
      Cube.initSolver();
      ready = true;
    }
    const cube = new Cube();
    if (req.moves.trim()) cube.move(req.moves);
    post({ id: req.id, result: cube.isSolved() ? "" : cube.solve() });
  } catch (err) {
    post({ id: req.id, error: err instanceof Error ? err.message : String(err) });
  }
};

const post = (res: SolverResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(res);
