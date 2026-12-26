"use client";

import { MoveSequence } from "@/components/algs/move-sequence";
import { Button } from "@/components/ui/button";
import type { GuideStatus } from "@/lib/smartcube/guide";
import { markSolved } from "@/lib/smartcube/store";
import { cn } from "@/lib/utils";

/** How far a smart cube is through a scramble, as `MoveSequence` progress. */
export function guideProgress(guide: GuideStatus | null): { done: number; half?: boolean } | undefined {
  if (guide?.kind === "on") return guide;
  if (guide?.kind === "off") return { done: guide.done };
  if (guide?.kind === "scrambled") return { done: Infinity };
  return undefined;
}

/** Under the scramble with a smart cube: what to do next. */
export function CubeGuideLine({
  guide,
  live,
  connected,
  notLive = "Smart cubes work in 3x3 sessions.",
}: {
  guide: GuideStatus | null;
  live: boolean;
  connected: boolean;
  /** Said when a cube is connected but this puzzle can't use it. */
  notLive?: string;
}) {
  const line = "flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm";
  if (!connected) return <p className={cn(line, "text-muted-foreground")}>Connect your smart cube with the Bluetooth button at the top.</p>;
  if (!live) return <p className={cn(line, "text-muted-foreground")}>{notLive}</p>;
  if (!guide) return null;
  if (guide.kind === "off")
    return (
      <div className={cn(line, "text-missed")} aria-live="polite">
        Undo <MoveSequence alg={guide.fix} className="text-base" />
      </div>
    );
  if (guide.kind === "lost")
    return (
      <div className={cn(line, "pointer-events-auto text-muted-foreground")} onPointerDown={(e) => e.stopPropagation()}>
        Solve the cube to start this scramble, or if it is solved,
        <Button variant="outline" size="sm" onClick={markSolved}>
          Mark solved
        </Button>
      </div>
    );
  return null;
}
