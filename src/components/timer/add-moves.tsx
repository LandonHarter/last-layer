"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Add a fewest moves result worked out away from the app: a move count, or a DNF. */
export function AddMovesButton({ onAdd }: { onAdd: (moves: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const dnf = /^dnf$/i.test(text.trim());
  const moves = /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : 0;
  // WCA E2d1: a solution over 80 moves is a DNF.
  const ok = dnf || (moves >= 1 && moves <= 80);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setText("");
      }}
    >
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}>
        <PlusIcon data-icon="inline-start" />
        Add result
      </PopoverTrigger>
      <PopoverContent className="w-72 gap-3 p-4">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok) return;
            onAdd(dnf ? null : moves);
            setOpen(false);
            setText("");
          }}
        >
          <label htmlFor="add-moves" className="text-sm font-medium">
            Moves
          </label>
          <div className="flex gap-2">
            <Input id="add-moves" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoFocus aria-invalid={!!text.trim() && !ok} placeholder="28" className="h-9 font-mono" />
            <Button type="submit" className="h-9" disabled={!ok}>
              Add
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">Up to 80 moves, or DNF. Saved with the scramble above, then you get a new one.</p>
        </form>
      </PopoverContent>
    </Popover>
  );
}
