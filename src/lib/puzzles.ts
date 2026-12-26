import type { Notation } from "./notation";
import { CFOP_SETS, type CfopSet } from "./cfop-sets";

/** Every puzzle with algorithms in the app. Blind solving has its own algorithms, so each blind cube is an entry of its own. */
export type Puzzle = "2x2" | "3x3" | "4x4" | "5x5" | "6x6" | "7x7" | "megaminx" | "pyraminx" | "skewb" | "sq1" | "fto" | "3x3-bld" | "4x4-bld" | "5x5-bld";

export const PUZZLES: Puzzle[] = ["2x2", "3x3", "4x4", "5x5", "6x6", "7x7", "megaminx", "pyraminx", "skewb", "sq1", "fto", "3x3-bld", "4x4-bld", "5x5-bld"];

export const PUZZLE_NAMES: Record<Puzzle, string> = {
  "2x2": "2x2",
  "3x3": "3x3",
  "4x4": "4x4",
  "5x5": "5x5",
  "6x6": "6x6",
  "7x7": "7x7",
  megaminx: "Megaminx",
  pyraminx: "Pyraminx",
  skewb: "Skewb",
  sq1: "Square-1",
  fto: "FTO",
  "3x3-bld": "3x3 blind",
  "4x4-bld": "4x4 blind",
  "5x5-bld": "5x5 blind",
};

export const isBlindPuzzle = (puzzle: Puzzle) => puzzle.endsWith("-bld");

/** Cube size for the cubes; the other shapes have none. */
export const CUBE_SIZE: Partial<Record<Puzzle, number>> = { "2x2": 2, "3x3": 3, "4x4": 4, "5x5": 5, "6x6": 6, "7x7": 7, "3x3-bld": 3, "4x4-bld": 4, "5x5-bld": 5 };

export type AlgSet =
  | CfopSet
  | "F2L"
  | "OLL"
  | "PLL"
  | "2x2-OLL"
  | "2x2-PBL"
  | "2x2-CLL"
  | "2x2-EG1"
  | "2x2-EG2"
  | "4x4-parity"
  | "5x5-edges"
  | "6x6-parity"
  | "7x7-parity"
  | "mega-EO"
  | "mega-CO"
  | "mega-EP"
  | "mega-CP"
  | "sq1-CS"
  | "sq1-CO"
  | "sq1-EO"
  | "sq1-CP"
  | "sq1-EP"
  | "sq1-parity"
  | "pyra-L4E"
  | "skewb-corners"
  | "skewb-L5C"
  | "fto-corners"
  | "fto-centers"
  | "3bld-corners"
  | "3bld-edges"
  | "3bld-OP-corners"
  | "3bld-OP-edges"
  | "3bld-M2"
  | "3bld-parity"
  | "4bld-wings"
  | "4bld-centers"
  | "5bld-wings"
  | "5bld-x-centers"
  | "5bld-t-centers";

type SetInfo = {
  puzzle: Puzzle;
  /** Short name, shown on toggles and next to case names. */
  label: string;
  /** Heading in the Library. */
  title: string;
  /** What the step leaves you with, for the copy on case pages. */
  blurb: string;
};

const cfopInfo: [CfopSet, SetInfo][] = Object.entries(CFOP_SETS).map(([set, info]) => [set as CfopSet, { ...info, puzzle: "3x3" }]);

export const SET_INFO: Record<AlgSet, SetInfo> = {
  F2L: { puzzle: "3x3", label: "F2L", title: "First two layers", blurb: "Pair a corner and edge into the front-right slot." },
  OLL: { puzzle: "3x3", label: "OLL", title: "Orient the last layer", blurb: "Make the top all yellow." },
  PLL: { puzzle: "3x3", label: "PLL", title: "Permute the last layer", blurb: "Move the top pieces into place." },
  ...Object.fromEntries(cfopInfo) as Record<CfopSet, SetInfo>,
  "2x2-OLL": {
    puzzle: "2x2",
    label: "OLL",
    title: "Orient the last layer (Ortega)",
    blurb: "With one face done on the bottom, make the top one colour too. The bottom can end up out of order; PBL fixes it.",
  },
  "2x2-PBL": {
    puzzle: "2x2",
    label: "PBL",
    title: "Permute both layers (Ortega)",
    blurb: "With the top and bottom faces done, put both layers in order at once.",
  },
  "2x2-CLL": { puzzle: "2x2", label: "CLL", title: "Corners of the last layer", blurb: "With the first layer done, solve the whole top layer in one algorithm." },
  "2x2-EG1": {
    puzzle: "2x2",
    label: "EG-1",
    title: "EG-1: one bottom pair out of order",
    blurb: "With the bottom face one colour but two neighbouring corners swapped, solve everything in one algorithm.",
  },
  "2x2-EG2": {
    puzzle: "2x2",
    label: "EG-2",
    title: "EG-2: a diagonal swap on the bottom",
    blurb: "With the bottom face one colour but two opposite corners swapped, solve everything in one algorithm.",
  },
  "4x4-parity": {
    puzzle: "4x4",
    label: "Parity",
    title: "OLL and PLL parity",
    blurb: "Cases that can't happen on a 3x3, left after you reduce the 4x4.",
  },
  "5x5-edges": {
    puzzle: "5x5",
    label: "Edges",
    title: "Last two edges and edge parity",
    blurb: "Fix the last wings while pairing edges, including the parity a 3x3 can't have.",
  },
  "6x6-parity": {
    puzzle: "6x6",
    label: "Parity",
    title: "OLL and PLL parity",
    blurb: "A 6x6 has two rings of wings, and each can have its own parity.",
  },
  "7x7-parity": {
    puzzle: "7x7",
    label: "Parity",
    title: "Edge parity",
    blurb: "A 7x7 has two rings of wings; each can be left flipped after pairing.",
  },
  "mega-EO": { puzzle: "megaminx", label: "EO", title: "Orient the edges", blurb: "First look of four: flip the top edges so they all face up." },
  "mega-CO": { puzzle: "megaminx", label: "CO", title: "Orient the corners", blurb: "Second look: twist the top corners so the whole top is one colour." },
  "mega-EP": { puzzle: "megaminx", label: "EP", title: "Permute the edges", blurb: "Third look: move the top edges into place." },
  "mega-CP": { puzzle: "megaminx", label: "CP", title: "Permute the corners", blurb: "Last look: move the top corners into place." },
  "sq1-CS": { puzzle: "sq1", label: "CS", title: "Cubeshape", blurb: "Get both layers back into squares." },
  "sq1-CO": { puzzle: "sq1", label: "CO", title: "Orient the corners", blurb: "Put each corner on its own layer, top colour corners on top." },
  "sq1-EO": { puzzle: "sq1", label: "EO", title: "Orient the edges", blurb: "Put each edge on its own layer, so both faces are one colour." },
  "sq1-CP": { puzzle: "sq1", label: "CP", title: "Permute the corners", blurb: "Put the corners of both layers in order." },
  "sq1-EP": { puzzle: "sq1", label: "EP", title: "Permute the edges", blurb: "Put the edges of both layers in order and square up the middle layer: solved." },
  "sq1-parity": { puzzle: "sq1", label: "Parity", title: "Parity", blurb: "Cases with one swap too many, which a 3x3 couldn't have. Solve them, or turn them into an EP case." },
  "pyra-L4E": { puzzle: "pyraminx", label: "L4E", title: "Last four edges", blurb: "With the centres and the two back edges on the bottom done, solve the four edges that are left." },
  "skewb-corners": { puzzle: "skewb", label: "Corners", title: "Last corners", blurb: "With one layer done on the bottom, solve the four top corners. The centres can move." },
  "skewb-L5C": { puzzle: "skewb", label: "Centres", title: "Last five centres", blurb: "With every corner done, put the last five centres in place: solved." },
  "fto-corners": {
    puzzle: "fto",
    label: "L3T corners",
    title: "Last three triples: corners",
    blurb: "First look of two: with everything but the three top triples done, solve their corners. Their centres can move.",
  },
  "fto-centers": {
    puzzle: "fto",
    label: "L3T centres",
    title: "Last three triples: centres",
    blurb: "Second look: with the corners done, put the last six centres in place: solved.",
  },
  "3bld-corners": { puzzle: "3x3-bld", label: "Corners", title: "3-style corners (UFR)", blurb: "Cycle three corners from the UFR buffer, nothing else moves. One algorithm for each pair of letters." },
  "3bld-edges": { puzzle: "3x3-bld", label: "Edges", title: "3-style edges (UF)", blurb: "Cycle three edges from the UF buffer, nothing else moves. One algorithm for each pair of letters." },
  "3bld-OP-corners": {
    puzzle: "3x3-bld",
    label: "OP corners",
    title: "Old Pochmann corners (UBL)",
    blurb: "Send the UBL corner to one target. Each also swaps the UB and UL edges, which cancels after an even number of targets.",
  },
  "3bld-OP-edges": {
    puzzle: "3x3-bld",
    label: "OP edges",
    title: "Old Pochmann edges (UR)",
    blurb: "Send the UR edge to one target. Each also swaps the UFR and UBR corners, which cancels after an even number of targets.",
  },
  "3bld-M2": {
    puzzle: "3x3-bld",
    label: "M2",
    title: "M2 edges (DF)",
    blurb: "Send the DF edge to one target. Each leaves the middle slice turned halfway, which cancels after an even number of targets. On your 2nd, 4th, … target, UF and DB trade algorithms, and so do FU and BD.",
  },
  "3bld-parity": { puzzle: "3x3-bld", label: "Parity", title: "Parity", blurb: "An odd number of targets leaves two edges and two corners swapped. Do this between the edges and the corners." },
  "4bld-wings": {
    puzzle: "4x4-bld",
    label: "Wings",
    title: "r2 wings (DFr)",
    blurb: "Send the DFr wing to one target. Each leaves the inner right slice turned halfway, which cancels after an even number of targets. On your 2nd, 4th, … target, FUr and BDr trade algorithms.",
  },
  "4bld-centers": {
    puzzle: "4x4-bld",
    label: "Centres",
    title: "U2 centres (Ubl)",
    blurb: "Send the Ubl centre to one target. Each leaves the top turned halfway, which cancels after an even number of targets.",
  },
  "5bld-wings": {
    puzzle: "5x5-bld",
    label: "Wings",
    title: "r2 wings (DFr)",
    blurb: "Send the DFr wing to one target. Each leaves the inner right slice turned halfway, which cancels after an even number of targets. On your 2nd, 4th, … target, FUr and BDr trade algorithms.",
  },
  "5bld-x-centers": {
    puzzle: "5x5-bld",
    label: "X-centres",
    title: "U2 x-centres (Ubl)",
    blurb: "Send the Ubl x-centre to one target. Each leaves the top turned halfway, which cancels after an even number of targets.",
  },
  "5bld-t-centers": {
    puzzle: "5x5-bld",
    label: "T-centres",
    title: "U2 t-centres (Ub)",
    blurb: "Send the Ub t-centre to one target. Each leaves the top turned halfway, which cancels after an even number of targets.",
  },
};

export const ALL_SETS = Object.keys(SET_INFO) as AlgSet[];

export const setsOf = (puzzle: Puzzle): AlgSet[] => ALL_SETS.filter((s) => SET_INFO[s].puzzle === puzzle);

export const puzzleOf = (set: AlgSet): Puzzle => SET_INFO[set].puzzle;

export const setLabel = (set: AlgSet) => SET_INFO[set].label;

export const notationOf = (set: AlgSet): Notation => {
  const puzzle = SET_INFO[set].puzzle;
  return puzzle === "megaminx" ? "megaminx" : puzzle === "sq1" ? "sq1" : puzzle === "pyraminx" || puzzle === "skewb" || puzzle === "fto" ? "thirds" : "cube";
};

/** How to hold the puzzle for a setup, written for the setup line. */
export const HOLD: Record<Puzzle, string> = {
  "2x2": "yellow on top, green in front",
  "3x3": "yellow on top, green in front",
  "4x4": "yellow on top, green in front",
  "5x5": "yellow on top, green in front",
  "6x6": "yellow on top, green in front",
  "7x7": "yellow on top, green in front",
  megaminx: "the last-layer face on top",
  sq1: "yellow on top, green in front, the slice line just left of the front edge",
  pyraminx: "green in front, yellow on the bottom",
  skewb: "white on top, green in front",
  fto: "white on top, a corner toward you, green under it",
  "3x3-bld": "white on top, green in front",
  "4x4-bld": "white on top, green in front",
  "5x5-bld": "white on top, green in front",
};

/** Placeholder for the "add your own" field. */
export const EXAMPLE_ALG: Record<Puzzle, string> = {
  "2x2": "R U R' U R U2 R'",
  "3x3": "R U R' U R U2 R'",
  "4x4": "Rw U2 x Rw U2 Rw U2 Rw' U2",
  "5x5": "2R2 B2 U2 2L U2 2R'",
  "6x6": "3R2 B2 U2 3L U2 3R'",
  "7x7": "3R2 B2 U2 3L U2 3R'",
  megaminx: "R U2' R' U' R U' R'",
  sq1: "(1,0) / (-1,0)",
  pyraminx: "R' L R L'",
  skewb: "R' L R L'",
  fto: "R L' R' L",
  "3x3-bld": "R U' R' D R U R' D'",
  "4x4-bld": "2R U 2L' U' 2R' U 2L U'",
  "5x5-bld": "2R U 2L' U' 2R' U 2L U'",
};

/** The Library headline for each puzzle. */
export const HEADLINES: Record<Puzzle, string> = {
  "2x2": "The 2x2 from Ortega to CLL and both EG sets",
  "3x3": "From F2L to ZBLL, one place to learn CFOP",
  "4x4": "4x4 parity: every case a 3x3 can't have",
  "5x5": "5x5 last edges and edge parity",
  "6x6": "6x6 parity, for both rings of wings",
  "7x7": "7x7 edge parity, for both rings of wings",
  megaminx: "The megaminx last layer in four looks",
  sq1: "Square-1: every cubeshape case, then orient, permute and parity",
  pyraminx: "Pyraminx: every last four edges case",
  skewb: "Skewb: the last corners, then every centre case",
  fto: "FTO: the last three triples in two looks",
  "3x3-bld": "3x3 blind: 3-style, M2 and Old Pochmann",
  "4x4-bld": "4x4 blind: wings and centres, one target at a time",
  "5x5-bld": "5x5 blind: wings and both kinds of centre",
};
