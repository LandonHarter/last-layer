"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { multiPoints } from "@/lib/events";
import { setCubesSolved, type Solve } from "@/lib/solves";
import { cn } from "@/lib/utils";

/** How many cubes of a multi-blind attempt were solved. It starts at all of them; take off the ones you missed. */
export function MultiResult({ solve, className }: { solve: Solve; className?: string }) {
  const tried = solve.cubesTried ?? 0;
  const solved = solve.cubesSolved ?? 0;
  const points = multiPoints(solved, tried);
  return (
    <div className={cn("flex items-center gap-2 text-sm", className)} role="group" aria-label="Cubes solved">
      <Button variant="outline" size="icon-sm" aria-label="One cube fewer" disabled={solved <= 0} onClick={() => setCubesSolved(solve.id, solved - 1)}>
        <MinusIcon />
      </Button>
      <span className="tabular-nums" aria-live="polite">
        <span className="font-semibold">{solved}</span> of {tried} solved
        <span className={cn("ml-2", solve.penalty === "dnf" ? "text-missed" : "text-muted-foreground")}>
          {solve.penalty === "dnf" ? "DNF" : `${points} ${points === 1 ? "point" : "points"}`}
        </span>
      </span>
      <Button variant="outline" size="icon-sm" aria-label="One cube more" disabled={solved >= tried} onClick={() => setCubesSolved(solve.id, solved + 1)}>
        <PlusIcon />
      </Button>
    </div>
  );
}
