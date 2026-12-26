"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import type { Face } from "@/lib/cube";
import { cubeSize, scrambledNetN, type TimerPuzzle } from "@/lib/scramble";
import { clockApply, clockSolved } from "@/lib/clock";
import { FTO_FACES, FTO_NET, FTO_STICKERS, ftoApply, ftoNetTriangle, ftoSolved } from "@/lib/fto";
import { megaAround, megaScrambleApply, megaSlot, megaSolved, MEGA_FACES, type MegaFace } from "@/lib/megaminx";
import { PYRA_NET, PYRA_STICKERS, pyraApply, pyraNetTriangle, pyraSolved, PYRA_FACES, type PyraFace } from "@/lib/pyraminx";
import { SKEWB_FACES, SKEWB_STICKERS, skewbApply, skewbSolved } from "@/lib/skewb";
import { sq1Apply, sq1Broken, sq1Colors, sq1Layer, sq1Solved, type Pt } from "@/lib/sq1";
import { FTO_SCRAMBLE_COLORS, MEGA_SCRAMBLE_COLORS, themeById, type StickerSet } from "@/lib/themes";

const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

// Scrambles are applied white on top, green in front (WCA). The palettes are named
// for the trainer's yellow-top view, so swap the U and D colors.
export const WCA_COLOR: Record<Face, keyof StickerSet> = { U: "D", D: "U", F: "F", B: "B", R: "R", L: "L" };

/** The current theme's sticker colors (the default theme's until mounted). */
export function useStickers(): StickerSet {
  const { theme } = useTheme();
  const mounted = useMounted();
  return themeById(mounted ? theme : undefined).stickers;
}

// Where each face sits in the unfolded cross, in face-sized cells.
const LAYOUT: [Face, number, number][] = [
  ["U", 1, 0],
  ["L", 0, 1],
  ["F", 1, 1],
  ["R", 2, 1],
  ["B", 3, 1],
  ["D", 1, 2],
];

/**
 * The scrambled puzzle as an unfolded net, in the current theme's sticker
 * colors: cubes and the skewb as a cross, the pyraminx as one big triangle,
 * the Square-1 as its two layers, the megaminx as its two halves (in fixed
 * colours, see `MEGA_SCRAMBLE_COLORS`), the FTO as its front and back halves,
 * the Clock as its two sides.
 */
export function ScrambleNet({ scramble, puzzle = "3x3", className }: { scramble: string; puzzle?: TimerPuzzle; className?: string }) {
  if (!scramble) return null;
  if (puzzle === "sq1") return <Sq1Scramble scramble={scramble} className={className} />;
  if (puzzle === "megaminx") return <MegaNet scramble={scramble} className={className} />;
  if (puzzle === "pyraminx") return <PyraNet scramble={scramble} className={className} />;
  if (puzzle === "skewb") return <SkewbNet scramble={scramble} className={className} />;
  if (puzzle === "fto") return <FtoNet scramble={scramble} className={className} />;
  if (puzzle === "clock") return <ClockFaces scramble={scramble} className={className} />;
  return <CubeNet scramble={scramble} puzzle={puzzle} className={className} />;
}

const points = (pts: Pt[]) => pts.map((p) => p.map((n) => +n.toFixed(3)).join(",")).join(" ");

/** Shrink a polygon toward its centre so the body shows between stickers. */
function inset(pts: Pt[], amount: number): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => [x + (cx - x) * amount, y + (cy - y) * amount]);
}

/**
 * A scrambled Square-1: the top layer seen from above, the bottom seen from
 * below (turned over left to right, so the front stays at the bottom), and the
 * middle layer from the front, square when both halves show one colour.
 */
function Sq1Scramble({ scramble, className }: { scramble: string; className?: string }) {
  const stickers = useStickers();
  const state = useMemo(() => {
    try {
      const s = sq1Apply(sq1Solved(), scramble);
      return sq1Broken(s) ? null : s;
    } catch {
      return null;
    }
  }, [scramble]);
  if (!state) return null;
  const color = (face: Face) => stickers[WCA_COLOR[face]];
  return (
    <svg viewBox="-3.4 -1.75 6.8 4.1" className={className} role="img" aria-label="Scrambled Square-1: top layer, bottom layer and middle">
      {([0, 1] as const).map((l) => (
        <g key={l} transform={`translate(${l === 0 ? -1.7 : 1.7} 0) scale(${l === 0 ? 1 : -1} 1)`}>
          {sq1Layer(state, l).map((p) => (
            <g key={p.slot}>
              <polygon points={points(p.face)} className="fill-muted" />
              {p.sides.map((side, i) => (
                <polygon
                  key={i}
                  points={points(inset(side, 0.14))}
                  fill={color(sq1Colors(p.values[i]).side)}
                  className="stroke-foreground/25"
                  strokeWidth={0.02}
                />
              ))}
              <polygon
                points={points(inset(p.face, 0.1))}
                fill={color(sq1Colors(p.values[0]).face)}
                className="stroke-foreground/25"
                strokeWidth={0.02}
                style={{ transition: "fill 200ms ease" }}
              />
            </g>
          ))}
        </g>
      ))}
      <g transform="translate(0 2)">
        <rect x={-1.3} y={-0.06} width={2.6} height={0.38} rx={0.06} className="fill-muted" />
        <rect x={-1.22} y={0.02} width={1.17} height={0.22} rx={0.04} fill={color("F")} className="stroke-foreground/25" strokeWidth={0.02} />
        <rect x={0.05} y={0.02} width={1.17} height={0.22} rx={0.04} fill={color(state[24] ? "B" : "F")} className="stroke-foreground/25" strokeWidth={0.02} />
      </g>
    </svg>
  );
}

function CubeNet({ scramble, puzzle, className }: { scramble: string; puzzle: TimerPuzzle; className?: string }) {
  const stickers = useStickers();
  const n = cubeSize(puzzle);
  const net = useMemo(() => (scramble && n ? scrambledNetN(scramble, n) : null), [scramble, n]);
  if (!net || !n) return null;

  const cell = 3 / n;
  const gap = 0.07 * cell * 2;
  const face = 3 + 0.3;
  return (
    <svg viewBox={`-0.1 -0.1 ${4 * face + 0.1} ${3 * face + 0.1}`} className={className} role="img" aria-label="Scrambled cube, unfolded">
      {LAYOUT.map(([f, col, row]) => (
        <g key={f} transform={`translate(${col * face} ${row * face})`}>
          <rect width={3.1} height={3.1} x={-0.05} y={-0.05} rx={0.2} className="fill-muted" />
          {net[f].map((color, i) => (
            <rect
              key={i}
              x={(i % n) * cell + gap / 2}
              y={Math.floor(i / n) * cell + gap / 2}
              width={cell - gap}
              height={cell - gap}
              rx={gap}
              fill={stickers[WCA_COLOR[color]]}
              // A faint edge so white stickers read on light themes.
              className="stroke-foreground/25"
              strokeWidth={0.04 * Math.min(1, cell)}
              style={{ transition: "fill 200ms ease" }}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** A state from a scramble, or null when it doesn't parse. */
function tryState<T>(make: () => T): T | null {
  try {
    return make();
  } catch {
    return null;
  }
}

const STICKER_EDGE = "stroke-foreground/25";
const FILL_TRANSITION = { transition: "fill 200ms ease" };

// Pyraminx faces in the WCA scramble colours: green front, red left, blue right, yellow bottom.
const PYRA_COLOR: Record<PyraFace, keyof StickerSet> = { F: "F", L: "R", R: "B", D: "U" };

// The outer faces nudged away from the front one, so the four faces read apart.
const PYRA_GAP = 0.14;
const PYRA_SPREAD: Record<PyraFace, Pt> = {
  F: [0, 0],
  L: [-PYRA_GAP * Math.cos(Math.PI / 6), -PYRA_GAP / 2],
  R: [PYRA_GAP * Math.cos(Math.PI / 6), -PYRA_GAP / 2],
  D: [0, PYRA_GAP],
};

/** The pyraminx unfolded into one big triangle: the front in the middle, L, R and D folded out from its sides. */
function PyraNet({ scramble, className }: { scramble: string; className?: string }) {
  const stickers = useStickers();
  const state = useMemo(() => tryState(() => pyraApply(pyraSolved(), scramble)), [scramble]);
  if (!state) return null;
  const S = Math.sqrt(3);
  return (
    <svg viewBox={`-1.3 -0.25 4.6 ${2 * S + 0.5}`} className={className} role="img" aria-label="Scrambled pyraminx, unfolded">
      {PYRA_FACES.map((f) => (
        <polygon
          key={f}
          points={points(PYRA_NET[f].map(([, [x, y]]) => [x + PYRA_SPREAD[f][0], y + PYRA_SPREAD[f][1]]))}
          className="fill-muted stroke-muted"
          strokeWidth={0.1}
          strokeLinejoin="round"
        />
      ))}
      {PYRA_STICKERS.map((s, i) => (
        <polygon
          key={i}
          points={points(inset(pyraNetTriangle(s), 0.16).map(([x, y]) => [x + PYRA_SPREAD[s.face][0], y + PYRA_SPREAD[s.face][1]]))}
          fill={stickers[PYRA_COLOR[PYRA_FACES[state[i]]]]}
          className={STICKER_EDGE}
          strokeWidth={0.015}
          style={FILL_TRANSITION}
        />
      ))}
    </svg>
  );
}

/** The skewb as a cube net: a diamond centre and four corners per face. */
function SkewbNet({ scramble, className }: { scramble: string; className?: string }) {
  const stickers = useStickers();
  const state = useMemo(() => tryState(() => skewbApply(skewbSolved(), scramble)), [scramble]);
  if (!state) return null;
  const face = 3 + 0.3;
  const at = (f: Face) => LAYOUT.find(([g]) => g === f)!;
  return (
    <svg viewBox={`-0.1 -0.1 ${4 * face + 0.1} ${3 * face + 0.1}`} className={className} role="img" aria-label="Scrambled skewb, unfolded">
      {LAYOUT.map(([f, col, row]) => (
        <rect key={f} width={3.1} height={3.1} x={col * face - 0.05} y={row * face - 0.05} rx={0.2} className="fill-muted" />
      ))}
      {SKEWB_STICKERS.map((s, i) => {
        const [, col, row] = at(s.face);
        // Net cells run 0 to 2 across a face; the drawing is 3 wide.
        const pts = s.shape.map(([r, c]): Pt => [col * face + c * 1.5, row * face + r * 1.5]);
        return (
          <polygon
            key={i}
            points={points(inset(pts, 0.14))}
            fill={stickers[WCA_COLOR[SKEWB_FACES[state[i]]]]}
            className={STICKER_EDGE}
            strokeWidth={0.04}
            strokeLinejoin="round"
            style={FILL_TRANSITION}
          />
        );
      })}
    </svg>
  );
}

// A regular pentagon's vertex k at angle `start + 72k` degrees (y down, so angles go clockwise on screen).
const pentagon = (c: Pt, r: number, start: number): Pt[] =>
  [0, 1, 2, 3, 4].map((k) => {
    const a = ((start + 72 * k) * Math.PI) / 180;
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  });
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

type MegaSticker = { slot: number; points: Pt[] };

/**
 * One megaminx face drawn on pentagon P (vertices clockwise on screen), whose
 * side j (P[j] to P[j+1]) borders `sides[j]`: a centre, an edge per side and a
 * corner per vertex, cut like the case images in `scripts/case-svg.ts`.
 */
function megaFace(face: MegaFace, P: Pt[], sides: MegaFace[]): MegaSticker[] {
  const t = 0.3;
  const c: Pt = [P.reduce((s, p) => s + p[0], 0) / 5, P.reduce((s, p) => s + p[1], 0) / 5];
  const C = P.map((p) => lerp(c, p, 0.42));
  const out: MegaSticker[] = [{ slot: megaSlot(face, [face]), points: C }];
  for (let j = 0; j < 5; j++) {
    const a = P[j];
    const b = P[(j + 1) % 5];
    const e0 = lerp(a, b, t);
    const e1 = lerp(a, b, 1 - t);
    out.push({ slot: megaSlot(face, [face, sides[j]]), points: [e0, e1, C[(j + 1) % 5], C[j]] });
    const prevSide = lerp(P[(j + 4) % 5], a, 1 - t);
    out.push({ slot: megaSlot(face, [face, sides[(j + 4) % 5], sides[j]]), points: [a, e0, C[j], prevSide] });
  }
  return out;
}

/** A face's neighbours clockwise from outside, starting at `first`. */
const ringFrom = (face: MegaFace, first: MegaFace) => {
  const ring = megaAround(face);
  const i = ring.indexOf(first);
  return [...ring.slice(i), ...ring.slice(0, i)];
};

/**
 * A flower: `centre` with each neighbour folded out from its side, all seen
 * from outside. `first` is the neighbour drawn under the centre.
 */
function megaFlower(centre: MegaFace, first: MegaFace, at: Pt, r: number): { faces: Pt[][]; stickers: MegaSticker[] } {
  const ring = ringFrom(centre, first);
  // Bottom side horizontal: vertices at 54° and 126°, side k facing 90 + 72k degrees.
  const faces = [pentagon(at, r, 54)];
  const out = megaFace(centre, faces[0], ring);
  const apothem = r * Math.cos(Math.PI / 5);
  ring.forEach((g, k) => {
    const dir = ((90 + 72 * k) * Math.PI) / 180;
    const c: Pt = [at[0] + 2 * apothem * Math.cos(dir), at[1] + 2 * apothem * Math.sin(dir)];
    // The shared side comes first: from 234° + 72k to 306° + 72k around the petal.
    faces.push(pentagon(c, r, 234 + 72 * k));
    out.push(...megaFace(g, faces.at(-1)!, ringFrom(g, centre)));
  });
  return { faces, stickers: out };
}

/** The megaminx as two flowers: the top half (U with F under it) and the bottom half (D, seen from below, with B under it). */
function MegaNet({ scramble, className }: { scramble: string; className?: string }) {
  const state = useMemo(() => tryState(() => megaScrambleApply(megaSolved(), scramble)), [scramble]);
  const shapes = useMemo(() => {
    const r = 1;
    const reach = r + 2 * r * Math.cos(Math.PI / 5);
    return [
      megaFlower("U", "F", [reach, reach], r),
      megaFlower("D", "B", [3 * reach + 0.3, reach], r),
    ];
  }, []);
  if (!state) return null;
  const reach = 1 + 2 * Math.cos(Math.PI / 5);
  return (
    <svg viewBox={`-0.1 0 ${4 * reach + 0.5} ${2 * reach}`} className={className} role="img" aria-label="Scrambled megaminx: top half and bottom half">
      {shapes.map(({ faces, stickers }, f) => (
        <g key={f}>
          {faces.map((p, i) => (
            <polygon key={i} points={points(p)} className="fill-muted stroke-muted" strokeWidth={0.08} strokeLinejoin="round" />
          ))}
          {stickers.map((s) => (
            <polygon
              key={s.slot}
              points={points(inset(s.points, 0.12))}
              fill={MEGA_SCRAMBLE_COLORS[MEGA_FACES[state[s.slot]]]}
              className={STICKER_EDGE}
              strokeWidth={0.02}
              strokeLinejoin="round"
              style={FILL_TRANSITION}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** The FTO as two squares cut by their diagonals: the four faces around the front corner, and the four behind seen from the back. */
function FtoNet({ scramble, className }: { scramble: string; className?: string }) {
  const state = useMemo(() => tryState(() => ftoApply(ftoSolved(), scramble)), [scramble]);
  if (!state) return null;
  return (
    <svg viewBox="-0.05 -0.05 4.35 2.1" className={className} role="img" aria-label="Scrambled FTO: front half and back half">
      {FTO_FACES.map((f) => (
        <polygon key={f} points={points(FTO_NET[f].map(([, p]) => p))} className="fill-muted stroke-muted" strokeWidth={0.06} strokeLinejoin="round" />
      ))}
      {FTO_STICKERS.map((s, i) => (
        <polygon
          key={i}
          // Pulled toward the face's middle a little, so the four faces of a square read apart.
          points={points(inset(ftoNetTriangle(s), 0.16))}
          fill={FTO_SCRAMBLE_COLORS[FTO_FACES[state[i]]]}
          className={STICKER_EDGE}
          strokeWidth={0.012}
          strokeLinejoin="round"
          style={FILL_TRANSITION}
        />
      ))}
      {[0, 2.25].map((x) => (
        <path key={x} d={`M${x} 0L${x + 2} 2M${x + 2} 0L${x} 2`} className="stroke-foreground/60" strokeWidth={0.025} />
      ))}
    </svg>
  );
}

/** The Clock's two sides, each seen face on with 12 on top: the one you start on, then the one after y2, which faces you at the end. */
function ClockFaces({ scramble, className }: { scramble: string; className?: string }) {
  const state = useMemo(() => tryState(() => clockApply(clockSolved(), scramble)), [scramble]);
  if (!state) return null;
  return (
    <svg viewBox="-2.1 -2.1 8.7 4.75" className={className} role="img" aria-label="Scrambled Clock: the side you start on and the side after y2">
      {state.sides.map((dials, side) => (
        <g key={side} transform={`translate(${side * 4.5} 0)`}>
          <ClockSide dials={dials} dark={side === 0} />
          <text y={2.48} textAnchor="middle" fontSize={0.36} className="fill-muted-foreground font-sans">
            {side === 0 ? "Start side" : "After y2, facing you"}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** One side of a Clock, for a picture of its own. */
export function ClockFace({ dials, dark, label, className }: { dials: number[]; dark: boolean; label: string; className?: string }) {
  return (
    <svg viewBox="-2.1 -2.1 4.2 4.2" className={className} role="img" aria-label={label}>
      <ClockSide dials={dials} dark={dark} />
    </svg>
  );
}

function ClockSide({ dials, dark }: { dials: number[]; dark: boolean }) {
  return (
    <>
      <circle r={2.05} className={dark ? "fill-foreground/85" : "fill-muted"} />
      {dials.map((hour, i) => (
        <g key={i} transform={`translate(${((i % 3) - 1) * 1.06} ${(Math.floor(i / 3) - 1) * 1.06}) scale(0.92)`}>
          <circle r={0.5} className={dark ? "fill-background" : "fill-foreground/85"} />
          <circle cy={-0.41} r={0.045} className="fill-primary" />
          <path d="M0 -0.36L0.09 0.04A0.09 0.09 0 1 1 -0.09 0.04Z" transform={`rotate(${hour * 30})`} className={dark ? "fill-foreground" : "fill-background"} />
        </g>
      ))}
      {[-0.53, 0.53].flatMap((x) => [-0.53, 0.53].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.12} className={dark ? "fill-background/50" : "fill-foreground/35"} />))}
    </>
  );
}
