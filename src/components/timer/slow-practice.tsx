"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { MinusIcon, PauseIcon, PlayIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { metronome, useBeat } from "@/lib/metronome";
import { decodeMoves } from "@/lib/smartcube/moves";
import { onBeatShare, pausesOf, rampedBpm, MAX_BPM, MIN_BPM, type SlowSettings } from "@/lib/slow";
import { updateSessionSlow, type Solve } from "@/lib/solves";
import { mean } from "@/lib/stats";
import { cn } from "@/lib/utils";

type Phase = "idle" | "inspecting" | "holding" | "ready" | "running";

/** What a slow practice solve's turns say: pauses and, with a tempo, how many turns landed on a beat. */
export function slowStatsOf(solve: Solve, pauseMs: number) {
  const moves = decodeMoves(solve.moves);
  if (!moves.length) return null;
  const pauses = pausesOf(moves, pauseMs);
  return { ...pauses, onBeat: solve.bpm ? onBeatShare(moves, solve.bpm) : null };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line on a slow practice solve: its tempo, pauses and turns on the beat. */
export function slowLine(solve: Solve, pauseMs: number): string | null {
  const stats = slowStatsOf(solve, pauseMs);
  const parts: string[] = [];
  if (solve.bpm) parts.push(`${solve.bpm} bpm`);
  if (stats) {
    parts.push(plural(stats.count, "pause"));
    if (stats.count) parts.push(`longest ${seconds(stats.longestMs)}`);
    if (stats.onBeat !== null) parts.push(`${Math.round(stats.onBeat * 100)}% on beat`);
  }
  return parts.length ? parts.join(" · ") : null;
}

/**
 * The timer's slow practice engine: runs the metronome from inspection (or
 * the hold) to the stop, puts beat one on the clock start (or the first turn
 * a smart cube records), counts pauses live, beeps after a long one, and
 * speeds up after a clean solve.
 */
export function useSlowPractice({
  sessionId,
  slow,
  phase,
  startRef,
  beatOnFirstTurn,
  tracked,
}: {
  sessionId: string;
  slow: SlowSettings | null;
  phase: Phase;
  /** When the clock started (`performance.now()` time). */
  startRef: RefObject<number>;
  /** A smart cube records this solve, but something else runs the clock: beat one goes on its first turn. */
  beatOnFirstTurn: boolean;
  /** A smart cube records this solve's turns, so pauses can be counted. */
  tracked: boolean;
}) {
  const on = !!slow?.metronome;
  const [preview, setPreview] = useState(false);
  const slowRef = useRef(slow);
  slowRef.current = slow;

  useEffect(() => {
    if (slow) metronome.configure(slow);
  }, [slow]);

  // Ticking from inspection or the hold until the stop; or while trying it out.
  const playing = on && (phase !== "idle" || preview);
  useEffect(() => {
    if (!playing) return;
    metronome.start();
    return () => metronome.stop();
  }, [playing]);
  // A session switch or turning it off ends a try-out.
  useEffect(() => setPreview(false), [sessionId, on]);
  // Browsers only let audio start after a key press or tap on the page.
  useEffect(() => {
    if (!on) return;
    const unlock = () => metronome.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [on]);

  // Live pauses: the last turn, how many pauses so far, and the alert waiting for the next turn.
  const lastTurn = useRef<number | null>(null);
  const [livePauses, setLivePauses] = useState(0);
  const alertTimer = useRef<number | undefined>(undefined);
  const armAlert = useCallback(() => {
    window.clearTimeout(alertTimer.current);
    const s = slowRef.current;
    if (!s?.alert) return;
    alertTimer.current = window.setTimeout(() => metronome.alert(), s.alertMs);
  }, []);

  // Each attempt starts counting afresh; the clock start is beat one unless the first turn will be.
  useEffect(() => {
    if (phase === "idle") {
      window.clearTimeout(alertTimer.current);
      lastTurn.current = null;
      setLivePauses(0);
      return;
    }
    setPreview(false);
    if (phase !== "running") return;
    if (!beatOnFirstTurn) metronome.resync(startRef.current);
    if (tracked) armAlert();
  }, [phase, beatOnFirstTurn, tracked, startRef, armAlert]);

  /** A turn of a smart cube during the solve, at `at` (`performance.now()` time). */
  const turn = useCallback(
    (at: number) => {
      const s = slowRef.current;
      if (!s) return;
      if (lastTurn.current === null && beatOnFirstTurn) metronome.resync(at);
      if (lastTurn.current !== null && at - lastTurn.current > s.pauseMs) setLivePauses((n) => n + 1);
      lastTurn.current = at;
      armAlert();
    },
    [beatOnFirstTurn, armAlert],
  );

  /** The tempo to save with a solve that is stopping now. */
  const bpmNow = () => (slowRef.current?.metronome ? slowRef.current.bpm : undefined);

  /** After a solve is saved: speed up if the ramp says so, with Undo. */
  const solved = useCallback(
    (solve: Solve) => {
      const s = slowRef.current;
      if (!s || solve.penalty === "dnf") return;
      const stats = slowStatsOf(solve, s.pauseMs);
      const next = rampedBpm(s, stats ? stats.count : null);
      if (next === null) return;
      const before = s.bpm;
      updateSessionSlow(sessionId, { bpm: next });
      toast(`Tempo ${before} → ${next} bpm`, { action: { label: "Undo", onClick: () => updateSessionSlow(sessionId, { bpm: before }) } });
    },
    [sessionId],
  );

  return { turn, bpmNow, solved, livePauses, preview, setPreview };
}

/** A dot that flashes on each beat (bigger on the accent), and the pauses so far while solving. */
export function BeatPulse({ slow, running, livePauses, tracked }: { slow: SlowSettings; running: boolean; livePauses: number; tracked: boolean }) {
  const beat = useBeat();
  if (!slow.metronome) return null;
  return (
    <div className="flex h-6 items-center justify-center gap-3 text-sm tabular-nums text-muted-foreground" aria-hidden="true">
      {slow.pulse && (
        <span
          key={beat?.index ?? "off"}
          className={cn(
            "rounded-full transition-none",
            beat ? "bg-primary" : "bg-muted",
            beat?.accent ? "size-4" : "size-3",
            beat && "motion-safe:animate-[beat-fade_var(--beat-ms)_ease-out_forwards]",
            // Without motion the dot swaps between full and faint on every beat instead of fading.
            beat && beat.index % 2 === 1 && "motion-reduce:opacity-50",
          )}
          style={{ "--beat-ms": `${Math.round(60000 / slow.bpm)}ms` } as React.CSSProperties}
        />
      )}
      {running && tracked && <span>{plural(livePauses, "pause")}</span>}
    </div>
  );
}

const ITEM = "px-2.5 aria-pressed:bg-foreground aria-pressed:text-background";

function OnOff({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <ToggleGroup value={[value ? "on" : "off"]} onValueChange={(v) => v[0] && onChange(v[0] === "on")} variant="outline" size="sm" spacing={0} aria-label={label}>
      <ToggleGroupItem value="off" className={ITEM}>
        Off
      </ToggleGroupItem>
      <ToggleGroupItem value="on" className={ITEM}>
        On
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/** A number field that saves on blur or Enter, in the unit shown after it. */
function NumberField({
  value,
  onSave,
  min,
  max,
  step = 1,
  unit,
  label,
  scale = 1,
}: {
  value: number;
  onSave: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit: string;
  label: string;
  /** Stored value per shown unit (1000 for seconds stored as ms). */
  scale?: number;
}) {
  const [text, setText] = useState(String(value / scale));
  useEffect(() => setText(String(value / scale)), [value, scale]);
  const save = () => {
    const n = Number(text);
    if (!Number.isFinite(n) || text.trim() === "") return setText(String(value / scale));
    onSave(Math.min(max, Math.max(min, Math.round(n * scale))));
  };
  return (
    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <Input
        type="number"
        inputMode="decimal"
        min={min / scale}
        max={max / scale}
        step={step}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        className="h-8 w-20 text-right tabular-nums"
        aria-label={label}
      />
      {unit}
    </span>
  );
}

/**
 * Under the scramble in a slow practice session: the metronome on or off, its
 * tempo, a Try it button that plays it now, and the rest of the settings.
 */
export function SlowBar({ sessionId, slow, preview, onPreview }: { sessionId: string; slow: SlowSettings; preview: boolean; onPreview: (on: boolean) => void }) {
  const set = (change: Partial<SlowSettings>) => updateSessionSlow(sessionId, change);
  const bpm = (n: number) => set({ bpm: Math.min(MAX_BPM, Math.max(MIN_BPM, n)) });

  // [ and ] change the tempo by 5 when nothing else wants the keys.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "[") bpm(slow.bpm - 5);
      else if (e.key === "]") bpm(slow.bpm + 5);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const row = "flex items-center justify-between gap-4";
  return (
    <div className="flex flex-wrap items-center justify-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
      <span className="mr-1 text-sm font-medium">Metronome</span>
      <OnOff value={slow.metronome} onChange={(metronome) => set({ metronome })} label="Metronome" />
      {slow.metronome && (
        <>
          <Button variant="ghost" size="icon-sm" aria-label="Slower" onClick={() => bpm(slow.bpm - 5)}>
            <MinusIcon />
          </Button>
          <span className="min-w-16 text-center text-sm font-semibold tabular-nums" aria-live="polite">
            {slow.bpm} bpm
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Faster" onClick={() => bpm(slow.bpm + 5)}>
            <PlusIcon />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => {
              metronome.unlock();
              onPreview(!preview);
            }}
          >
            {preview ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
            {preview ? "Stop" : "Try it"}
          </Button>
        </>
      )}
      <Popover>
        <PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}>
          <SlidersHorizontalIcon data-icon="inline-start" />
          Slow practice
        </PopoverTrigger>
        <PopoverContent className="max-h-[min(40rem,calc(100svh-6rem))] w-80 gap-4 overflow-y-auto p-4">
          <p className="text-sm text-muted-foreground">
            Turn slowly and keep turning: one turn a beat, no stopping to look. The metronome starts with inspection (or the hold) and beat one lands on the
            clock start.
          </p>
          <div className="flex flex-col gap-2">
            <label className="flex items-center justify-between gap-4 text-sm font-medium" htmlFor="slow-bpm">
              Tempo
              <span className="tabular-nums text-muted-foreground">{slow.bpm} bpm</span>
            </label>
            <input
              id="slow-bpm"
              type="range"
              min={MIN_BPM}
              max={240}
              step={1}
              value={slow.bpm}
              onChange={(e) => bpm(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>
          <div className={row}>
            <span className="text-sm font-medium">Accent every</span>
            <ToggleGroup
              value={[String(slow.accent)]}
              onValueChange={(v) => v[0] && set({ accent: Number(v[0]) })}
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Accent every"
            >
              {[1, 2, 3, 4].map((n) => (
                <ToggleGroupItem key={n} value={String(n)} className={ITEM}>
                  {n === 1 ? "None" : n}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className={row}>
            <span className="text-sm font-medium">Click</span>
            <OnOff value={slow.sound} onChange={(sound) => set({ sound })} label="Click" />
          </div>
          <div className={row}>
            <span className="text-sm font-medium">Flash</span>
            <OnOff value={slow.pulse} onChange={(pulse) => set({ pulse })} label="Flash" />
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <div className={row}>
              <span className="text-sm font-medium">Speed up</span>
              <OnOff value={slow.rampOn} onChange={(rampOn) => set({ rampOn })} label="Speed up" />
            </div>
            {slow.rampOn && (
              <>
                <div className={row}>
                  <span className="text-sm">By</span>
                  <NumberField value={slow.rampStep} onSave={(rampStep) => set({ rampStep })} min={1} max={30} unit="bpm" label="Speed up by" />
                </div>
                <div className={row}>
                  <span className="text-sm">Up to</span>
                  <NumberField value={slow.rampMax} onSave={(rampMax) => set({ rampMax })} min={MIN_BPM} max={MAX_BPM} unit="bpm" label="Speed up to" />
                </div>
                <div className={row}>
                  <span className="text-sm">With at most</span>
                  <NumberField value={slow.maxPauses} onSave={(maxPauses) => set({ maxPauses })} min={0} max={20} unit="pauses" label="Most pauses" />
                </div>
                <p className="text-xs text-muted-foreground">
                  After each solve with no more pauses than that (smart cube), or after every solve without a cube, the tempo goes up. A toast offers Undo.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">With a smart cube, the gaps between your turns are timed.</p>
            <div className={row}>
              <span className="text-sm font-medium">A pause is over</span>
              <NumberField value={slow.pauseMs} onSave={(pauseMs) => set({ pauseMs })} min={300} max={10000} step={0.1} scale={1000} unit="s" label="Pause length" />
            </div>
            <div className={row}>
              <span className="text-sm font-medium">Beep on a pause</span>
              <OnOff value={slow.alert} onChange={(alert) => set({ alert })} label="Beep on a pause" />
            </div>
            {slow.alert && (
              <div className={row}>
                <span className="text-sm">After</span>
                <NumberField value={slow.alertMs} onSave={(alertMs) => set({ alertMs })} min={500} max={20000} step={0.5} scale={1000} unit="s" label="Beep after" />
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Keys: <kbd>[</kbd> slower, <kbd>]</kbd> faster.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** The sidebar card for a slow practice session: tempo, pauses and turns on the beat over the latest solves. */
export function SlowStats({ solves, slow }: { solves: Solve[]; slow: SlowSettings }) {
  const rows = useMemo(() => {
    const tracked = solves
      .map((s) => ({ solve: s, stats: slowStatsOf(s, slow.pauseMs) }))
      .filter((r): r is { solve: Solve; stats: NonNullable<ReturnType<typeof slowStatsOf>> } => r.stats !== null);
    // A window needs enough solves to mean something; All shows from the first.
    const last = (n: number, need = Math.min(n, 3)) => {
      const xs = tracked.slice(-n);
      if (xs.length < need) return null;
      const beats = xs.map((r) => r.stats.onBeat).filter((v): v is number => v !== null);
      return { n: xs.length, pauses: mean(xs.map((r) => r.stats.count)), longest: mean(xs.map((r) => r.stats.longestMs)), onBeat: beats.length ? mean(beats) : null };
    };
    return { tracked: tracked.length, five: last(5), twelve: last(12), all: last(Infinity, 1) };
  }, [solves, slow.pauseMs]);

  return (
    <section aria-labelledby="slow-heading" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="slow-heading" className="text-base font-extrabold tracking-tight">
          Slow practice
        </h2>
        <p className="text-sm tabular-nums text-muted-foreground">{slow.metronome ? `${slow.bpm} bpm` : "Metronome off"}</p>
      </div>
      {rows.tracked === 0 ? (
        <p className="text-sm text-muted-foreground">Solve with a smart cube to count your pauses: gaps over {seconds(slow.pauseMs)} between turns.</p>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="pb-1 font-medium">
                <span className="sr-only">Solves</span>
              </th>
              <th scope="col" className="pb-1 text-right font-medium">
                Pauses
              </th>
              <th scope="col" className="pb-1 text-right font-medium">
                Longest
              </th>
              <th scope="col" className="pb-1 text-right font-medium">
                On beat
              </th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Last 5", rows.five],
                ["Last 12", rows.twelve],
                ["All", rows.all],
              ] as const
            ).map(([label, r]) => (
              <tr key={label}>
                <th scope="row" className="py-0.5 text-left font-medium text-muted-foreground">
                  {label}
                </th>
                <td className="text-right font-semibold">{r ? r.pauses.toFixed(1) : "–"}</td>
                <td className="text-right">{r ? seconds(r.longest) : "–"}</td>
                <td className="text-right">{r?.onBeat != null ? `${Math.round(r.onBeat * 100)}%` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
