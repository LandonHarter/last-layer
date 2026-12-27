"use client";

import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, Conversion, ConversionCanceledError, Input, Mp4OutputFormat, Output, QUALITY_HIGH, UrlSource, WebMOutputFormat, canEncodeVideo, type VideoSample } from "mediabunny";
import { formatSolve, type Solve } from "../solves";
import { isBlackFrame, sampleTimes } from "./black";
import { clipFileName, trimWindow } from "./library";
import { buildTimeline, clockAt, type ClockFace, type SegmentKind } from "./timeline";

/**
 * Downloading a saved clip in another format, trimmed to the solve or with the
 * clock drawn on. Everything runs in the browser with WebCodecs (Mediabunny):
 * the file is read straight from its presigned URL, converted, and saved.
 */

export type ExportFormat = "original" | "mp4" | "webm";

export type OverlayOptions = {
  /** The clock as the timer showed it, with the step under it. */
  clock: boolean;
  /** The scramble along the top. */
  scramble: boolean;
  /** Final time, date and cases in the top corner. */
  caption: boolean;
};

export type ExportOptions = {
  format: ExportFormat;
  trim: boolean;
  overlay: OverlayOptions | null;
};

export type ExportClip = { solve: Solve; mime: string; durationMs: number; stopMs: number | null; caseNames?: string[] };

export const NO_OVERLAY: OverlayOptions = { clock: false, scramble: false, caption: false };
export const hasOverlay = (o: OverlayOptions | null): o is OverlayOptions => !!o && (o.clock || o.scramble || o.caption);

/** The original file needs no work unless it is trimmed or drawn on. */
export const needsConversion = (o: ExportOptions) => o.format !== "original" || o.trim || hasOverlay(o.overlay);

const sourceFormat = (mime: string): "mp4" | "webm" => (mime.includes("mp4") ? "mp4" : "webm");

/** Which formats this browser can encode (checked once). */
let support: Promise<Record<"mp4" | "webm", boolean>> | null = null;
export function encodeSupport() {
  support ??= (async () => {
    if (typeof VideoEncoder === "undefined") return { mp4: false, webm: false };
    const [avc, vp9, vp8] = await Promise.all([canEncodeVideo("avc", { width: 1280, height: 720 }), canEncodeVideo("vp9", { width: 1280, height: 720 }), canEncodeVideo("vp8", { width: 1280, height: 720 })]);
    return { mp4: avc, webm: vp9 || vp8 };
  })().catch(() => ({ mp4: false, webm: false }));
  return support;
}

export function exportFileName(clip: ExportClip, o: ExportOptions) {
  const ext = o.format === "original" ? sourceFormat(clip.mime) : o.format;
  return clipFileName(clip.solve, ext, o.trim);
}

/** A running export: `promise` gives the file; `cancel` stops it. */
export type ExportJob = { promise: Promise<Blob>; cancel: () => void };

/**
 * Convert a clip read from `url`. `tailMs` is the timer's video tail setting,
 * used to place the clock stop for clips saved without one.
 */
export function exportClip(url: string, clip: ExportClip, o: ExportOptions, onProgress: (p: number) => void, tailMs = 3000): ExportJob {
  let conversion: Conversion | null = null;
  let cancelled = false;
  const promise = (async () => {
    const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error("This clip has no video.");
      // MediaRecorder files often don't say how long they are; the row does.
      const durationMs = (await input.computeDuration().catch(() => 0)) * 1000 || clip.durationMs;
      const win = o.trim ? trimWindow(clip.solve, clip.stopMs, durationMs, tailMs) : { start: 0, end: durationMs };
      const target = new BufferTarget();
      const format = o.format === "original" ? sourceFormat(clip.mime) : o.format;
      const output = new Output({ format: format === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(), target });
      const overlay = hasOverlay(o.overlay) ? makeOverlay(clip, o.overlay, durationMs, tailMs, win.start, await track.getDisplayWidth(), await track.getDisplayHeight()) : null;
      conversion = await Conversion.init({
        input,
        output,
        trim: o.trim ? { start: win.start / 1000, end: win.end / 1000 } : undefined,
        video: {
          codec: format === "mp4" ? "avc" : (await canEncodeVideo("vp9")) ? "vp9" : "vp8",
          quality: QUALITY_HIGH,
          ...(overlay ? { process: overlay, forceTranscode: true } : {}),
        },
        audio: { discard: true },
        showWarnings: false,
      });
      if (!conversion.isValid) throw new Error("This browser can't convert this clip.");
      if (cancelled) throw new ConversionCanceledError();
      conversion.onProgress = (p) => onProgress(p);
      await conversion.execute();
      if (!target.buffer) throw new Error("The conversion gave no file.");
      return new Blob([target.buffer], { type: format === "mp4" ? "video/mp4" : "video/webm" });
    } finally {
      input.dispose();
    }
  })();
  return {
    promise,
    cancel: () => {
      cancelled = true;
      conversion?.cancel();
    },
  };
}

export const isCancel = (e: unknown) => e instanceof ConversionCanceledError;

/** Save a blob under a name. */
export function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

// ---------------------------------------------------------------------------
// Drawing on the frames

/** Theme colours, read from the page's tokens so the clock looks like the timer's. */
function tokens() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    background: v("--background"),
    foreground: v("--foreground"),
    muted: v("--muted-foreground"),
    learning: v("--learning"),
    missed: v("--missed"),
    chart: [v("--chart-1"), v("--chart-2"), v("--chart-3"), v("--chart-4")],
    font: v("--font-bricolage") || "sans-serif",
  };
}

const KIND_CHART: Partial<Record<SegmentKind, number>> = { cross: 0, f2l: 1, oll: 2, pll: 3, solve: 0 };

function roundRect(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** A `process` function for the conversion: each frame with the chosen overlay drawn on. */
function makeOverlay(clip: ExportClip, o: OverlayOptions, durationMs: number, tailMs: number, offsetMs: number, width: number, height: number) {
  const t = tokens();
  const tl = buildTimeline(clip.solve, clip.stopMs, durationMs, tailMs);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  const u = height / 720;
  const pad = 24 * u;
  const toneColour = (face: ClockFace) =>
    face.tone === "idle" ? t.muted : face.tone === "inspect-late" ? t.learning : face.tone === "inspect-over" ? t.missed : t.foreground;
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(clip.solve.at);
  const caption = [formatSolve(clip.solve), date, ...(clip.caseNames ?? [])].join("  ·  ");

  return (sample: VideoSample) => {
    sample.draw(ctx, 0, 0, width, height);
    const at = sample.timestamp * 1000 + offsetMs;
    ctx.textBaseline = "alphabetic";

    if (o.clock) {
      const face = clockAt(tl, clip.solve, at);
      ctx.font = `800 ${88 * u}px ${t.font}`;
      ctx.fontStretch = "condensed";
      const clockW = ctx.measureText(face.text).width;
      ctx.font = `600 ${20 * u}px ${t.font}`;
      ctx.fontStretch = "normal";
      const phaseW = ctx.measureText(face.phase).width + 22 * u;
      const w = Math.max(clockW, phaseW) + 32 * u;
      const h = 132 * u;
      const x = pad;
      const y = height - pad - h;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = t.background;
      roundRect(ctx, x, y, w, h, 14 * u);
      ctx.globalAlpha = 1;
      ctx.fillStyle = toneColour(face);
      ctx.font = `800 ${88 * u}px ${t.font}`;
      ctx.fontStretch = "condensed";
      ctx.fillText(face.text, x + 16 * u, y + 84 * u);
      ctx.fontStretch = "normal";
      const chart = KIND_CHART[face.kind];
      ctx.fillStyle = chart === undefined ? t.muted : t.chart[chart];
      roundRect(ctx, x + 16 * u, y + 102 * u, 12 * u, 12 * u, 3 * u);
      ctx.fillStyle = t.muted;
      ctx.font = `600 ${20 * u}px ${t.font}`;
      ctx.fillText(face.phase, x + 36 * u, y + 113 * u);
    }

    if (o.scramble || o.caption) {
      ctx.font = `600 ${20 * u}px ${t.font}`;
      const lines = [...(o.caption ? [caption] : []), ...(o.scramble ? wrap(ctx, clip.solve.scramble, width - 2 * pad - 32 * u) : [])];
      const lineH = 28 * u;
      const w = Math.min(width - 2 * pad, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 32 * u);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = t.background;
      roundRect(ctx, pad, pad, w, lines.length * lineH + 20 * u, 12 * u);
      ctx.globalAlpha = 1;
      lines.forEach((line, i) => {
        ctx.fillStyle = o.caption && i === 0 ? t.foreground : t.muted;
        ctx.fillText(line, pad + 16 * u, pad + 10 * u + (i + 1) * lineH - 8 * u);
      });
    }
    return canvas;
  };
}

function wrap(ctx: OffscreenCanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// Still pictures

/** Whether a clip is black all the way through (the camera was covered). False when it can't be read, so a clip is never lost to this check. */
export async function isBlackClip(blob: Blob, durationMs: number): Promise<boolean> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return false;
    const sink = new CanvasSink(track, { width: 64, height: 36, fit: "fill" });
    let seen = 0;
    for await (const frame of sink.canvasesAtTimestamps(sampleTimes(durationMs))) {
      if (!frame) continue;
      const ctx = frame.canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (!ctx || !isBlackFrame(ctx.getImageData(0, 0, 64, 36).data)) return false;
      seen++;
    }
    return seen > 0;
  } catch {
    return false;
  } finally {
    input.dispose();
  }
}

/** A JPEG of the clip at `atMs` (the clock stop, where the cube is solved), 480 px wide. */
export async function posterFrom(from: string | Blob, atMs: number): Promise<Blob | null> {
  const input = new Input({ source: typeof from === "string" ? new UrlSource(from) : new BlobSource(from), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const sink = new CanvasSink(track, { width: 480, fit: "contain" });
    const frame = (await sink.getCanvas(atMs / 1000)) ?? (await sink.getCanvas(0));
    if (!frame) return null;
    const c = frame.canvas;
    if (c instanceof OffscreenCanvas) return c.convertToBlob({ type: "image/jpeg", quality: 0.75 });
    return new Promise((resolve) => (c as HTMLCanvasElement).toBlob(resolve, "image/jpeg", 0.75));
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}
