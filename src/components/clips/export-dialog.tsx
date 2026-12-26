"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatSolve, useTimerSettings, type Solve } from "@/lib/solves";
import { downloadUrl } from "@/lib/video/clip-library";
import { encodeSupport, exportClip, exportFileName, hasOverlay, isCancel, needsConversion, saveBlob, type ExportFormat, type ExportJob, type ExportOptions, type OverlayOptions } from "@/lib/video/export";
import { savedClip } from "@/lib/video/recorder";

/** One clip to download: its solve, and case names for the caption. */
export type ExportItem = { solve: Solve; caseNames?: string[] };

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: "original", label: "Original" },
  { value: "mp4", label: "MP4" },
  { value: "webm", label: "WebM" },
];

/** Remembered for the page's life, so a run of downloads keeps the same choices. */
let lastChoice: { format: ExportFormat; trim: boolean; overlay: OverlayOptions } = { format: "original", trim: false, overlay: { clock: false, scramble: false, caption: false } };

/**
 * Download saved clips: the original file, or converted in the browser to MP4
 * or WebM, optionally trimmed to the solve and with the clock drawn on.
 */
export function ExportDialog({ items, open, onOpenChange }: { items: ExportItem[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { videoTailMs } = useTimerSettings();
  const [format, setFormat] = useState(lastChoice.format);
  const [trim, setTrim] = useState(lastChoice.trim);
  const [overlay, setOverlay] = useState(lastChoice.overlay);
  const [support, setSupport] = useState<{ mp4: boolean; webm: boolean } | null>(null);
  const [busy, setBusy] = useState<{ index: number; progress: number } | null>(null);
  const job = useRef<ExportJob | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    encodeSupport().then(setSupport);
  }, []);
  useEffect(() => {
    lastChoice = { format, trim, overlay };
  }, [format, trim, overlay]);

  const options: ExportOptions = { format, trim, overlay: hasOverlay(overlay) ? overlay : null };
  const convert = needsConversion(options);
  const canConvert = support ? support.mp4 || support.webm : true;
  const formatOk = format === "original" || !support || support[format];
  const single = items.length === 1 ? items[0] : null;

  async function run() {
    stop.current = false;
    let done = 0;
    try {
      for (let i = 0; i < items.length && !stop.current; i++) {
        const { solve, caseNames } = items[i];
        setBusy({ index: i, progress: 0 });
        const clip = await savedClip(solve.id);
        const info = { solve, mime: clip.mime, durationMs: clip.durationMs ?? 0, stopMs: clip.stopMs, caseNames };
        const name = exportFileName(info, options);
        if (!convert) {
          // The bucket names the file; a link's own download name is ignored on another origin.
          const a = document.createElement("a");
          a.href = await downloadUrl(solve.id, name);
          document.body.append(a);
          a.click();
          a.remove();
          // Browsers drop downloads started too close together.
          await new Promise((r) => setTimeout(r, 500));
        } else {
          job.current = exportClip(clip.url, info, options, (p) => setBusy({ index: i, progress: p }), videoTailMs);
          saveBlob(await job.current.promise, name);
        }
        done++;
      }
      if (!stop.current) {
        toast(items.length === 1 ? "Downloaded the clip" : `Downloaded ${done} clips`);
        onOpenChange(false);
      }
    } catch (e) {
      if (isCancel(e)) toast(done ? `Stopped after ${done} of ${items.length}` : "Download cancelled");
      else toast((e as Error).message || "Couldn't download the clip.");
    } finally {
      job.current = null;
      setBusy(null);
    }
  }

  function cancel() {
    stop.current = true;
    job.current?.cancel();
  }

  const setOverlayPart = (key: keyof OverlayOptions, on: boolean) => setOverlay((o) => ({ ...o, [key]: on }));
  const pct = busy ? Math.round(((busy.index + (convert ? busy.progress : 1)) / items.length) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold tracking-tight">{single ? `Download clip of ${formatSolve(single.solve)}` : `Download ${items.length} clips`}</DialogTitle>
          <DialogDescription>Converting runs in this browser, so it takes a moment and nothing is uploaded.</DialogDescription>
        </DialogHeader>

        <fieldset disabled={!!busy} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Format</span>
            <ToggleGroup value={[format]} onValueChange={(v) => v[0] && setFormat(v[0] as ExportFormat)} variant="outline" spacing={0} aria-label="Format">
              {FORMATS.map((f) => (
                <ToggleGroupItem
                  key={f.value}
                  value={f.value}
                  disabled={f.value !== "original" && support !== null && !support[f.value as "mp4" | "webm"]}
                  className="px-4 aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {f.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              {format === "original" && (convert ? "Trimming or drawing on needs a conversion, so it keeps the original's format." : "The file as it was saved, usually WebM.")}
              {format === "mp4" && "H.264. Plays everywhere, including phones and social apps."}
              {format === "webm" && "VP9. Smaller, plays in browsers."}
            </p>
            {!formatOk && <p className="text-xs text-missed">This browser can&apos;t make {format.toUpperCase()} files.</p>}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Options</span>
            <Check checked={trim} onChange={setTrim} label="Trim to the solve" hint="From inspection (or the start) to a second after the stop." />
            <Check checked={overlay.clock} onChange={(v) => setOverlayPart("clock", v)} label="Clock" hint="The timer's face in the corner, with the step you're on." />
            <Check checked={overlay.caption} onChange={(v) => setOverlayPart("caption", v)} label="Caption" hint="Final time, date and cases at the top." />
            <Check checked={overlay.scramble} onChange={(v) => setOverlayPart("scramble", v)} label="Scramble" hint="The scramble at the top." />
            {!canConvert && convert && <p className="text-xs text-missed">This browser can&apos;t convert video. Try Chrome, Edge or Safari, or download the original.</p>}
          </div>
        </fieldset>

        {busy && (
          <div className="flex flex-col gap-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Downloading" aria-valuenow={pct}>
              <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {items.length > 1 ? `Clip ${busy.index + 1} of ${items.length}. ` : ""}
              {convert ? `Converting… ${Math.round(busy.progress * 100)}%` : "Starting the download…"}
            </p>
          </div>
        )}

        <DialogFooter>
          {busy ? (
            <Button variant="outline" onClick={cancel}>
              Cancel
            </Button>
          ) : (
            <Button onClick={run} disabled={!formatOk || (convert && !canConvert)}>
              <DownloadIcon data-icon="inline-start" />
              Download
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-1 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
      <span className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}
