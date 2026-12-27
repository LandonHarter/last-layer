"use client";

import { useSyncExternalStore } from "react";
import { dayKey, dayStart, shiftDay } from "./daily";

const today = () => dayKey(Date.now());

function subscribe(changed: () => void) {
  let timer: number;
  const arm = () => {
    timer = window.setTimeout(() => {
      changed();
      arm();
    }, dayStart(shiftDay(today(), 1)) - Date.now() + 50);
  };
  arm();
  // Timers stall while a computer sleeps, so look again when the page comes back.
  document.addEventListener("visibilitychange", changed);
  window.addEventListener("focus", changed);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", changed);
    window.removeEventListener("focus", changed);
  };
}

/** The local calendar day (`dayKey`), changing at midnight on a page left open. */
export const useToday = () => useSyncExternalStore(subscribe, today, today);
