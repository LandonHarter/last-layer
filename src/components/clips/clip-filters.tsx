"use client";

import { ArrowDownIcon, ArrowUpIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { eventName, type TimerEvent } from "@/lib/events";
import type { Session } from "@/lib/solves";
import { cn } from "@/lib/utils";
import {
  CROSS_COLORS,
  DEFAULT_FILTERS,
  METRIC_BY_KEY,
  activeFilters,
  rangeText,
  rangeValue,
  type ClipFilters,
  type Metric,
  type MetricKey,
  type Penalty,
  type YesNo,
} from "@/lib/video/library";

type Option = { value: string; label: string };

const ANY = "__any";

function Pick({ label, value, options, onChange, className }: { label: string; value: string | undefined; options: Option[]; onChange: (v: string | undefined) => void; className?: string }) {
  const items = [{ value: ANY, label }, ...options];
  return (
    <Select items={items} value={value ?? ANY} onValueChange={(v) => onChange(!v || v === ANY ? undefined : (v as string))}>
      <SelectTrigger size="sm" aria-label={label} className={cn("max-w-52", value && "border-foreground/40", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const PENALTY_LABEL: Record<Penalty, string> = { none: "OK", "+2": "+2", dnf: "DNF" };

/**
 * The clip library's filters: search, event, session, cases and penalty in
 * the bar; everything else (any number as a range, yes/no properties) under
 * More filters; and the sort, by any number, either way.
 */
export function ClipFilterBar({
  filters: f,
  onChange,
  events,
  sessions,
  ollCases,
  pllCases,
  metrics,
  caseName,
}: {
  filters: ClipFilters;
  onChange: (f: ClipFilters) => void;
  events: TimerEvent[];
  sessions: Session[];
  ollCases: string[];
  pllCases: string[];
  metrics: Metric[];
  caseName: (id: string) => string;
}) {
  const set = (change: Partial<ClipFilters>) => onChange({ ...f, ...change });
  const caseOptions = (ids: string[]): Option[] => [{ value: "none", label: "No case" }, ...ids.map((id) => ({ value: id, label: caseName(id) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))];
  const sort = METRIC_BY_KEY.get(f.sort)!;
  const sortOptions = metrics.some((m) => m.key === f.sort) ? metrics : [sort, ...metrics];
  const more = moreCount(f);
  const total = activeFilters(f);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-56">
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={f.text ?? ""} onChange={(e) => set({ text: e.target.value || undefined })} placeholder="Scramble, case, session" aria-label="Search" className="h-8 pl-8" />
      </div>
      {events.length > 1 && <Pick label="All events" value={f.event} options={events.map((e) => ({ value: e, label: eventName(e) }))} onChange={(v) => set({ event: v as TimerEvent | undefined })} />}
      {sessions.length > 1 && <Pick label="All sessions" value={f.session} options={sessions.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => set({ session: v })} />}
      {(ollCases.length > 0 || f.oll) && <Pick label="Any OLL" value={f.oll} options={caseOptions(ollCases)} onChange={(v) => set({ oll: v })} />}
      {(pllCases.length > 0 || f.pll) && <Pick label="Any PLL" value={f.pll} options={caseOptions(pllCases)} onChange={(v) => set({ pll: v })} />}
      <ToggleGroup
        multiple
        value={f.penalties ?? []}
        onValueChange={(v) => set({ penalties: v.length ? (v as Penalty[]) : undefined })}
        variant="outline"
        size="sm"
        spacing={0}
        aria-label="Penalty"
      >
        {(Object.keys(PENALTY_LABEL) as Penalty[]).map((p) => (
          <ToggleGroupItem key={p} value={p} className="px-2.5 aria-pressed:bg-foreground aria-pressed:text-background">
            {PENALTY_LABEL[p]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <Popover>
        <PopoverTrigger render={<Button variant="outline" size="sm" />}>
          <SlidersHorizontalIcon data-icon="inline-start" />
          More filters{more ? ` (${more})` : ""}
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-[min(36rem,80svh)] w-[min(26rem,94vw)] gap-4 overflow-y-auto p-4">
          <MoreFilters f={f} set={set} metrics={metrics} />
        </PopoverContent>
      </Popover>

      <div className="flex items-center gap-1 sm:ml-auto">
        <span className="text-sm text-muted-foreground">Sort</span>
        <Pick label="Date" value={f.sort === "date" ? undefined : f.sort} options={sortOptions.filter((m) => m.key !== "date").map((m) => ({ value: m.key, label: m.label }))} onChange={(v) => set({ sort: (v as MetricKey) ?? "date" })} />
        <Button variant="ghost" size="sm" onClick={() => set({ dir: f.dir === "asc" ? "desc" : "asc" })} aria-label={`Sorted ${f.dir === "asc" ? sort.ascLabel : sort.descLabel}. Reverse.`}>
          {f.dir === "asc" ? <ArrowUpIcon data-icon="inline-start" /> : <ArrowDownIcon data-icon="inline-start" />}
          {f.dir === "asc" ? sort.ascLabel : sort.descLabel}
        </Button>
      </div>

      {total > 0 && (
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onChange({ ...DEFAULT_FILTERS, sort: f.sort, dir: f.dir })}>
          <XIcon data-icon="inline-start" />
          Clear filters
        </Button>
      )}
    </div>
  );
}

/** Filters under More filters that are on. */
function moreCount(f: ClipFilters) {
  const ranges = Object.values(f.ranges).filter((r) => r && (r.min !== undefined || r.max !== undefined)).length;
  return ranges + [f.cross, f.smart, f.daily, f.inspected, f.format].filter(Boolean).length;
}

const YES_NO: Option[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

function MoreFilters({ f, set, metrics }: { f: ClipFilters; set: (c: Partial<ClipFilters>) => void; metrics: Metric[] }) {
  return (
    <>
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
        <span>Smart cube solve</span>
        <Pick label="Any" value={f.smart} options={YES_NO} onChange={(v) => set({ smart: v as YesNo | undefined })} />
        <span>Cross colour</span>
        <Pick label="Any" value={f.cross} options={Object.entries(CROSS_COLORS).map(([value, label]) => ({ value, label }))} onChange={(v) => set({ cross: v as ClipFilters["cross"] })} />
        <span>Had inspection</span>
        <Pick label="Any" value={f.inspected} options={YES_NO} onChange={(v) => set({ inspected: v as YesNo | undefined })} />
        <span>Part of a daily</span>
        <Pick label="Any" value={f.daily} options={YES_NO} onChange={(v) => set({ daily: v as YesNo | undefined })} />
        <span>File format</span>
        <Pick
          label="Any"
          value={f.format}
          options={[
            { value: "webm", label: "WebM" },
            { value: "mp4", label: "MP4" },
          ]}
          onChange={(v) => set({ format: v as ClipFilters["format"] })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">Ranges</span>
        <p className="text-xs text-muted-foreground">Leave a side empty for no limit. Clips without a number (no smart cube, say) are left out once you set one.</p>
        <div className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-x-2 gap-y-1.5 text-sm">
          <span />
          <span className="text-xs text-muted-foreground">From</span>
          <span className="text-xs text-muted-foreground">To</span>
          {metrics.map((m) => (
            <RangeRow key={m.key} m={m} f={f} set={set} />
          ))}
        </div>
      </div>
    </>
  );
}

const UNIT: Record<Metric["unit"], string> = { s: "s", MB: "MB", turns: "", tps: "", date: "" };

function RangeRow({ m, f, set }: { m: Metric; f: ClipFilters; set: (c: Partial<ClipFilters>) => void }) {
  const r = f.ranges[m.key] ?? {};
  const update = (end: "min" | "max", text: string) => {
    const next = { ...r, [end]: rangeValue(m, text, end) };
    const ranges = { ...f.ranges, [m.key]: next };
    if (next.min === undefined && next.max === undefined) delete ranges[m.key];
    set({ ranges });
  };
  const type = m.unit === "date" ? "date" : "number";
  return (
    <>
      <span className="truncate">
        {m.label}
        {UNIT[m.unit] && <span className="text-muted-foreground"> ({UNIT[m.unit]})</span>}
      </span>
      {(["min", "max"] as const).map((end) => (
        <Input
          key={`${end}-${r[end] ?? ""}`}
          type={type}
          step="any"
          min={0}
          defaultValue={rangeText(m, r[end])}
          onBlur={(e) => update(end, e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && update(end, e.currentTarget.value)}
          aria-label={`${m.label} ${end === "min" ? "from" : "to"}`}
          className="h-7 px-2 text-sm tabular-nums"
        />
      ))}
    </>
  );
}
