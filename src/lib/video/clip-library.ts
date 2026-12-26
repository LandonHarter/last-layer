"use client";

import { useCallback, useEffect, useState } from "react";
import { signedIn } from "../storage";
import type { ClipRow } from "./library";
import { deleteSavedClip, savedClip } from "./recorder";

/**
 * The clip library's data: every saved clip from the account, plus still
 * pictures made in the browser for clips saved before there were any.
 */

type State = { rows: ClipRow[] | null; error: string | null; loading: boolean };

export function useClipRows() {
  const [state, setState] = useState<State>({ rows: null, error: null, loading: true });
  const load = useCallback(async () => {
    if (!signedIn()) return setState({ rows: [], error: null, loading: false });
    setState((s) => ({ ...s, loading: true }));
    try {
      const r = await fetch("/api/clips");
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "Couldn't load your clips.");
      const body = (await r.json()) as { clips: ClipRow[] };
      setState({ rows: body.clips, error: null, loading: false });
    } catch (e) {
      setState((s) => ({ ...s, error: (e as Error).message, loading: false }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** Delete clips (one at a time; each also leaves the Timer's saved set). */
  const remove = useCallback(async (ids: string[]) => {
    const gone: string[] = [];
    try {
      for (const id of ids) {
        await deleteSavedClip(id);
        gone.push(id);
      }
    } finally {
      const set = new Set(gone);
      setState((s) => ({ ...s, rows: s.rows?.filter((r) => !set.has(r.solveId)) ?? null }));
    }
  }, []);

  const setPoster = useCallback((id: string, url: string) => {
    setState((s) => ({ ...s, rows: s.rows?.map((r) => (r.solveId === id ? { ...r, posterUrl: url } : r)) ?? null }));
  }, []);

  return { ...state, reload: load, remove, setPoster };
}

/** Where to take a clip's still: the clock stop, where the cube is solved. */
export const posterAt = (row: Pick<ClipRow, "stopMs" | "durationMs">) => row.stopMs ?? Math.max(0, row.durationMs - 3000);

/** Upload a clip's still picture. Best effort. */
export async function uploadPoster(solveId: string, jpeg: Blob): Promise<boolean> {
  try {
    const r = await fetch(`/api/clips/${encodeURIComponent(solveId)}/poster`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bytes: jpeg.size }),
    });
    if (!r.ok) return false;
    const { url } = (await r.json()) as { url: string };
    const put = await fetch(url, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: jpeg });
    return put.ok;
  } catch {
    return false;
  }
}

// Making stills reads part of each video, so only two at a time.
const queue: (() => Promise<void>)[] = [];
let running = 0;
function pump() {
  while (running < 2 && queue.length) {
    const job = queue.shift()!;
    running++;
    job()
      .catch(() => {})
      .finally(() => {
        running--;
        pump();
      });
  }
}
const started = new Set<string>();

/** Make, upload and show a still for a clip that has none. Each clip is tried once per page load. */
export function backfillPoster(row: ClipRow, onDone: (objectUrl: string) => void) {
  if (started.has(row.solveId)) return;
  started.add(row.solveId);
  queue.push(async () => {
    const { posterFrom } = await import("./export");
    const { url } = await savedClip(row.solveId);
    const jpeg = await posterFrom(url, posterAt(row));
    if (!jpeg) return;
    onDone(URL.createObjectURL(jpeg));
    await uploadPoster(row.solveId, jpeg);
  });
  pump();
}

/** A URL that downloads the original file under `name`. */
export async function downloadUrl(solveId: string, name: string): Promise<string> {
  const r = await fetch(`/api/clips/${encodeURIComponent(solveId)}?download=${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "Couldn't load the clip.");
  return ((await r.json()) as { url: string }).url;
}
