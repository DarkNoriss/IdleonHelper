// Loads the Burst corpus (map #323) for a bench: Boards come back as `Board`s.
//
//   import { loadCorpus } from "./research/burst-corpus/load";
//   const { recorded } = loadCorpus();
//   for (const b of recorded.filter(isComplete)) bench(b.boardBefore, ...);
//
//   bun research/burst-corpus/load.ts   # prints the counts and checks the file

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Board, formatBoard, parseBoard } from "../../src/shared/sushi/board";
import type { Corpus, CorpusStep, LoggedBurst, RecordedBurst, Rows } from "./types";

export type LoadedStep = Omit<CorpusStep, "before" | "after"> & {
  before: Board | null;
  after: Board | null;
};

export type LoadedBurst = Omit<
  RecordedBurst,
  "boardBefore" | "boardAfter" | "steps" | "arrangement"
> & {
  boardBefore: Board;
  boardAfter: Board | null;
  arrangement:
    | (Omit<NonNullable<RecordedBurst["arrangement"]>, "prediction" | "read"> & {
        prediction: Board;
        read: Board | null;
      })
    | null;
  /** The Board the first Merge was planned on: after the Arrangement and its redos. */
  boardAtFirstMerge: Board | null;
  steps: LoadedStep[];
};

export type LoadedCorpus = Omit<Corpus, "recorded"> & {
  recorded: LoadedBurst[];
  logged: LoggedBurst[];
};

const board = (rows: Rows | null): Board | null =>
  rows === null ? null : parseBoard(rows);

/**
 * A Burst a bench can replay whole: a Board before it, every drag with a
 * read before and after (the Arrangement's batch aside), a session summary
 * (cycleCombo, plannedCombo, cookTier) and no unexplained change on a read.
 */
export const isComplete = (b: LoadedBurst): boolean =>
  b.session !== null &&
  b.steps.every(
    (s) =>
      s.batched ||
      (b.arrangement?.batched === true && s.before === null) ||
      (s.read !== null && s.read.unexplained.length === 0)
  );

export const loadCorpus = (
  path = join(import.meta.dir, "corpus.json")
): LoadedCorpus => {
  const corpus = JSON.parse(readFileSync(path, "utf8")) as Corpus;
  return {
    ...corpus,
    recorded: corpus.recorded.map((b): LoadedBurst => {
      const steps = b.steps.map(
        (s): LoadedStep => ({ ...s, before: board(s.before), after: board(s.after) })
      );
      const first = steps.find((s) => s.read?.kind === "merge");
      return {
        ...b,
        boardBefore: parseBoard(b.boardBefore),
        boardAfter: board(b.boardAfter),
        arrangement:
          b.arrangement === null
            ? null
            : {
                ...b.arrangement,
                prediction: parseBoard(b.arrangement.prediction),
                read: board(b.arrangement.read),
              },
        boardAtFirstMerge: first?.before ?? null,
        steps,
      };
    }),
  };
};

if (import.meta.main) {
  const corpus = loadCorpus(process.argv[2]);
  const raw = JSON.parse(
    readFileSync(process.argv[2] ?? join(import.meta.dir, "corpus.json"), "utf8")
  ) as Corpus;
  // Round trip: every Board reparses to the rows it was written as.
  corpus.recorded.forEach((b, i) => {
    const r = raw.recorded[i]!;
    if (formatBoard(b.boardBefore).join("|") !== r.boardBefore.join("|")) {
      throw new Error(`${b.id}: boardBefore does not round-trip`);
    }
  });
  const complete = corpus.recorded.filter(isComplete);
  console.log(
    `recorded Bursts ${corpus.recorded.length}, complete ${complete.length}; logged Bursts ${corpus.logged.length}; session Cycles with no Board ${corpus.summaryOnly.length}`
  );
  for (const b of corpus.recorded) {
    const why = isComplete(b)
      ? "complete"
      : b.session === null
        ? "no session"
        : `${b.steps.filter((s) => (s.read?.unexplained.length ?? 0) > 0).length} steps with unexplained changes`;
    console.log(`  ${b.id}: ${why}`);
  }
}
