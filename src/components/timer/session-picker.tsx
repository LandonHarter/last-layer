"use client";

import { useState } from "react";
import { SlidersHorizontalIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { EventSelect } from "@/components/event-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EVENTS, eventName, type TimerEvent } from "@/lib/events";
import {
  addSession,
  deleteSession,
  openDaily,
  renameSession,
  restoreSession,
  sessionEvent,
  setCurrentSession,
  setSessionEvent,
  setSessionSlow,
  useTimerData,
  type Session,
} from "@/lib/solves";
import { DEFAULT_SLOW } from "@/lib/slow";
import { cn } from "@/lib/utils";

/** Daily is one entry in the lists, whichever event it's on. */
const DAILY = "daily";

const KIND_ITEM = "px-2.5 aria-pressed:bg-foreground aria-pressed:text-background";

/** Normal or slow practice, for a session. */
function KindToggle({ slow, onChange, id }: { slow: boolean; onChange: (slow: boolean) => void; id?: string }) {
  return (
    <ToggleGroup
      id={id}
      value={[slow ? "slow" : "normal"]}
      onValueChange={(v) => v[0] && onChange(v[0] === "slow")}
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="Kind of session"
    >
      <ToggleGroupItem value="normal" className={KIND_ITEM}>
        Normal
      </ToggleGroupItem>
      <ToggleGroupItem value="slow" className={KIND_ITEM}>
        Slow practice
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/** The small tag a slow practice session carries in lists. */
export function SlowTag({ className }: { className?: string }) {
  return <span className={cn("rounded-sm bg-learning px-1 text-xs font-medium text-learning-foreground", className)}>Slow</span>;
}

/** Pick the session new solves go into, and manage sessions: rename, change event, add, delete. */
export function SessionPicker() {
  const data = useTimerData();
  const [open, setOpen] = useState(false);
  const current = data.sessions.find((s) => s.id === data.current);
  const normal = data.sessions.filter((s) => !s.daily);
  const items = [{ value: DAILY, label: "Daily" }, ...normal.map((s) => ({ value: s.id, label: s.name }))];

  return (
    <div className="flex items-center gap-1">
      <Select items={items} value={current?.daily ? DAILY : data.current} onValueChange={(v) => v && (v === DAILY ? openDaily() : setCurrentSession(v as string))}>
        <SelectTrigger size="sm" className="min-w-28" aria-label="Session">
          <SelectValue />
          {current?.slow && <SlowTag />}
          {!current?.daily && <span className="text-muted-foreground">{eventName(sessionEvent(current))}</span>}
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start" className="w-auto min-w-(--anchor-width)">
          <SelectItem value={DAILY}>
            Daily
            <span className="ml-auto pl-4 text-muted-foreground">New every day</span>
          </SelectItem>
          {normal.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
              {s.slow && <SlowTag />}
              <span className="ml-auto pl-4 text-muted-foreground">{eventName(sessionEvent(s))}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {current?.daily && <EventSelect size="sm" className="w-auto" value={sessionEvent(current)} onChange={openDaily} />}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Manage sessions" className="text-muted-foreground" />}>
          <SlidersHorizontalIcon />
        </PopoverTrigger>
        <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] gap-5 p-4">
          {current?.daily && <AboutDaily />}
          {current && !current.daily && <CurrentSession key={current.id} session={current} />}
          <NewSession onDone={() => setOpen(false)} />
          <SessionList />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function AboutDaily() {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">Daily</p>
      <p className="text-xs text-muted-foreground">Starts empty at midnight, for solves that don&apos;t belong anywhere else. Past days are kept, and each event has its own.</p>
    </div>
  );
}

function CurrentSession({ session }: { session: Session }) {
  const [name, setName] = useState(session.name);
  const save = () => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== session.name) renameSession(session.id, trimmed);
    else setName(session.name);
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="session-rename" className="text-sm font-medium">
        This session
      </label>
      <div className="flex gap-2">
        <Input id="session-rename" value={name} onChange={(e) => setName(e.target.value)} onBlur={save} aria-label="Session name" />
        <EventSelect value={sessionEvent(session)} onChange={(e) => setSessionEvent(session.id, e)} />
      </div>
      {EVENTS[sessionEvent(session)].note && <p className="text-xs text-muted-foreground">{EVENTS[sessionEvent(session)].note}</p>}
      <KindToggle slow={!!session.slow} onChange={(slow) => setSessionSlow(session.id, slow ? (session.slow ?? DEFAULT_SLOW) : undefined)} />
      {session.slow && <p className="text-xs text-muted-foreground">A metronome and pause tracking show beside the clock. Its solves stay in this session.</p>}
    </form>
  );
}

function NewSession({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [event, setEvent] = useState<TimerEvent>("3x3");
  const [slow, setSlow] = useState(false);
  function create(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    addSession(trimmed, event, slow ? DEFAULT_SLOW : undefined);
    setName("");
    setSlow(false);
    onDone();
    toast(`Started ${trimmed}`);
  }
  return (
    <form onSubmit={create} className="flex flex-col gap-2 border-t border-border pt-4">
      <label htmlFor="session-name" className="text-sm font-medium">
        New session
      </label>
      <div className="flex gap-2">
        <Input id="session-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Main, practice…" />
        <EventSelect value={event} onChange={setEvent} />
      </div>
      <KindToggle slow={slow} onChange={setSlow} />
      <Button type="submit" size="sm" className="self-start" disabled={!name.trim()}>
        Start
      </Button>
    </form>
  );
}

function SessionList() {
  const data = useTimerData();
  // The session waiting for a second click to confirm.
  const [confirming, setConfirming] = useState<string | null>(null);

  function remove(session: Session) {
    if (confirming !== session.id) return setConfirming(session.id);
    setConfirming(null);
    const solves = data.solves.filter((s) => s.session === session.id);
    const wasCurrent = data.current === session.id;
    const standIn = deleteSession(session.id);
    toast(`Deleted ${session.name}`, { action: { label: "Undo", onClick: () => restoreSession(session, solves, wasCurrent, standIn) } });
  }

  return (
    <div className="flex flex-col gap-1 border-t border-border pt-4">
      <p className="mb-1 text-sm font-medium">All sessions</p>
      <ul className="-mx-2 flex max-h-56 flex-col overflow-y-auto">
        {data.sessions.filter((s) => !s.daily).map((s) => {
          const count = data.solves.filter((x) => x.session === s.id).length;
          const asking = confirming === s.id;
          return (
            <li key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted">
              <button
                type="button"
                className={cn("min-w-0 flex-1 truncate text-left text-sm", s.id === data.current && "font-semibold")}
                onClick={() => setCurrentSession(s.id)}
                aria-current={s.id === data.current || undefined}
              >
                {s.name}
              </button>
              {s.slow && <SlowTag className="shrink-0" />}
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {eventName(sessionEvent(s))} · {count} {count === 1 ? "solve" : "solves"}
              </span>
              <Button
                variant={asking ? "destructive" : "ghost"}
                size={asking ? "xs" : "icon-xs"}
                className={cn(!asking && "text-muted-foreground hover:text-missed")}
                aria-label={asking ? `Delete ${s.name} and its solves` : `Delete ${s.name}`}
                onClick={() => remove(s)}
                onBlur={() => asking && setConfirming(null)}
              >
                {asking ? "Delete?" : <Trash2Icon />}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
