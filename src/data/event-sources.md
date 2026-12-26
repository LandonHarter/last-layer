# Event algorithm data

`event-algs.json` and `oh-algs.json` are made by `bun scripts/find-algs.ts`
(about 15 seconds) and checked in. No algorithm list was copied: I found no
openly licensed bank for these sets, so they are searched for or built by
computer. Many come out the same as the well-known ones, because the short,
easy solutions are few.

| Set | Cases | How they are found |
| --- | ---: | --- |
| 2x2 CLL, EG-1, EG-2 | 40 each | Every solution up to a length, from exact tables |
| Pyraminx L4E | 35 | The same |
| Skewb corners, last five centres | 2, 16 | The same |
| FTO last three triples: corners, centres | 5, 12 | Two turn sequences that agree on the rest of the puzzle; centre cycles also with up to two setup moves |
| 3-style corners (UFR), edges (UF) | 378, 440 | Every commutator `[A B A', C]` with up to three setup moves |
| Old Pochmann corners (UBL), edges (UR) | 21, 22 | The shortest setups to the Y perm (without its outer F turns) and T perm |
| M2 (DF), r2 wings (DFr), U2 centres (Ubl, Ub) | 22, 23, 20 | The shortest setups; targets with none use a commutator and then the half turn |
| Parity | 2 | A PLL from the bank, and `[D' L2 D: M2]` |
| One-handed OLL and PLL | a few | Turns of R, r, U and F for OLLs whose bank has none; standard two-generator edge PLLs |

Solutions are ranked by how easily they turn (`COST` in the script), not only
by length. FTO centres stop at three out: the test suite proves any other
arrangement takes two of the listed algorithms.

The tests check every algorithm on a simulator, that the case counts are
complete, that single-target sets cancel in pairs, and that following a memo
with these algorithms solves random scrambles.

FTO face names, layout and colours follow current community use. The WCA had
not published its FTO rules when this was written (December 2026).
