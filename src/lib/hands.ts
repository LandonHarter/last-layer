"use client";

import type { Puzzle } from "./puzzles";
import { createStore } from "./store";

/** Practising 3x3 algorithms one-handed: Library, Learn, Drill and case pages then use your one-handed main. */
const store = createStore<{ oneHanded: boolean }>("last-layer:hands:v1", { oneHanded: false });

export const useOneHanded = (puzzle: Puzzle): boolean => store.use().oneHanded && puzzle === "3x3";
export const oneHandedOn = (puzzle: Puzzle): boolean => store.read().oneHanded && puzzle === "3x3";
export const setOneHanded = (oneHanded: boolean) => store.write({ oneHanded });
