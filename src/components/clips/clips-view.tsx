"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DownloadIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ClipCard } from "@/components/clips/clip-card";
import { ClipFilterBar } from "@/components/clips/clip-filters";
import { ExportDialog, type ExportItem } from "@/components/clips/export-dialog";
import { PageIntro } from "@/components/page-intro";
import { ClipDialog } from "@/components/timer/clip-dialog";
import { Button } from "@/components/ui/button";
import { ALGS_BY_ID } from "@/data/algs";
import { signInWithGoogle } from "@/lib/auth-client";
import { EVENT_IDS } from "@/lib/events";
import { formatMs, useTimerData, type Solve } from "@/lib/solves";
import { signedIn } from "@/lib/storage";
import { useClipRows } from "@/lib/video/clip-library";
import {
  DEFAULT_FILTERS,
  METRIC_BY_KEY,
  casesIn,
  filterClips,
  filtersFromParams,
  joinClips,
  metricsIn,
  paramsFromFilters,
  sortClips,
  type ClipEntry,
  type ClipFilters,
} from "@/lib/video/library";

const PAGE = 48;
const caseName = (id: string) => ALGS_BY_ID.get(id)?.name ?? id;

/** The value a card shows for the sort, when it isn't the date. */
function sortStat(e: ClipEntry, f: ClipFilters): string | null {
  if (f.sort === "date" || f.sort === "time") return null;
  const m = METRIC_BY_KEY.get(f.sort)!;
  const v = m.value(e);
  if (v === undefined || !Number.isFinite(v)) return null;
  if (m.unit === "s") return `${m.label} ${formatMs(v)} s`;
  if (m.unit === "MB") return null;
  if (m.unit === "tps") return `${v.toFixed(2)} TPS`;
  if (m.unit === "turns") return `${v} turns`;
  return null;
}

/** The library with its filters kept in the URL. */
export function ClipsFromUrl() {
  const params = useSearchParams();
  return <ClipsView initial={filtersFromParams(new URLSearchParams(params.toString()))} syncUrl />;
}

export function ClipsView({ initial = DEFAULT_FILTERS, syncUrl = false }: { initial?: ClipFilters; syncUrl?: boolean }) {
  const { rows, error, loading, remove, setPoster, reload } = useClipRows();
  const timer = useTimerData();
  const [filters, setFilters] = useState(initial);
  const [shown, setShown] = useState(PAGE);
  const [watch, setWatch] = useState<Solve | null>(null);
  const [exporting, setExporting] = useState<ExportItem[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  useEffect(() => setIsSignedIn(signedIn()), []);

  useEffect(() => {
    if (!syncUrl) return;
    const search = paramsFromFilters(filters).toString();
    const url = `${window.location.pathname}${search ? `?${search}` : ""}`;
    // Replace, not push: Back leaves the page instead of stepping through filters.
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [filters, syncUrl]);

  const entries = useMemo(() => joinClips(rows ?? [], timer.solves, timer.sessions), [rows, timer.solves, timer.sessions]);
  const visible = useMemo(() => sortClips(filterClips(entries, filters, caseName), filters.sort, filters.dir), [entries, filters]);
  const events = useMemo(() => EVENT_IDS.filter((id) => entries.some((e) => e.event === id)), [entries]);
  const sessions = useMemo(() => timer.sessions.filter((s) => entries.some((e) => e.solve.session === s.id)), [timer.sessions, entries]);
  const ollCases = useMemo(() => casesIn(entries, "oll"), [entries]);
  const pllCases = useMemo(() => casesIn(entries, "pll"), [entries]);
  const metrics = useMemo(() => metricsIn(entries), [entries]);
  const totalBytes = useMemo(() => visible.reduce((sum, e) => sum + e.bytes, 0), [visible]);
  const missing = rows ? rows.length - entries.length : 0;

  const change = useCallback((f: ClipFilters) => {
    setFilters(f);
    setShown(PAGE);
  }, []);
  const posterSetters = useMemo(() => new Map<string, (url: string) => void>(), []);
  const posterFor = (id: string) => {
    let f = posterSetters.get(id);
    if (!f) posterSetters.set(id, (f = (url: string) => setPoster(id, url)));
    return f;
  };

  const exportItem = (e: ClipEntry): ExportItem => ({ solve: e.solve, caseNames: [e.oll, e.pll].filter((x): x is string => !!x).map(caseName) });
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const chosen = visible.filter((e) => selected.has(e.solveId));

  async function deleteIds(ids: string[]) {
    try {
      await remove(ids);
      toast(ids.length === 1 ? "Deleted the clip" : `Deleted ${ids.length} clips`);
    } catch (e) {
      toast((e as Error).message);
    }
    setSelected((s) => new Set([...s].filter((id) => !ids.includes(id))));
  }

  const header = (
    <div>
      <h1 className="text-[2rem] font-extrabold leading-[1.05] tracking-tight sm:text-5xl">Clips</h1>
      <PageIntro>
        Every solve video saved to your account. Filter by case, time, splits or anything else about the solve, watch with the
        timer&apos;s clock on top, and download the original or a converted MP4 or WebM, trimmed to the solve and with the clock
        drawn on if you like. Turn on filming in the Timer&apos;s settings.
      </PageIntro>
    </div>
  );

  if (isSignedIn === false) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 sm:px-6 md:py-12">
        {header}
        <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-6">
          <p className="text-sm text-muted-foreground">Clips are saved to your account. Sign in to see them.</p>
          <Button onClick={() => signInWithGoogle()}>Sign in with Google</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-12">
      {header}

      <div className="sticky top-[var(--header-h)] z-10 -mx-4 flex flex-col gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
        <ClipFilterBar filters={filters} onChange={change} events={events} sessions={sessions} ollCases={ollCases} pllCases={pllCases} metrics={metrics} caseName={caseName} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground tabular-nums">
            {rows === null ? "Loading…" : `${visible.length} of ${entries.length} clips · ${(totalBytes / 1024 / 1024).toFixed(0)} MB`}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {selecting && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(visible.map((e) => e.solveId)))}>
                  Select all {visible.length}
                </Button>
                <Button variant="outline" size="sm" disabled={!chosen.length} onClick={() => setExporting(chosen.map(exportItem))}>
                  <DownloadIcon data-icon="inline-start" />
                  Download {chosen.length || ""}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!chosen.length}
                  className={confirmBulk ? "text-missed" : "hover:text-missed"}
                  onClick={() => {
                    if (!confirmBulk) return setConfirmBulk(true);
                    setConfirmBulk(false);
                    deleteIds(chosen.map((e) => e.solveId));
                  }}
                  onBlur={() => setConfirmBulk(false)}
                >
                  <Trash2Icon data-icon="inline-start" />
                  {confirmBulk ? `Delete ${chosen.length} for good?` : `Delete ${chosen.length || ""}`}
                </Button>
              </>
            )}
            {entries.length > 0 && (
              <Button
                variant={selecting ? "secondary" : "ghost"}
                size="sm"
                onClick={() => {
                  setSelecting((s) => !s);
                  setSelected(new Set());
                  setConfirmBulk(false);
                }}
              >
                {selecting ? "Done" : "Select"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-3 text-sm">
          <span className="text-missed">{error}</span>
          <Button variant="outline" size="sm" onClick={reload}>
            Try again
          </Button>
        </div>
      )}

      {rows !== null && !loading && entries.length === 0 && !error && (
        <p className="text-sm text-muted-foreground">
          No saved clips yet. Turn on Film solves in the{" "}
          <Link href="/timer" className="font-semibold text-foreground underline underline-offset-4">
            Timer
          </Link>
          &apos;s settings, then save a clip after a solve or let it save automatically.
        </p>
      )}
      {entries.length > 0 && visible.length === 0 && <p className="text-sm text-muted-foreground">No clips match these filters.</p>}

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
        {visible.slice(0, shown).map((e) => {
          const stat = sortStat(e, filters);
          return (
            <ClipCard
              key={e.solveId}
              entry={e}
              stat={stat}
              caseName={caseName}
              selecting={selecting}
              selected={selected.has(e.solveId)}
              onToggle={() => toggle(e.solveId)}
              onOpen={() => setWatch(e.solve)}
              onDownload={() => setExporting([exportItem(e)])}
              onDelete={() => deleteIds([e.solveId])}
              onPoster={posterFor(e.solveId)}
            />
          );
        })}
      </ul>
      {visible.length > shown && (
        <Button variant="outline" className="self-center" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({visible.length - shown} left)
        </Button>
      )}
      {missing > 0 && <p className="text-xs text-muted-foreground">{missing} saved clips belong to solves that aren&apos;t in your data any more, so they aren&apos;t shown.</p>}

      {watch && <ClipDialog solve={watch} open onOpenChange={(open) => !open && setWatch(null)} onDeleted={reload} />}
      {exporting && <ExportDialog items={exporting} open onOpenChange={(open) => !open && setExporting(null)} />}
    </div>
  );
}
