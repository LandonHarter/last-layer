"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, DownloadIcon, PlayIcon, Trash2Icon, VideoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { eventName } from "@/lib/events";
import { formatMs, formatSolve } from "@/lib/solves";
import { cn } from "@/lib/utils";
import { backfillPoster } from "@/lib/video/clip-library";
import type { ClipEntry } from "@/lib/video/library";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** One saved clip: still picture, time, cases and details. Click to watch. */
export function ClipCard({
  entry: e,
  stat,
  caseName,
  selecting,
  selected,
  onToggle,
  onOpen,
  onDownload,
  onDelete,
  onPoster,
}: {
  entry: ClipEntry;
  /** The number the library is sorted by, when it isn't the time or date. */
  stat: string | null;
  caseName: (id: string) => string;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onPoster: (url: string) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const [confirm, setConfirm] = useState(false);

  // No still yet (saved before there were any): make one once the card is in view.
  useEffect(() => {
    if (e.posterUrl || !ref.current) return;
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        io.disconnect();
        backfillPoster(e, onPoster);
      },
      { rootMargin: "200px" },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [e, onPoster]);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  const cases = [e.oll, e.pll].filter((id): id is string => !!id);
  const details = [
    e.session?.name,
    e.event !== "3x3" ? eventName(e.event) : null,
    e.solve.inspectionMs !== undefined ? `Inspection ${formatMs(e.solve.inspectionMs, 1)} s` : null,
    e.durationMs > 0 ? `${formatMs(e.durationMs, 0)} s clip` : null,
    mb(e.bytes),
  ].filter(Boolean);

  return (
    <li ref={ref} className={cn("group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card", selected && "ring-2 ring-primary")}>
      <button
        type="button"
        onClick={selecting ? onToggle : onOpen}
        aria-pressed={selecting ? selected : undefined}
        aria-label={selecting ? `Select clip of ${formatSolve(e.solve)}` : `Watch clip of ${formatSolve(e.solve)}`}
        className="relative aspect-video w-full overflow-hidden bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {e.posterUrl ? (
          <img src={e.posterUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <VideoIcon aria-hidden="true" className="absolute top-1/2 left-1/2 size-8 -translate-1/2 text-muted-foreground/60" />
        )}
        <span className="absolute bottom-2 left-2 rounded-lg bg-background/85 px-2 pt-1 pb-1.5 font-clock text-2xl leading-none backdrop-blur-md">
          <span className={e.solve.penalty === "dnf" ? "text-missed" : undefined}>{formatSolve(e.solve)}</span>
        </span>
        {selecting ? (
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-2 left-2 flex size-6 items-center justify-center rounded-md border-2 border-background bg-background/85",
              selected && "border-primary bg-primary text-primary-foreground",
            )}
          >
            {selected && <CheckIcon className="size-4" />}
          </span>
        ) : (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
            <span className="flex size-12 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm backdrop-blur-md">
              <PlayIcon className="size-5 translate-x-px fill-current" />
            </span>
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold">{dateFormat.format(e.solve.at)}</span>
          {!selecting && (
            <div className="-mt-1 -mr-1.5 flex">
              <Button variant="ghost" size="icon-sm" onClick={onDownload} aria-label="Download">
                <DownloadIcon />
              </Button>
              <Button
                variant="ghost"
                size={confirm ? "sm" : "icon-sm"}
                className={cn("text-muted-foreground hover:text-missed", confirm && "text-missed")}
                onClick={() => (confirm ? onDelete() : setConfirm(true))}
                aria-label={confirm ? "Delete this clip for good" : "Delete clip"}
              >
                <Trash2Icon />
                {confirm && "Delete?"}
              </Button>
            </div>
          )}
        </div>
        {cases.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {cases.map((id) => (
              <span key={id} className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">
                {caseName(id)}
              </span>
            ))}
            {e.solve.moves && <span className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground">Smart cube</span>}
          </div>
        )}
        {stat && <p className="text-xs font-semibold tabular-nums">{stat}</p>}
        <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
      </div>
    </li>
  );
}
