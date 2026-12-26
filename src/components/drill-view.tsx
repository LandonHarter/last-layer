"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EyeOffIcon, LightbulbIcon, PencilIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { ALGS, ALGS_BY_ID, F2L_SLOT_ALGS, SETS, type Alg, type AlgSet } from "@/data/algs";
import { PuzzleSelect } from "@/components/puzzle-select";
import { CaseImage } from "@/components/algs/case-image";
import { MoveSequence } from "@/components/algs/move-sequence";
import { NotesField } from "@/components/algs/notes-field";
import { StatusToggle } from "@/components/algs/status-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { F2L_SLOTS, SLOT_INFO, type F2LSlot } from "@/lib/f2l-slot";
import { algsFor, entryFor, getProgress, mainFor, recordAttempt, setStatus, useProgress, type Progress } from "@/lib/progress";
import { pickNext, STATUS_WEIGHT } from "@/lib/scheduler";
import { HandsToggle } from "@/components/hands-toggle";
import { oneHandedOn, useOneHanded } from "@/lib/hands";
import { makeSetup } from "@/lib/setup";
import { formatMs, logDrillAttempt } from "@/lib/solves";
import { setPuzzle, usePuzzle } from "@/lib/puzzle-choice";
import { HOLD, PUZZLE_NAMES, setLabel, setsOf, type Puzzle } from "@/lib/puzzles";
import { createStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { PageIntro } from "@/components/page-intro";
import { CubeAnswerLine } from "@/components/smartcube/cube-answer-line";
import { useCubeAnswer } from "@/components/smartcube/use-cube-answer";
import type { AttemptResult } from "@/lib/smartcube/matcher";

type StatusFilter = "learning" | "learned" | "both";
/** Sets you've picked, across every puzzle, so each puzzle remembers its own. `timed` hides the case and times you. */
type DrillFilter = { sets: AlgSet[]; status: StatusFilter; timed?: boolean; /** F2L slots to drill; missing means all four. */ slots?: F2LSlot[] };

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "learning", label: "In progress" },
  { value: "learned", label: "Learned" },
  { value: "both", label: "Both" },
];

const MODES = [
  { value: "image", label: "With image" },
  { value: "timed", label: "Timed, no image" },
];

const filterStore = createStore<DrillFilter>("last-layer:drill-filter:v1", { sets: [...SETS], status: "learning" });

/** Every drillable case: F2L once per slot. */
const DRILL_CASES: Alg[] = [...ALGS, ...F2L_SLOT_ALGS];

const slotsOf = (filter: DrillFilter): readonly F2LSlot[] => (filter.slots?.length ? filter.slots : F2L_SLOTS);

/** Cases in the chosen sets (and F2L slots) that you've started (In progress or Learned). */
function startedIn(progress: Progress, filter: DrillFilter) {
  const slots = slotsOf(filter);
  return DRILL_CASES.filter((a) => filter.sets.includes(a.set) && (!a.slot || slots.includes(a.slot)))
    .map((a) => ({ id: a.id, entry: entryFor(progress, a.id) }))
    .filter((p) => STATUS_WEIGHT[p.entry.status] > 0);
}

function poolFor(progress: Progress, filter: DrillFilter) {
  return startedIn(progress, filter).filter((p) => filter.status === "both" || p.entry.status === filter.status);
}

/** The filter narrowed to one puzzle: its picked sets, or all of them if none is picked. */
function forPuzzle(filter: DrillFilter, puzzle: Puzzle): DrillFilter {
  const own = setsOf(puzzle);
  const picked = own.filter((s) => filter.sets.includes(s));
  return { ...filter, sets: picked.length ? picked : own };
}

export function DrillView() {
  const progress = useProgress();
  const puzzle = usePuzzle();
  const stored = filterStore.use();
  const filter = forPuzzle(stored, puzzle);
  const [session, setSession] = useState<SessionState | null>(null);
  const puzzleSets = setsOf(puzzle);

  const pool = poolFor(progress, filter);
  const started = startedIn(progress, filter);
  const learning = started.filter((p) => p.entry.status === "learning").length;
  const learned = started.length - learning;
  const includes = (status: "learning" | "learned") => filter.status === "both" || filter.status === status;

  function start() {
    const first = pickNext(pool, []);
    if (first) setSession({ current: first, setup: setupFor(first), recent: [first], done: 0, missed: 0 });
  }

  if (session) {
    return <Session session={session} setSession={setSession} filter={filter} progress={progress} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 md:py-20">
      <div>
        <h1 className="text-[2rem] font-extrabold leading-[1.05] tracking-tight sm:text-5xl">Drill your algorithms</h1>
        <PageIntro>
          You&apos;ll see a case and moves that set it up. Do the setup on your cube, solve it with your algorithm, then
          mark how it went. Setups change every time and never just undo your algorithm. Pick which sets to mix and whether to
          include cases you&apos;ve learned. With both, In progress cases come up about six times as often as learned ones,
          and a miss brings a case back sooner. F2L cases come in all four slots, each with its own status, so mark the
          slots you know on the case page and pick which slots to drill.
        </PageIntro>
      </div>

      {puzzle === "3x3" && (
        <Link href="/drill/f2l" className="flex flex-col gap-1 rounded-xl border border-border bg-card p-5 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:p-6">
          <span className="text-lg font-bold">F2L solution lab →</span>
          <span className="text-sm text-muted-foreground">Train every slot and mirrors. Check your own moves, compare shorter solutions and practice weak spots.</span>
        </Link>
      )}

      <div className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold">Puzzle</span>
          <PuzzleSelect value={puzzle} onChange={setPuzzle} />
        </div>

        {puzzle === "3x3" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">Hands</span>
            <HandsToggle />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold">Sets</span>
          <ToggleGroup
            multiple
            value={filter.sets}
            onValueChange={(v) =>
              v.length > 0 &&
              // Keep the other puzzles' picks as they were.
              filterStore.write({ ...stored, sets: SETS.filter((s) => (puzzleSets.includes(s) ? v.includes(s) : stored.sets.includes(s))) })
            }
            variant="outline"
            spacing={2}
            className="max-w-full flex-wrap justify-end"
            aria-label="Algorithm sets"
          >
            {puzzleSets.map((s) => (
              <ToggleGroupItem key={s} value={s} className="px-3 font-semibold aria-pressed:bg-foreground aria-pressed:text-background">
                {setLabel(s)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {filter.sets.includes("F2L") && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">F2L slots</span>
            <ToggleGroup
              multiple
              value={[...slotsOf(filter)]}
              onValueChange={(v) => v.length > 0 && filterStore.write({ ...stored, slots: F2L_SLOTS.filter((s) => v.includes(s)) })}
              variant="outline"
              spacing={2}
              className="max-w-full flex-wrap justify-end"
              aria-label="F2L slots"
            >
              {F2L_SLOTS.map((s) => (
                <ToggleGroupItem
                  key={s}
                  value={s}
                  title={SLOT_INFO[s].label}
                  aria-label={SLOT_INFO[s].label}
                  className="px-3 font-semibold aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {s}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold">Cases</span>
          <ToggleGroup
            value={[filter.status]}
            onValueChange={(v) => v[0] && filterStore.write({ ...stored, status: v[0] as StatusFilter })}
            variant="outline"
            spacing={0}
            aria-label="Which cases to drill"
          >
            {STATUS_FILTERS.map((f) => (
              <ToggleGroupItem key={f.value} value={f.value} className="px-3 font-semibold aria-pressed:bg-foreground aria-pressed:text-background">
                {f.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">Mode</span>
            <ToggleGroup
              value={[filter.timed ? "timed" : "image"]}
              onValueChange={(v) => v[0] && filterStore.write({ ...stored, timed: v[0] === "timed" })}
              variant="outline"
              spacing={0}
              aria-label="Drill mode"
            >
              {MODES.map((m) => (
                <ToggleGroupItem key={m.value} value={m.value} className="px-3 font-semibold aria-pressed:bg-foreground aria-pressed:text-background">
                  {m.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          {filter.timed && (
            <p className="text-sm text-muted-foreground">
              You only get the setup moves. Press Set up once the cube is ready, then solve it and press Done. The time covers
              recognition and execution, from however you hold the cube.
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-3">
          <div className={cn("rounded-lg bg-muted p-4 transition-opacity", !includes("learning") && "opacity-40")}>
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="size-2.5 rounded-[2px] bg-learning" /> In progress
            </dt>
            <dd className="mt-1 text-4xl font-extrabold tabular-nums">{learning}</dd>
          </div>
          <div className={cn("rounded-lg bg-muted p-4 transition-opacity", !includes("learned") && "opacity-40")}>
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="size-2.5 rounded-[2px] bg-learned" /> Learned
            </dt>
            <dd className="mt-1 text-4xl font-extrabold tabular-nums">{learned}</dd>
          </div>
        </dl>

        {pool.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">
              {started.length > 0
                ? `No ${filter.status === "learning" ? "In progress" : "Learned"} ${PUZZLE_NAMES[puzzle]} cases in ${filter.sets.map(setLabel).join(", ")}. Pick another option above, or mark algorithms in the Library.`
                : `Nothing to drill on the ${PUZZLE_NAMES[puzzle]} yet. Mark algorithms as In progress or Learned in the Library and they'll show up here.`}
            </p>
            <Link href="/" className={buttonVariants({ size: "lg" })}>
              Open the Library
            </Link>
          </div>
        ) : (
          <Button size="lg" className="h-12 text-base font-bold" onClick={start}>
            Start drill
          </Button>
        )}
      </div>
    </div>
  );
}

type SessionState = { current: string; setup: string; recent: string[]; done: number; missed: number };
/** Where a timed drill is: doing the setup, solving with the clock running, or answering. */
type TimedPhase = "setup" | "timing" | "done";

/** A fresh setup for the case, built around the algorithm you use for it. */
function setupFor(id: string): string {
  const alg = ALGS_BY_ID.get(id)!;
  return makeSetup(alg, mainFor(alg, getProgress(), oneHandedOn(alg.puzzle)));
}

function Session({
  session,
  setSession,
  filter,
  progress,
}: {
  session: SessionState;
  setSession: (s: SessionState | null) => void;
  filter: DrillFilter;
  progress: Progress;
}) {
  const [revealed, setRevealed] = useState(false);
  const [hinted, setHinted] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const timed = filter.timed === true;
  const [phase, setPhase] = useState<TimedPhase>("setup");
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const alg = ALGS_BY_ID.get(session.current)!;
  // When this case appeared, for the answer time in Analyze.
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [session.current, session.done]);
  const entry = entryFor(progress, alg.id);
  const main = mainFor(alg, progress, useOneHanded(alg.puzzle));
  const notes = entry.notes?.trim();
  const allCount = algsFor(alg, progress).length;
  const reroll = useCallback(() => setSession({ ...session, setup: setupFor(alg.id) }), [alg.id, session, setSession]);
  // A timed drill hides the case until you stop the clock, then shows everything at once.
  const shown = revealed || (timed && phase === "done");
  const canAnswer = !timed || phase === "done";
  const startTimer = useCallback(() => {
    setStartedAt(performance.now());
    setPhase("timing");
  }, []);
  const stopTimer = useCallback(() => {
    setElapsed(performance.now() - startedAt);
    setPhase("done");
  }, [startedAt]);

  // Fade the header while the clock runs, as on the Timer.
  useEffect(() => {
    if (phase !== "timing") return;
    const root = document.documentElement;
    root.setAttribute("data-timing", "");
    return () => root.removeAttribute("data-timing");
  }, [phase]);

  // A smart cube answers by itself: solving the virtual case is Got it; a miss shows the algorithm first.
  const [cubeMiss, setCubeMiss] = useState<AttemptResult | null>(null);
  const answerRef = useRef<(success: boolean, cube?: AttemptResult) => void>(() => {});
  const cube = useCubeAnswer(alg, main, `${session.current}:${session.done}`, !timed && !cubeMiss, (r) => {
    if (r.ok) return answerRef.current(true, r);
    setCubeMiss(r);
    setRevealed(true);
  });

  const answer = useCallback(
    (success: boolean, cubeResult?: AttemptResult) => {
      if (!canAnswer) return;
      const wasLearned = entryFor(getProgress(), alg.id).status === "learned";
      recordAttempt(alg.id, success);
      const turned = cubeResult ?? cubeMiss ?? cube.take();
      const ms = timed ? elapsed : turned ? turned.recogMs + turned.execMs : performance.now() - shownAt.current;
      logDrillAttempt({
        id: alg.id,
        ok: success,
        ms: Math.round(ms),
        revealed,
        hinted,
        ...(timed && { timed: true }),
        ...(turned && { recogMs: Math.round(turned.recogMs), execMs: Math.round(turned.execMs), moveCount: turned.moveCount, cube: true }),
        at: Date.now(),
      });
      setCubeMiss(null);
      if (!success && wasLearned) {
        toast(`Missed ${alg.name}`, {
          description: "It's marked Learned. Move it back to get more practice?",
          action: { label: "Move to In progress", onClick: () => setStatus(alg.id, "learning") },
        });
      }
      const next = pickNext(poolFor(getProgress(), filter), session.recent);
      setRevealed(false);
      setHinted(false);
      setEditingNotes(false);
      setPhase("setup");
      if (!next) return setSession(null);
      setSession({
        current: next,
        setup: setupFor(next),
        recent: [...session.recent, next].slice(-10),
        done: session.done + 1,
        missed: session.missed + (success ? 0 : 1),
      });
    },
    [alg, canAnswer, timed, elapsed, revealed, hinted, session, filter, setSession, cube, cubeMiss],
  );
  answerRef.current = answer;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("input, textarea, [role=listbox]")) return;
      if (timed && phase === "timing") {
        // Any key stops the clock, like a timer.
        if (e.repeat) return;
        e.preventDefault();
        if (e.key === "Escape") setSession(null);
        else stopTimer();
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        if (target?.closest("button, a")) return;
        e.preventDefault();
        if (!timed) setRevealed(true);
        else if (phase === "setup" && !e.repeat) startTimer();
      } else if (e.key === "j" || e.key === "ArrowLeft") {
        answer(false);
      } else if (e.key === "k" || e.key === "ArrowRight") {
        answer(true);
      } else if (e.key === "h") {
        if (notes && !timed) setHinted(true);
      } else if (e.key === "n") {
        if (!timed || phase === "setup") reroll();
      } else if (e.key === "Escape") {
        setSession(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, notes, reroll, setSession, timed, phase, startTimer, stopTimer]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 md:py-10">
      <div className="flex items-center justify-between gap-4">
        <Button variant="outline" onClick={() => setSession(null)}>
          End session <Kbd className="ml-1 hidden sm:inline-flex">Esc</Kbd>
        </Button>
        <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{session.done}</span> done
          {session.missed > 0 && (
            <>
              , <span className="font-semibold text-missed">{session.missed}</span> missed
            </>
          )}
        </p>
      </div>

      <div className="grid flex-1 items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-10">
        <div
          key={alg.id}
          className="mx-auto w-full max-w-64 animate-in rounded-2xl bg-muted p-5 duration-200 fade-in-0 sm:max-w-sm md:max-w-none md:p-10"
        >
          {timed && phase !== "done" ? (
            <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
              <EyeOffIcon className="size-8" aria-hidden />
              Hidden until you stop the clock
            </div>
          ) : (
            <CaseImage alg={alg} className="w-full" />
          )}
        </div>

        <div className="flex flex-col gap-7">
          {timed && phase !== "setup" && (
            <section aria-label="Time" className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-muted-foreground">
                {phase === "timing" ? "Recognize and solve" : "Recognition and execution"}
              </h2>
              {phase === "timing" ? (
                <RunningClock since={startedAt} />
              ) : (
                <p className="font-clock text-[clamp(3rem,8vw,5.5rem)] leading-none tabular-nums">{formatMs(elapsed)}</p>
              )}
            </section>
          )}

          {alg.slot && (
            <p key={alg.id} className="flex animate-in items-center gap-3 duration-200 fade-in-0">
              <span className="rounded-md bg-foreground px-2.5 py-1 font-mono text-lg font-bold text-background">{alg.slot}</span>
              <span className="text-xl font-extrabold tracking-tight">{SLOT_INFO[alg.slot].label} slot</span>
            </p>
          )}

          {(!timed || phase !== "timing") && (
            <section aria-labelledby="setup-label">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 id="setup-label" className="text-sm font-semibold text-muted-foreground">
                  Set up from solved, {HOLD[alg.puzzle]}
                </h2>
                {(!timed || phase === "setup") && (
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={reroll}>
                    <RefreshCwIcon data-icon="inline-start" />
                    New setup <Kbd className="ml-1 hidden sm:inline-flex">N</Kbd>
                  </Button>
                )}
              </div>
              <MoveSequence
                key={session.setup}
                alg={session.setup}
                className="animate-in text-[clamp(1.35rem,2.8vw,2.1rem)] leading-tight tracking-tight duration-200 fade-in-0"
              />
            </section>
          )}

          <section aria-labelledby="answer-label" className="rounded-xl border border-border bg-card p-5">
            <h2 id="answer-label" className="sr-only">
              Algorithm
            </h2>
            {shown ? (
              <div className="flex flex-col gap-4 animate-in duration-200 fade-in-0">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-2xl font-extrabold">{alg.name}</span>
                  <span className="text-sm text-muted-foreground">{alg.group}</span>
                  <Link
                    href={`/algs/${alg.id}`}
                    className="ml-auto text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    All {allCount} algorithms
                  </Link>
                </div>
                <MoveSequence alg={main} className="text-[clamp(1.25rem,2.6vw,1.9rem)] leading-tight font-bold text-foreground" />
                {notes || editingNotes ? (
                  <Notes id={alg.id} notes={entry.notes} editing={editingNotes} setEditing={setEditingNotes} />
                ) : (
                  <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setEditingNotes(true)}>
                    <PencilIcon data-icon="inline-start" />
                    Add notes
                  </Button>
                )}
                <StatusToggle id={alg.id} status={entry.status} size="default" className="max-w-md" />
                {cubeMiss ? (
                  <CubeAnswerLine missed={cubeMiss} />
                ) : (
                  cube.active && <CubeAnswerLine turns={cube.turns} />
                )}
              </div>
            ) : timed ? (
              phase === "setup" ? (
                <Button size="lg" className="h-12 w-full text-base font-bold" onClick={startTimer}>
                  Set up, start the clock <Kbd className="ml-1 hidden bg-black/15 text-inherit sm:inline-flex">Space</Kbd>
                </Button>
              ) : (
                <Button size="lg" className="h-20 w-full text-lg font-bold" onClick={stopTimer}>
                  Done <Kbd className="ml-1 hidden bg-black/15 text-inherit sm:inline-flex">Any key</Kbd>
                </Button>
              )
            ) : (
              <div className="flex flex-col gap-4">
                {cube.active && <CubeAnswerLine turns={cube.turns} />}
                {hinted && (notes || editingNotes) && <Notes id={alg.id} notes={entry.notes} editing={editingNotes} setEditing={setEditingNotes} />}
                <div className="flex gap-3">
                  {notes && !hinted && (
                    <Button variant="outline" size="lg" className="h-12 text-base font-semibold" onClick={() => setHinted(true)}>
                      <LightbulbIcon data-icon="inline-start" />
                      Hint <Kbd className="ml-1 hidden sm:inline-flex">H</Kbd>
                    </Button>
                  )}
                  <Button variant="secondary" size="lg" className="h-12 flex-1 text-base font-semibold" onClick={() => setRevealed(true)}>
                    Reveal algorithm <Kbd className="ml-1 hidden sm:inline-flex">Space</Kbd>
                  </Button>
                </div>
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Button
              size="lg"
              variant="outline"
              className="h-14 border-missed/40 text-base font-bold text-missed hover:bg-missed/10 hover:text-missed"
              disabled={!canAnswer}
              onClick={() => answer(false)}
            >
              Missed <Kbd className="ml-1 hidden sm:inline-flex">J</Kbd>
            </Button>
            <Button
              size="lg"
              className={cn("h-14 bg-learned text-base font-bold text-learned-foreground hover:bg-learned/85")}
              disabled={!canAnswer}
              onClick={() => answer(true)}
            >
              Got it <Kbd className="ml-1 hidden bg-black/15 text-inherit sm:inline-flex">K</Kbd>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The drill clock while it runs. */
function RunningClock({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <p className="font-clock text-[clamp(3rem,8vw,5.5rem)] leading-none tabular-nums" role="timer">
      {formatMs(Math.max(0, now - since), 1)}
    </p>
  );
}

function Notes({
  id,
  notes,
  editing,
  setEditing,
}: {
  id: string;
  notes: string | undefined;
  editing: boolean;
  setEditing: (editing: boolean) => void;
}) {
  return (
    <div className="animate-in rounded-lg bg-muted p-4 duration-200 fade-in-0">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <LightbulbIcon className="size-4" aria-hidden /> Your notes
        </h3>
        <Button variant="ghost" size="sm" className="-my-1 text-muted-foreground" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Edit"}
        </Button>
      </div>
      {editing ? (
        <NotesField id={id} notes={notes} onDone={() => setEditing(false)} autoFocus className="bg-background dark:bg-background" />
      ) : (
        <p className="whitespace-pre-wrap text-base leading-relaxed">{notes?.trim()}</p>
      )}
    </div>
  );
}
