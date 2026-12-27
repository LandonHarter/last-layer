"use client";

import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EVENT_GROUPS, EVENT_IDS, eventName, type TimerEvent } from "@/lib/events";
import { cn } from "@/lib/utils";

const ITEMS = EVENT_IDS.map((e) => ({ value: e, label: eventName(e) }));

/** Pick an event, grouped the way the WCA's list reads. */
export function EventSelect({
  value,
  onChange,
  id,
  size,
  align,
  className,
  events,
}: {
  value: TimerEvent;
  onChange: (e: TimerEvent) => void;
  id?: string;
  size?: "sm" | "default";
  align?: "start" | "center" | "end";
  className?: string;
  /** Offer only these; every event by default. */
  events?: TimerEvent[];
}) {
  return (
    <Select items={ITEMS} value={value} onValueChange={(v) => v && onChange(v as TimerEvent)}>
      <SelectTrigger id={id} size={size} className={cn("w-36 shrink-0", className)} aria-label="Event">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align={align} className="w-auto min-w-(--anchor-width)">
        {EVENT_GROUPS.map((g) => ({ ...g, events: g.events.filter((e) => !events || events.includes(e)) })).filter((g) => g.events.length > 0).map((g) => (
          <SelectGroup key={g.label}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.events.map((e) => (
              <SelectItem key={e} value={e}>
                {eventName(e)}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
