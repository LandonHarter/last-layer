"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { setOneHanded, useOneHanded } from "@/lib/hands";
import { cn } from "@/lib/utils";

const ITEM = "px-3 font-semibold aria-pressed:bg-foreground aria-pressed:text-background";

/** Which algorithms you're working on for the 3x3: your usual ones, or your one-handed ones. */
export function HandsToggle({ size = "default", className }: { size?: "default" | "sm" | "lg"; className?: string }) {
  const on = useOneHanded("3x3");
  return (
    <ToggleGroup value={[on ? "one" : "two"]} onValueChange={(v) => v[0] && setOneHanded(v[0] === "one")} variant="outline" size={size} spacing={0} aria-label="Hands" className={cn("shrink-0", className)}>
      <ToggleGroupItem value="two" className={ITEM}>
        Two hands
      </ToggleGroupItem>
      <ToggleGroupItem value="one" className={ITEM}>
        One-handed
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/** Marks an algorithm that suits one hand. */
export function OneHandTag({ className }: { className?: string }) {
  return (
    <span title="Suits one hand" className={cn("rounded-sm bg-muted px-1 text-xs font-semibold text-foreground ring-1 ring-border", className)}>
      OH
    </span>
  );
}
