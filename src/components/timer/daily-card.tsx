"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DAILY_MIN, dailyBadges, dailyStreak, dayStart, type DailyDay } from "@/lib/daily";
import type { ResultUnit } from "@/lib/events";
import { formatValue } from "@/lib/solves";
import { cn } from "@/lib/utils";

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Heads the sidebar in the Daily session: which day is shown, how it compares, and the streak. */
export function DailyCard({
  days,
  today,
  shown,
  onShow,
  unit,
}: {
  /** Days with solves, oldest first (`dailyDays`). */
  days: DailyDay[];
  today: string;
  /** The day the sidebar shows. */
  shown: string;
  onShow: (day: string) => void;
  unit: ResultUnit;
}) {
  const streak = dailyStreak(days);
  const back = days.findLast((d) => d.day < shown)?.day;
  const forward = shown === today ? undefined : (days.find((d) => d.day > shown)?.day ?? today);
  const day = days.find((d) => d.day === shown);
  const count = day?.solves.length ?? 0;
  const badges = dailyBadges(days.filter((d) => d.day <= shown));
  const change = badges?.latest.day === shown ? badges.change : null;

  return (
    <section aria-labelledby="daily-heading" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="daily-heading" className="text-base font-extrabold tracking-tight">
          Daily
        </h2>
        <p className="text-sm tabular-nums text-muted-foreground">{streak > 0 ? `${streak}-day streak` : "No streak yet"}</p>
      </div>
      <div className="-mx-2 flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon-sm" aria-label="Earlier day" disabled={!back} onClick={() => back && onShow(back)}>
          <ChevronLeftIcon />
        </Button>
        <p aria-live="polite" className="text-sm font-semibold">
          {shown === today ? "Today" : dayFormat.format(dayStart(shown))}
        </p>
        <Button variant="ghost" size="icon-sm" aria-label="Later day" disabled={!forward} onClick={() => forward && onShow(forward)}>
          <ChevronRightIcon />
        </Button>
      </div>
      {unit !== "multi" && day && day.average !== null ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Average of {count} solves</p>
          <p className="font-clock text-3xl leading-none">{formatValue(day.average, unit)}</p>
          {badges?.isBest && change !== null ? (
            <p className="text-sm font-semibold text-learned">Best day yet</p>
          ) : (
            change !== null && (
              <p className="text-sm text-muted-foreground">
                <span className={cn("font-semibold", change < 0 ? "text-learned" : "text-missed")}>
                  {change < 0 ? "−" : "+"}
                  {formatValue(Math.abs(change), unit)}
                </span>{" "}
                vs your last day
              </p>
            )
          )}
        </div>
      ) : (
        shown === today &&
        count < DAILY_MIN && (
          <p className="text-sm text-muted-foreground">
            {count ? `${DAILY_MIN - count} more to count today toward your streak.` : `A fresh start every day. ${DAILY_MIN} solves keep your streak going.`}
          </p>
        )
      )}
    </section>
  );
}
