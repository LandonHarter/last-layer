"use client";

import { useMemo } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ALGS_BY_ID } from "@/data/algs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Face } from "@/lib/cube";
import { setStatus, useProgress } from "@/lib/progress";
import { baselineFrom } from "@/lib/review/baseline";
import { COLOUR_NAME, crossFacesFor, reviewSolve, type Finding, type FindingAction, type StepReview } from "@/lib/review/review";
import { opposite } from "@/lib/smartcube/state";
import { formatMs, sessionEvent, updateTimerSettings, useDrillLog, useTimerData, useTimerSettings, type Solve, type TimerSettings } from "@/lib/solves";
import { SLOT_INFO } from "@/lib/f2l-slot";
import { cn } from "@/lib/utils";

const TOP = 3;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Tips for one smart cube solve: the biggest time losses first, then each step against your usual. */
export function SolveReview({ solve, onJump }: { solve: Solve; onJump: (turn: number) => void }) {
  const { solves, sessions } = useTimerData();
  const progress = useProgress();
  const drillLog = useDrillLog();
  const settings = useTimerSettings();
  const baseline = useMemo(() => {
    const session = baselineFrom(solves.filter((s) => s.session === solve.session), solve.id);
    if (session) return session;
    const cube3 = new Set(sessions.filter((s) => sessionEvent(s) === "3x3").map((s) => s.id));
    return baselineFrom(solves.filter((s) => cube3.has(s.session)), solve.id);
  }, [solves, sessions, solve.session, solve.id]);
  const review = useMemo(
    () => reviewSolve(solve, { baseline, progress, drillLog, crossFaces: crossFacesFor(settings.crossColors, settings.crossColor) }),
    [solve, baseline, progress, drillLog, settings.crossColors, settings.crossColor],
  );

  if (!review) return <p className="text-sm text-muted-foreground">No cross, F2L, OLL and PLL found in this solve, so there&apos;s nothing to review.</p>;

  const top = review.findings.slice(0, TOP);
  const rest = review.findings.slice(TOP);
  const { top: up, front } = review.hold;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Turns are written with the {COLOUR_NAME[review.cross]} cross down, {COLOUR_NAME[up]} up and {COLOUR_NAME[front]} in front. A smart cube can&apos;t see
        rotations, so only face turns count.{" "}
        {review.baselineCount
          ? `Times are compared with your last ${review.baselineCount} smart cube solves.`
          : "With fewer than 5 other smart cube solves, looks are judged against fixed targets."}
      </p>

      <section className="flex flex-col gap-2">
        <h3 className="font-heading text-lg font-extrabold tracking-tight">Biggest wins</h3>
        {top.length ? (
          <ol className="flex flex-col gap-2">
            {top.map((f, i) => (
              <li key={i} className="flex flex-col gap-1.5 rounded-lg border border-border p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{f.title}</span>
                  <Lost ms={f.lostMs} />
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{f.detail}</p>
                <FindingButtons finding={f} onJump={onJump} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">Clean solve: nothing here cost you more than a tenth of a second.</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-heading text-lg font-extrabold tracking-tight">Step by step</h3>
        <ol className="flex flex-col divide-y divide-border text-sm">
          {review.steps.map((r, i) => (
            <StepRow key={i} row={r} findings={rest.filter((f) => f.step === i)} onJump={onJump} />
          ))}
        </ol>
      </section>
    </div>
  );
}

function Lost({ ms }: { ms: number }) {
  return <span className="shrink-0 text-sm font-semibold tabular-nums text-missed">≈{formatMs(ms)} s</span>;
}

function StepRow({ row, findings, onJump }: { row: StepReview; findings: Finding[]; onJump: (turn: number) => void }) {
  const s = row.step;
  const total = s.recogMs + s.execMs;
  const diff = row.usualMs !== undefined && !s.skipped ? total - row.usualMs : undefined;
  const sub = row.slot ? SLOT_INFO[row.slot].label : row.caseId ? ALGS_BY_ID.get(row.caseId)?.name : undefined;
  return (
    <li className="flex flex-col gap-1.5 py-2">
      <button type="button" onClick={() => onJump(s.first)} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3 rounded-md text-left tabular-nums hover:bg-muted">
        <span className="min-w-0">
          <span className="font-semibold">{row.label}</span>
          {sub && <span className="text-muted-foreground"> · {sub}</span>}
          <span className="block text-xs text-muted-foreground">
            {s.skipped
              ? "Skip"
              : `${row.htm} turn${row.htm === 1 ? "" : "s"}, ${row.tps.toFixed(1)} per second${row.name === "cross" ? "" : `, ${formatMs(s.recogMs)} look`}`}
          </span>
        </span>
        <span className={cn("text-xs", diff === undefined ? "text-muted-foreground" : diff > 0 ? "text-missed" : "text-learned")}>
          {diff === undefined ? "" : `${diff > 0 ? "+" : "−"}${formatMs(Math.abs(diff))}`}
        </span>
        <span className="font-semibold">{s.skipped ? "" : formatMs(total)}</span>
      </button>
      {!s.skipped && row.turns && <p className="font-mono text-xs text-muted-foreground">{row.turns}</p>}
      {findings.map((f, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-md bg-muted/60 p-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{f.title}</span>
            <Lost ms={f.lostMs} />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{f.detail}</p>
          <FindingButtons finding={f} onJump={onJump} />
        </div>
      ))}
    </li>
  );
}

function FindingButtons({ finding, onJump }: { finding: Finding; onJump: (turn: number) => void }) {
  if (finding.turn === undefined && !finding.action) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {finding.turn !== undefined && (
        <Button variant="outline" size="sm" onClick={() => onJump(finding.turn!)}>
          {finding.turn ? `Show turn ${finding.turn}` : "Show the start"}
        </Button>
      )}
      {finding.action && <ActionButton action={finding.action} />}
    </div>
  );
}

function ActionButton({ action }: { action: FindingAction }) {
  const cls = buttonVariants({ variant: "outline", size: "sm" });
  if (action.kind === "learn" && action.caseId) {
    const id = action.caseId;
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setStatus(id, "learning");
          toast(`${ALGS_BY_ID.get(id)?.name ?? "Case"} is In progress`);
        }}
      >
        {action.label}
      </Button>
    );
  }
  const href = action.kind === "open" && action.caseId ? `/algs/${action.caseId}` : action.kind === "f2l-lab" ? "/drill/f2l" : "/drill";
  return (
    <Link href={href} className={cls}>
      {action.label}
    </Link>
  );
}

const FACES: Face[] = ["U", "D", "F", "B", "R", "L"];

/** Settings: the cross colours the solve review may suggest. */
export function CrossColorSettings({ settings }: { settings: TimerSettings }) {
  const row = "flex items-center justify-between gap-4";
  const item = "px-2.5 aria-pressed:bg-foreground aria-pressed:text-background";
  const label = (f: Face) => (settings.crossColors === "dual" ? `${cap(COLOUR_NAME[f])} and ${COLOUR_NAME[opposite[f]]}` : cap(COLOUR_NAME[f]));
  const items = FACES.filter((f) => settings.crossColors !== "dual" || ["U", "F", "R"].includes(f)).map((f) => ({ value: f, label: label(f) }));
  const colour = settings.crossColors === "dual" && !["U", "F", "R"].includes(settings.crossColor) ? opposite[settings.crossColor] : settings.crossColor;
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className={row}>
        <span className="text-sm font-medium">Cross colours</span>
        <ToggleGroup
          value={[settings.crossColors]}
          onValueChange={(v) => v[0] && updateTimerSettings({ crossColors: v[0] as TimerSettings["crossColors"] })}
          variant="outline"
          size="sm"
          spacing={0}
          aria-label="Cross colours"
        >
          <ToggleGroupItem value="fixed" className={item}>One</ToggleGroupItem>
          <ToggleGroupItem value="dual" className={item}>Opposites</ToggleGroupItem>
          <ToggleGroupItem value="full" className={item}>Any</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {settings.crossColors !== "full" && (
        <Select items={items} value={colour} onValueChange={(v) => v && updateTimerSettings({ crossColor: v as Face })}>
          <SelectTrigger className="h-9 w-full" aria-label="Cross colour">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((d) => (
              <SelectItem key={d.value} value={d.value}>
                {d.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">The review of a smart cube solve only suggests a shorter cross on these colours.</p>
    </div>
  );
}
