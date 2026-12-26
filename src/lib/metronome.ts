"use client";

import { useSyncExternalStore } from "react";
import { beatMs } from "./slow";

/**
 * The metronome for slow practice: clicks scheduled ahead on the Web Audio
 * clock (a timer alone drifts and stutters), one instance for the page.
 * `resync` puts beat one at a given moment, so the clock start (or a smart
 * cube's first turn) lands on a beat. Each beat also tells listeners, for
 * the visual pulse.
 */

const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;

type Beat = { index: number; accent: boolean };

class Metronome {
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private bpm = 60;
  private accent = 4;
  private sound = true;
  /** Audio-clock time of beat 0. */
  private origin = 0;
  /** The next beat to schedule. */
  private next = 0;
  private beat: Beat | null = null;
  private readonly listeners = new Set<() => void>();

  get running() {
    return this.timer !== null;
  }

  private context(): AudioContext | null {
    if (typeof window === "undefined" || !("AudioContext" in window)) return null;
    this.ctx ??= new AudioContext();
    // Browsers start it suspended until a key press or tap; every call comes from one or soon after.
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Make sure audio can play: call from a key press or tap. */
  unlock() {
    this.context();
  }

  configure({ bpm, accent, sound }: { bpm: number; accent: number; sound: boolean }) {
    const ctx = this.ctx;
    if (this.running && ctx && bpm !== this.bpm) {
      // Keep the next beat where it was due and carry on from it at the new tempo.
      const due = this.origin + (this.next * beatMs(this.bpm)) / 1000;
      this.origin = due;
      this.next = 0;
    }
    this.bpm = bpm;
    this.accent = accent;
    this.sound = sound;
  }

  start() {
    const ctx = this.context();
    if (!ctx || this.running) return;
    this.origin = ctx.currentTime + 0.05;
    this.next = 0;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  /** Put beat one at `atMs` (a `performance.now()` time, usually just now). */
  resync(atMs = performance.now()) {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    this.origin = ctx.currentTime + (atMs - performance.now()) / 1000;
    this.next = 0;
    this.schedule();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.setBeat(null);
  }

  /** A short low tone, unlike the click: the pause alert. */
  alert() {
    const ctx = this.context();
    if (!ctx) return;
    this.tone(ctx, ctx.currentTime + 0.01, 330, 0.25, "sine", 0.5);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    const interval = beatMs(this.bpm) / 1000;
    while (true) {
      const at = this.origin + this.next * interval;
      if (at > ctx.currentTime + LOOKAHEAD_S) break;
      const index = this.next++;
      // A beat already a little late (just after a resync) still plays, at once; older ones are skipped.
      if (at < ctx.currentTime - 0.03) continue;
      const accent = this.accent > 1 && index % this.accent === 0;
      if (this.sound) this.tone(ctx, Math.max(at, ctx.currentTime), accent ? 1600 : 1000, 0.035, "square", accent ? 0.22 : 0.14);
      const delay = Math.max(0, (at - ctx.currentTime) * 1000);
      setTimeout(() => this.running && this.setBeat({ index, accent }), delay);
    }
  }

  private tone(ctx: AudioContext, at: number, freq: number, length: number, type: OscillatorType, volume: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  private setBeat(beat: Beat | null) {
    this.beat = beat;
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  current = () => this.beat;
}

export const metronome = new Metronome();

/** The beat that last sounded (null when stopped), for drawing the pulse. */
export const useBeat = () => useSyncExternalStore(metronome.subscribe, metronome.current, () => null);
