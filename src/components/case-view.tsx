"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { ALGS, ALGS_BY_ID, F2L_SLOT_ALGS, slotSiblings, type Alg } from "@/data/algs";
import { CaseImage } from "@/components/algs/case-image";
import { MoveSequence } from "@/components/algs/move-sequence";
import { NotesField } from "@/components/algs/notes-field";
import { StatusToggle } from "@/components/algs/status-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HandsToggle, OneHandTag } from "@/components/hands-toggle";
import { oneHandedOn, useOneHanded } from "@/lib/hands";
import { suitsOneHand } from "@/lib/one-handed";
import { fitAlg, isValidNotation } from "@/lib/cases";
import { isLastSlotSet } from "@/lib/cfop-sets";
import { countUnit, moveCount, type Notation } from "@/lib/notation";
import { SLOT_INFO, slotPhrase } from "@/lib/f2l-slot";
import { addCustom, algsFor, entryFor, mainFor, removeCustom, setMain, STATUS_LABELS, useProgress, type Progress } from "@/lib/progress";
import { CUBE_SIZE, EXAMPLE_ALG, HOLD, isBlindPuzzle, notationOf, PUZZLE_NAMES, SET_INFO, setLabel } from "@/lib/puzzles";
import { libraryReturnUrl } from "@/lib/library-return";
import { makeSetup } from "@/lib/setup";
import { cn } from "@/lib/utils";

export function CaseView({ id }: { id: string }) {
  const alg = ALGS_BY_ID.get(id)!;
  const progress = useProgress();
  const entry = entryFor(progress, id);
  const oh = useOneHanded(alg.puzzle);
  const main = mainFor(alg, progress, oh);
  const every = algsFor(alg, progress);
  const [onlyOh, setOnlyOh] = useState(false);
  const anyOh = alg.puzzle === "3x3" && every.some(suitsOneHand);
  const algs = onlyOh && anyOh ? every.filter((a) => suitsOneHand(a) || a === main) : every;
  const custom = new Set(entry.custom ?? []);

  // F2L steps through the cases of the same slot.
  const inSet = alg.slot && alg.slot !== "FR" ? F2L_SLOT_ALGS.filter((a) => a.slot === alg.slot) : ALGS.filter((a) => a.set === alg.set);
  const index = inSet.indexOf(alg);
  const prev = inSet[index - 1];
  const next = inSet[index + 1];

  const router = useRouter();
  const libraryUrl = alg.puzzle === "3x3" ? "/" : `/?puzzle=${alg.puzzle}`;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-4 sm:gap-10 sm:px-6 md:py-10">
      <nav className="flex items-center justify-between gap-3 text-sm" aria-label="Cases">
        <div className="flex items-center gap-2">
          <Link
            href={libraryUrl}
            className={buttonVariants({ variant: "outline" })}
            onClick={(e) => {
              // A new-tab click opens the plain Library; a plain click goes back to your filters and scroll.
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              const saved = libraryReturnUrl(alg.puzzle);
              router.push(saved ?? libraryUrl, { scroll: !saved });
            }}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            <span className="sm:hidden">Library</span>
            <span className="hidden sm:inline">Back to library</span>
          </Link>
          {/* Phones have the group under the name already. */}
          <p className="hidden text-muted-foreground sm:block">
            {alg.puzzle !== "3x3" && (
              <>
                {PUZZLE_NAMES[alg.puzzle]} <span aria-hidden>/</span>{" "}
              </>
            )}
            {setLabel(alg.set)} <span aria-hidden>/</span> {alg.group}
          </p>
        </div>
        <div className="flex gap-1">
          <CaseLink alg={prev} dir="prev" />
          <CaseLink alg={next} dir="next" />
        </div>
      </nav>

      <div className="grid items-start gap-6 sm:gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12">
        <div className="mx-auto w-full max-w-56 rounded-2xl bg-muted p-5 sm:max-w-sm sm:p-6 md:sticky md:top-20 md:max-w-none md:p-10">
          <CaseImage alg={alg} className="w-full" />
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <header className="flex flex-col gap-4">
            <div>
              <h1 className="text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">{alg.name}</h1>
              <p className="mt-2 text-muted-foreground">
                {alg.group}
                {(isLastSlotSet(alg.set) || alg.slot) && `, ${slotPhrase(alg.slot ?? "FR")}`}
                {entry.attempts > 0 && (
                  <>
                    . Drilled {entry.attempts} {entry.attempts === 1 ? "time" : "times"}
                    {entry.misses > 0 && (
                      <>
                        , <span className="text-missed">missed {entry.misses}</span>
                      </>
                    )}
                  </>
                )}
              </p>
            </div>
            <p className="max-w-prose text-sm text-muted-foreground">
              {alg.slot ? SET_INFO[alg.set].blurb.replace("front-right slot", slotPhrase(alg.slot)) : SET_INFO[alg.set].blurb}
            </p>
            {alg.slot && <SlotTabs alg={alg} progress={progress} />}
            <StatusToggle id={alg.id} status={entry.status} size="default" className="max-w-md" />
          </header>

          <section aria-labelledby="main-label">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="main-label" className="text-sm font-semibold text-muted-foreground">
                {oh ? "Your one-handed algorithm" : "Your algorithm"}
              </h2>
              {alg.puzzle === "3x3" && <HandsToggle size="sm" />}
            </div>
            <MoveSequence
              key={main}
              alg={main}
              grouped="labeled"
              notation={notationOf(alg.set)}
              className="animate-in text-[clamp(1.4rem,3vw,2.2rem)] leading-tight font-bold duration-200 fade-in-0"
            />
          </section>

          {alg.how && main === alg.algs[0] && (
            <section aria-labelledby="how-label">
              <h2 id="how-label" className="mb-1 text-sm font-semibold text-muted-foreground">
                How it&apos;s built
              </h2>
              <p className="font-mono text-lg font-medium">{alg.how}</p>
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">{howHint(alg)}</p>
            </section>
          )}

          {oh && !anyOh && <p className="-mt-6 text-sm text-muted-foreground">None of these suits one hand well, so this is your usual one.</p>}

          <section aria-labelledby="notes-label">
            <h2 id="notes-label" className="mb-2 text-sm font-semibold text-muted-foreground">
              Your notes
            </h2>
            <NotesField id={alg.id} notes={entry.notes} className="max-w-xl" />
            <p className="mt-2 text-sm text-muted-foreground">
              Drill shows these when you ask for a hint.
            </p>
          </section>

          <PracticeSetup alg={alg} main={main} />
        </div>
      </div>

      <section aria-labelledby="algs-label" className="flex flex-col gap-4">
        <h2 id="algs-label" className="border-b border-border pb-2 text-2xl font-extrabold tracking-tight">
          Algorithms
          <span className="ml-2 text-base font-medium text-muted-foreground tabular-nums">{algs.length}</span>
        </h2>
        <p className="-mt-1 max-w-prose text-sm text-muted-foreground">
          Pick the one you use. Drill shows it when you reveal the answer, and setups are built so they don&apos;t
          give it away.
        </p>
        {anyOh && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={onlyOh} onChange={(e) => setOnlyOh(e.target.checked)} className="size-4 accent-primary" />
            Only ones that suit one hand
          </label>
        )}

        <div role="radiogroup" aria-labelledby="algs-label" className="flex flex-col">
          {algs.map((a) => (
            <AlgOption
              key={a}
              alg={a}
              selected={a === main}
              isDefault={a === alg.algs[0]}
              fromFrontRight={!custom.has(a) && !alg.algs.includes(a)}
              isCustom={custom.has(a)}
              suitsOh={alg.puzzle === "3x3" && suitsOneHand(a)}
              notation={notationOf(alg.set)}
              onSelect={() => setMain(alg.id, a, oh)}
              onRemove={() => {
                removeCustom(alg.id, a);
                toast("Removed your algorithm", {
                  action: { label: "Undo", onClick: () => addCustom(alg.id, a) },
                });
              }}
            />
          ))}
        </div>

        <AddCustom alg={alg} existing={every} />
      </section>
    </div>
  );
}

/** How to read a case's `how` line. */
function howHint(alg: Alg): string {
  if (alg.set === "3bld-OP-corners") return "[S: Y] is do S, then the Y perm without its F at each end, then undo S.";
  if (alg.set === "3bld-OP-edges") return "[S: T] is do S, then the T perm, then undo S.";
  if (alg.how!.includes(",")) return "[A, B] is do A, do B, undo A, undo B. [S: …] is do S first and undo it at the end.";
  return alg.how!.includes(":") ? "[S: X] is do S, then X, then undo S." : "This one is a single turn.";
}

/** One tab per slot, each with its own status square, like the progress board. */
function SlotTabs({ alg, progress }: { alg: Alg; progress: Progress }) {
  return (
    <nav aria-label="Slot" className="flex max-w-md gap-1 rounded-lg bg-muted p-1">
      {slotSiblings(alg).map((a) => {
        const status = entryFor(progress, a.id).status;
        const active = a.id === alg.id;
        return (
          <Link
            key={a.id}
            href={`/algs/${a.id}`}
            replace
            scroll={false}
            aria-current={active ? "page" : undefined}
            title={`${SLOT_INFO[a.slot!].label}: ${STATUS_LABELS[status]}`}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md px-2 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span aria-hidden className={cn("size-2.5 rounded-[2px]", SLOT_SWATCH[status])} />
            {a.slot}
            <span className="sr-only">
              {SLOT_INFO[a.slot!].label}, {STATUS_LABELS[status]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

const SLOT_SWATCH = { unknown: "bg-unknown", learning: "bg-learning", learned: "bg-learned" } as const;

function CaseLink({ alg, dir }: { alg: Alg | undefined; dir: "prev" | "next" }) {
  const Icon = dir === "prev" ? ChevronLeftIcon : ChevronRightIcon;
  if (!alg) return <span className="w-24" aria-hidden />;
  return (
    <Link href={`/algs/${alg.id}`} className={buttonVariants({ variant: "ghost" })} aria-label={`${dir === "prev" ? "Previous" : "Next"}: ${alg.name}`}>
      {dir === "prev" && <Icon data-icon="inline-start" />}
      {alg.name}
      {dir === "next" && <Icon data-icon="inline-end" />}
    </Link>
  );
}

function PracticeSetup({ alg, main }: { alg: Alg; main: string }) {
  const [setup, setSetup] = useState<string | null>(null);
  // Random, so only on the client.
  useEffect(() => setSetup(makeSetup(alg, main)), [alg, main]);

  return (
    <section aria-labelledby="setup-label" className="rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="setup-label" className="text-sm font-semibold text-muted-foreground">
          Practice setup: from solved, {HOLD[alg.puzzle]}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setSetup(makeSetup(alg, main))}>
          <RefreshCwIcon data-icon="inline-start" />
          New setup
        </Button>
      </div>
      {setup ? (
        <MoveSequence key={setup} alg={setup} className="animate-in text-lg leading-snug duration-200 fade-in-0" />
      ) : (
        <p className="h-7" />
      )}
    </section>
  );
}

function AlgOption({
  alg,
  selected,
  isDefault,
  isCustom,
  fromFrontRight,
  suitsOh,
  notation,
  onSelect,
  onRemove,
}: {
  alg: string;
  selected: boolean;
  isDefault: boolean;
  isCustom: boolean;
  fromFrontRight?: boolean;
  suitsOh?: boolean;
  notation: Notation;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const count = moveCount(alg);
  return (
    <div
      className={cn(
        "group/option flex items-center gap-3 border-b border-border/70 transition-colors",
        selected ? "bg-muted" : "hover:bg-muted/50",
      )}
    >
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 px-3 py-3.5">
        <input type="radio" name="main-alg" checked={selected} onChange={onSelect} className="peer sr-only" />
        {/* A sticker marks your algorithm, like the squares on the progress board. */}
        <span
          aria-hidden
          className={cn(
            "size-4 shrink-0 rounded-[3px] ring-2 ring-inset transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
            selected ? "bg-primary ring-primary" : "ring-foreground/25",
          )}
        />
        <MoveSequence alg={alg} grouped notation={notation} className={cn("min-w-0 flex-1 text-[0.95rem] leading-snug", selected && "font-bold")} />
        <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground sm:flex-row sm:gap-3">
          {suitsOh && <OneHandTag />}
          {isCustom && <span className="font-semibold text-foreground">Yours</span>}
          {fromFrontRight && <span className="font-semibold text-foreground">Yours, from FR</span>}
          {isDefault && !isCustom && <span>Default</span>}
          <span className="tabular-nums">
            {count} {countUnit(alg, count)}
          </span>
        </span>
      </label>
      {isCustom && (
        <Button variant="ghost" size="sm" className="mr-2 text-muted-foreground" onClick={onRemove}>
          Remove
        </Button>
      )}
    </div>
  );
}

const NOTATION_HINT: Record<Alg["puzzle"], string> = {
  "2x2": "Use outer turns like R U R' U2, and x, y, z.",
  "3x3": "Use moves like R U R' U2, M, r, x.",
  "4x4": "Use moves like R U2, Rw or r (two layers), 3Rw, 2R (the inner slice alone), x.",
  "5x5": "Use moves like R U2, Rw or r (two layers), 3Rw, 2R (the second slice alone), M, x.",
  "6x6": "Use moves like R U2, Rw (two layers), 3Rw, 2R or 3R (one inner slice), x.",
  "7x7": "Use moves like R U2, Rw (two layers), 3Rw, 2R or 3R (one inner slice), M, x.",
  pyraminx: "Use U, L, R, B and their primes.",
  skewb: "Use the WCA's R, U, L, B and their primes. y turns the whole skewb.",
  fto: "Use faces U, F, R, L, B, BR, BL, D and their primes.",
  "3x3-bld": "Use moves like R U R' U2, M, r.",
  "4x4-bld": "Use moves like R U2, Rw or r (two layers), 2R (the inner slice alone).",
  "5x5-bld": "Use moves like R U2, Rw or r (two layers), 2R (the second slice alone), 3R (the middle).",
  megaminx: "Use faces U, F, R, L, BR, BL (and DR, DL, D, B …); R2 is two fifths clockwise and R2' two fifths back.",
  sq1: "Write turns of the top and bottom as (1,0) or 1,0, in twelfths, and the slice as /.",
};

function AddCustom({ alg, existing }: { alg: Alg; existing: string[] }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = value.trim();
    if (!input) return;
    if (!isValidNotation(input, alg.set)) {
      return setError(`Some of those moves aren't notation this app reads for the ${PUZZLE_NAMES[alg.puzzle]}. ${NOTATION_HINT[alg.puzzle]}`);
    }
    const fitted = fitAlg(alg, input);
    if (!fitted) {
      return setError(
        `That doesn't solve ${alg.name}${isLastSlotSet(alg.set) || alg.slot ? ` into the ${slotPhrase(alg.slot ?? "FR")}` : ""}, ${alg.puzzle === "sq1" ? "or a slice turns while a corner blocks it" : isBlindPuzzle(alg.puzzle) ? "or it moves something else too" : `or it turns the whole ${CUBE_SIZE[alg.puzzle] ? "cube" : "puzzle"}`}. Try it on the practice setup above.`,
      );
    }
    if (existing.includes(fitted)) return setError("That one is already in the list.");
    addCustom(alg.id, fitted);
    setValue("");
    setError(null);
    toast(fitted === input.replace(/\s+/g, " ") ? "Added your algorithm" : `Added as ${fitted}`, {
      description: fitted === input.replace(/\s+/g, " ") ? undefined : "Adjusted so it starts from the angle in the picture.",
      action: { label: "Use it", onClick: () => setMain(alg.id, fitted, oneHandedOn(alg.puzzle)) },
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 pt-2">
      <label htmlFor="custom-alg" className="text-sm font-semibold">
        Add your own
      </label>
      <div className="flex gap-2">
        <Input
          id="custom-alg"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          placeholder={EXAMPLE_ALG[alg.puzzle]}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "custom-alg-error" : "custom-alg-hint"}
          autoComplete="off"
          spellCheck={false}
          className="h-10 max-w-xl font-mono"
        />
        <Button type="submit" size="lg" className="h-10 px-4 font-semibold">
          Add
        </Button>
      </div>
      {error ? (
        <p id="custom-alg-error" className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : (
        <p id="custom-alg-hint" className="text-sm text-muted-foreground">
          It&apos;s checked on a simulated {CUBE_SIZE[alg.puzzle] ? "cube" : alg.puzzle === "sq1" || alg.puzzle === "fto" ? PUZZLE_NAMES[alg.puzzle] : PUZZLE_NAMES[alg.puzzle].toLowerCase()} before it&apos;s added.{" "}
          {isBlindPuzzle(alg.puzzle) ? "It has to do exactly this and nothing else." : alg.puzzle === "sq1" ? "A turn of the layers at the start is fine." : "A turn of the top at the start is fine."}
        </p>
      )}
    </form>
  );
}
