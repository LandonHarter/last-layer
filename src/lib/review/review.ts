import { ALGS_BY_ID } from "@/data/algs";
import { applyAlg, solvedCube, topEdgesOriented, topOriented, type Face, type Sticker } from "../cube";
import { SLOT_INFO, type F2LSlot } from "../f2l-slot";
import { parseAlg, simplifyAlg } from "../notation";
import { entryFor, mainFor, type Progress } from "../progress";
import { decodeMoves, htm, type TimedMove } from "../smartcube/moves";
import { computeSplits, crossDown, crossHold, identifyOll, identifyPll, type Step } from "../smartcube/splits";
import { gripMap, opposite, reportsFor, toGrip } from "../smartcube/state";
import { formatMs, type DrillAttempt, type Solve } from "../solves";
import { median, type Baseline } from "./baseline";
import { optimalCross } from "./cross";
import { pairOptions, solvedSlots, type PairOption } from "./f2l-case";

/**
 * A rule-based review of one smart cube solve: replay it, compare each step
 * with what was possible (shortest cross, known F2L cases, your OLL and PLL
 * mains) and with your usual times, and turn what stands out into tips ranked
 * by the time they cost. Everything is in face turns, the way a smart cube
 * reports them; rotations and regrips can't be seen.
 */

export type FindingKind =
  | "cross-long"
  | "cross-color"
  | "easy-pair-missed"
  | "pair-long"
  | "pair-look"
  | "pause"
  | "ll-look"
  | "two-look"
  | "ll-long"
  | "ll-slow-exec"
  | "auf"
  | "wasted-turns";

export type FindingAction = { kind: "open" | "learn" | "drill" | "f2l-lab"; caseId?: string; label: string };

export type Finding = {
  kind: FindingKind;
  /** Index into `Review.steps`. */
  step: number;
  title: string;
  detail: string;
  /** Rough time it cost, ms. Ranks the findings. */
  lostMs: number;
  /** Number of turns done when it happened; the replay jumps there. */
  turn?: number;
  action?: FindingAction;
};

export type StepReview = {
  name: Step["name"];
  label: string;
  step: Step;
  /** Face turns, neighbouring turns of one face merged. */
  htm: number;
  tps: number;
  /** Your usual time and look for this step, when there's a baseline. */
  usualMs?: number;
  usualLookMs?: number;
  /** Your turns, held cross down. */
  turns: string;
  /** Pairs: which one (0 to 3) and the slot it went into. */
  pair?: number;
  slot?: F2LSlot;
  caseId?: string;
};

export type Review = {
  cross: Face;
  /** How the turns are written: the cross colour down. */
  hold: { top: Face; front: Face };
  steps: StepReview[];
  /** Most time lost first. */
  findings: Finding[];
  baselineCount: number;
};

export type ReviewContext = {
  baseline: Baseline | null;
  progress: Progress;
  drillLog: DrillAttempt[];
  /** Cross colours you solve on (cube frame: U is white). */
  crossFaces: Face[];
};

export const COLOUR_NAME: Record<Face, string> = { U: "white", D: "yellow", F: "green", B: "blue", R: "red", L: "orange" };

/** Fallback targets when there are too few solves to compare with. */
const DEFAULT_PAIR_LOOK = 450;
const DEFAULT_LL_LOOK = 600;
const MIN_LOST = 80;

const qtm = (moves: string[]) => moves.reduce((n, m) => n + (m.endsWith("2") ? 2 : 1), 0);
const qtmOf = (alg: string) => parseAlg(alg).reduce((n, m) => n + (m.turns === 2 ? 2 : 1), 0);
const faceTurns = (alg: string) => htm(reportsFor(alg));
const s1 = (ms: number) => `${formatMs(ms)} s`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const caseName = (id: string) => ALGS_BY_ID.get(id)?.name ?? id;
const slotName = (slot: F2LSlot) => SLOT_INFO[slot].label.toLowerCase();

export function reviewSolve(solve: Pick<Solve, "scramble" | "moves" | "ms">, ctx: ReviewContext): Review | null {
  const moves: TimedMove[] = decodeMoves(solve.moves);
  if (!moves.length) return null;
  let splits;
  try {
    splits = computeSplits(solve.scramble, moves);
  } catch {
    return null;
  }
  if (!splits) return null;
  const cross = splits.cross;
  const hold = crossHold(cross);
  const grip = gripMap(hold.top, hold.front);
  const states: Sticker[][] = [applyAlg(solvedCube(), solve.scramble)];
  for (const m of moves) states.push(applyAlg(states.at(-1)!, m.move));
  const down = (k: number) => crossDown(states[k], cross);
  const raw = (s: Step) => moves.slice(s.first, s.end + 1).map((m) => m.move);
  const held = (from: number, to: number) => moves.slice(from, to + 1).map((m) => toGrip(m.move, grip)).join(" ");
  const gaps = moves.slice(1).map((m, i) => m.t - moves[i].t);
  const medianGap = gaps.length ? median(gaps) : 150;
  const msPerTurn = (s: Step) => (s.moves ? s.execMs / s.moves : medianGap);

  // The rows: cross, each pair (or F2L), OLL, PLL.
  const steps: StepReview[] = [];
  const row = (step: Step, label: string, extra: Partial<StepReview> = {}): StepReview => {
    const n = htm(raw(step));
    return { name: step.name, label, step, htm: n, tps: step.execMs > 0 ? (step.moves / step.execMs) * 1000 : 0, turns: held(step.first, step.end), ...extra };
  };
  const b = ctx.baseline;
  const num = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : undefined);
  for (const step of splits.steps) {
    if (step.name === "cross") steps.push(row(step, "Cross", { usualMs: num(b?.cross) }));
    if (step.name === "f2l") {
      if (!splits.pairs.length) steps.push(row(step, "F2L"));
      splits.pairs.forEach((p, i) => {
        const before = solvedSlots(down(p.first));
        const after = solvedSlots(down(p.end + 1));
        const slot = after.find((s) => !before.includes(s));
        steps.push(row(p, `Pair ${i + 1}`, { pair: i, slot, usualMs: num(b?.pair[i]), usualLookMs: num(b?.pairLook[i]) }));
      });
    }
    if (step.name === "oll") steps.push(row(step, "OLL", { caseId: identifyOll(states[step.first], cross) ?? undefined, usualMs: num(b?.oll), usualLookMs: num(b?.ollLook) }));
    if (step.name === "pll") steps.push(row(step, "PLL", { caseId: identifyPll(states[step.first], cross) ?? undefined, usualMs: num(b?.pll), usualLookMs: num(b?.pllLook) }));
  }

  const findings: Finding[] = [];
  const add = (f: Finding) => {
    if (f.lostMs >= MIN_LOST) findings.push({ ...f, lostMs: Math.round(f.lostMs) });
  };
  const twoLookSteps = new Set<number>();
  const aufWaste = new Map<number, number>();

  steps.forEach((r, i) => {
    const s = r.step;
    if (s.skipped) return;
    const perTurn = msPerTurn(s);

    if (r.name === "cross") {
      const best = optimalCross(states[0], cross);
      if (r.htm - best.length >= 2)
        add({
          kind: "cross-long",
          step: i,
          title: `Cross took ${plural(r.htm, "turn")}, ${best.length} was possible`,
          detail: `A shortest ${COLOUR_NAME[cross]} cross: ${best.solution}. Use inspection to plan every cross edge, not just the first two, and practise crosses in at most 8 turns.`,
          lostMs: (r.htm - best.length) * perTurn,
          turn: 0,
        });
      let other: { face: Face; length: number; solution: string } | null = null;
      for (const f of ctx.crossFaces) {
        if (f === cross) continue;
        const o = optimalCross(states[0], f);
        if (!other || o.length < other.length) other = { face: f, ...o };
      }
      if (other && other.length <= best.length - 2 && other.length <= r.htm - 2)
        add({
          kind: "cross-color",
          step: i,
          title: `The ${COLOUR_NAME[other.face]} cross was shorter`,
          detail: `${COLOUR_NAME[other.face][0].toUpperCase()}${COLOUR_NAME[other.face].slice(1)} needed ${plural(other.length, "turn")} (${other.solution}, held ${COLOUR_NAME[other.face]} down) against ${best.length} for ${COLOUR_NAME[cross]}. In inspection, count the turns for each colour you solve on before picking.`,
          lostMs: (best.length - other.length) * perTurn,
          turn: 0,
        });
    }

    if (r.name === "pair") {
      const index = r.pair ?? 0;
      const options = pairOptions(down(s.first));
      const own = r.slot ? options.find((o) => o.slot === r.slot) : undefined;
      if (own && r.htm >= own.htm + 4)
        add({
          kind: "pair-long",
          step: i,
          title: `${r.label} took ${plural(r.htm, "turn")}, ${own.htm} was possible`,
          detail: `The ${slotName(own.slot)} pair was ${caseName(own.caseId)}: ${own.alg}. Learn the short insert for this case so you don't solve it by feel.`,
          lostMs: (r.htm - own.htm) * perTurn,
          turn: s.first,
          action: { kind: "open", caseId: own.caseId, label: "See the case" },
        });
      const easy = options.filter((o) => o.slot !== r.slot).sort((a, b) => a.htm - b.htm)[0] as PairOption | undefined;
      if (easy && easy.htm <= 4 && r.htm >= easy.htm + 3) {
        // Only missed if it didn't stay that easy for the next pair.
        const stillEasy = pairOptions(down(s.end + 1)).some((o) => o.slot === easy.slot && o.htm <= 4);
        if (!stillEasy) {
          const later = steps.find((x) => x.name === "pair" && x.slot === easy.slot);
          const laterTurns = later ? later.htm : easy.htm + 4;
          add({
            kind: "easy-pair-missed",
            step: i,
            title: `Missed an easy pair in ${slotName(easy.slot)}`,
            detail: `Before ${r.label.toLowerCase()} the ${slotName(easy.slot)} pair went in with ${easy.alg} (${plural(easy.htm, "turn")}), but you did a ${plural(r.htm, "turn")} pair first and broke it up${later ? `; it later took ${plural(later.htm, "turn")}` : ""}. Before each pair, check every slot for a pair that's already made or one move away.`,
            lostMs: Math.max(0, laterTurns - easy.htm) * perTurn,
            turn: s.first,
          });
        }
      }
      const target = r.usualLookMs ?? DEFAULT_PAIR_LOOK;
      if (s.recogMs > target * 1.5 && s.recogMs - target > 300)
        add({
          kind: "pair-look",
          step: i,
          title: `${s1(s.recogMs)} to find ${r.label.toLowerCase()}`,
          detail: `${r.usualLookMs !== undefined ? `You usually need ${s1(r.usualLookMs)}.` : "Aim for under half a second."} ${
            index === 0
              ? "Spot a pair during the last moves of the cross, so you start F2L without stopping."
              : "While you insert a pair, look for the next one: turn slower if that's what it takes to keep going."
          }`,
          lostMs: s.recogMs - target,
          turn: s.first,
        });
    }

    if (r.name === "oll" || r.name === "pll") {
      const set = r.name === "oll" ? "OLL" : "PLL";
      const id = r.caseId;
      const turns = raw(s);
      const topFace = hold.top;
      const isTop = (m: string) => m[0] === topFace;
      let lead = 0;
      while (lead < turns.length && isTop(turns[lead])) lead++;
      let trail = 0;
      while (trail < turns.length - lead && isTop(turns[turns.length - 1 - trail])) trail++;
      const leading = turns.slice(0, lead);
      const leadWaste = qtm(leading) - qtmOf(simplifyAlg(leading.join(" ")));
      if (lead >= 2 && leadWaste >= 2) {
        aufWaste.set(i, leadWaste);
        const before = moves[s.first + lead].t - moves[s.first].t;
        add({
          kind: "auf",
          step: i,
          title: `Turned the top ${lead} times before the ${set} alg`,
          detail: `${leading.map((m) => toGrip(m, grip)).join(" ")} before starting. Recognise the case from any angle and learn which turn of the top it needs, so one turn (or none) sets it up.`,
          lostMs: before - perTurn,
          turn: s.first,
        });
      }
      const core = turns.slice(lead, turns.length - trail);
      const coreHtm = htm(core);
      if (id) {
        const alg = ALGS_BY_ID.get(id)!;
        const main = mainFor(alg, ctx.progress);
        const mainHtm = faceTurns(main);
        const learned = entryFor(ctx.progress, id).status === "learned";
        // Two looks: a stop in the middle, where the cube is at a halfway point.
        let stop: number | undefined;
        let stopMs = 0;
        let passed: number | undefined;
        const startEdges = topEdgesOriented(down(s.first));
        for (let k = s.first + lead; k < s.end - trail; k++) {
          const mid = down(k + 1);
          const halfway = r.name === "oll" ? topEdgesOriented(mid) && !startEdges : topOriented(mid) && identifyPll(states[k + 1], cross) !== null;
          if (!halfway) continue;
          passed ??= k + 1;
          const gap = moves[k + 1].t - moves[k].t;
          if (gap >= Math.max(400, 2.5 * medianGap) && gap > stopMs) [stop, stopMs] = [k + 1, gap];
        }
        // A stop at a halfway point, or a halfway point and more turns than one alg.
        if (stop !== undefined || (passed !== undefined && coreHtm >= mainHtm + 3) || coreHtm > mainHtm + 8) {
          twoLookSteps.add(i);
          add({
            kind: "two-look",
            step: i,
            title: `Two-look ${set} on ${caseName(id)}`,
            detail: `You took ${plural(coreHtm, "turn")}${stop !== undefined ? ` with a ${s1(stopMs)} stop after turn ${stop}` : ""}; one alg does it in ${mainHtm}: ${main}.${
              learned ? " It's marked Learned, so drill it until it comes without thinking." : " Learning it saves a look and the turns."
            }`,
            lostMs: Math.max(0, coreHtm - mainHtm) * perTurn + stopMs,
            turn: stop ?? passed ?? s.first,
            action: learned ? { kind: "drill", caseId: id, label: "Drill it" } : { kind: "learn", caseId: id, label: "Mark In progress" },
          });
        } else if (coreHtm >= mainHtm + 3) {
          add({
            kind: "ll-long",
            step: i,
            title: `${caseName(id)} took ${plural(coreHtm, "turn")}`,
            detail: `Your alg is ${plural(mainHtm, "turn")}: ${main}. A slip and fix, or a longer alg? If it was another alg, consider a shorter main.`,
            lostMs: (coreHtm - mainHtm) * perTurn,
            turn: s.first,
            action: { kind: "open", caseId: id, label: "See algorithms" },
          });
        }
        const drilled = ctx.drillLog.filter((d) => d.id === id && d.cube && d.ok && d.execMs !== undefined).map((d) => d.execMs!);
        if (drilled.length >= 3) {
          const usual = median(drilled);
          if (s.execMs > usual * 1.3 && s.execMs - usual > 300)
            add({
              kind: "ll-slow-exec",
              step: i,
              title: `${caseName(id)} slower than in Drill`,
              detail: `It took ${s1(s.execMs)} to turn, against ${s1(usual)} when you drill it. In a solve, keep the same finger tricks: drill it a few more times, then start it without hesitating.`,
              lostMs: s.execMs - usual,
              turn: s.first,
              action: { kind: "drill", caseId: id, label: "Drill it" },
            });
        }
      }
      const target = r.usualLookMs ?? DEFAULT_LL_LOOK;
      if (s.recogMs > target * 1.5 && s.recogMs - target > 300)
        add({
          kind: "ll-look",
          step: i,
          title: `${s1(s.recogMs)} to recognise ${id ? caseName(id) : set}`,
          detail: `${r.usualLookMs !== undefined ? `Your usual ${set} look is ${s1(r.usualLookMs)}.` : ""} Recognise from two sides: drill ${set} in Timed mode, with the image hidden, to practise it.`.trim(),
          lostMs: s.recogMs - target,
          turn: s.first,
          action: id ? { kind: "drill", caseId: id, label: "Drill it" } : undefined,
        });
    }

    // Stops in the middle of the turning (not the look at the start).
    if (!twoLookSteps.has(i)) {
      let lost = 0;
      let worst = { at: -1, gap: 0 };
      const limit = Math.max(500, 3 * medianGap);
      for (let k = s.first + 1; k <= s.end; k++) {
        const gap = moves[k].t - moves[k - 1].t;
        if (gap < limit) continue;
        lost += gap - medianGap;
        if (gap > worst.gap) worst = { at: k, gap };
      }
      if (worst.at >= 0)
        add({
          kind: "pause",
          step: i,
          title: `Stopped ${s1(worst.gap)} during ${r.name === "pair" ? r.label.toLowerCase() : r.label}`,
          detail: `After turn ${worst.at} (${toGrip(moves[worst.at - 1].move, grip)}) you stopped. ${
            r.name === "cross"
              ? "Plan the whole cross in inspection so it's turned in one go."
              : r.name === "pair"
                ? "Stopping inside a pair usually means tracking pieces you could have found earlier: look ahead while you turn, slower if needed."
                : "Practise the alg until it runs without a stop."
          }`,
          lostMs: lost,
          turn: worst.at,
        });
    }

    // Turns that cancel: R R', or R R R for R'.
    const all = raw(s);
    // Top turns before an OLL or PLL alg are already counted as AUF.
    const waste = qtm(all) - qtmOf(simplifyAlg(all.join(" "))) - (aufWaste.get(i) ?? 0);
    if (waste >= 2) {
      const at = all.findIndex((m, k, all) => k > 0 && all[k - 1][0] === m[0]);
      add({
        kind: "wasted-turns",
        step: i,
        title: `${plural(waste, "turn")} undone in ${r.name === "pair" ? r.label.toLowerCase() : r.label}`,
        detail: "Turns of one face straight after each other that cancel out. Decide before you turn: a wrong turn and its undo cost twice.",
        lostMs: waste * (s.execMs / Math.max(1, qtm(all))),
        turn: at >= 0 ? s.first + at + 1 : s.first,
      });
    }
  });

  findings.sort((a, b) => b.lostMs - a.lostMs);
  return { cross, hold, steps, findings, baselineCount: b?.count ?? 0 };
}

/** Cross colours a neutrality setting allows. */
export function crossFacesFor(mode: "fixed" | "dual" | "full", colour: Face): Face[] {
  if (mode === "full") return ["U", "D", "F", "B", "R", "L"];
  if (mode === "dual") return [colour, opposite[colour]];
  return [colour];
}
