// scripts/research-gain.ts
//
// Usage: bun scripts/research-gain.ts <research folder> [raw Save]...
//
// Prints what Research Auto really earned against the Untouched layout over
// the same paid hours, next to the forecast (#422, #399). The research folder
// is the app's `<userData>/research`, with its `sessions` and `forecasts`. It
// starts from the Save before the first Research Cycle, or from an earlier raw
// Save given beside it. Reads only, and prints no names and no paths: an error
// names a file by its place in the command.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createSessionStore } from "../src/bun/scripts/_shared/session-store";
import { createFirstForecasts } from "../src/bun/scripts/world7/research/first-forecasts";
import { parseResearch } from "../src/parsers/research";
import { parseRawSave } from "../src/shared/game-data/key-index";
import type { ResearchCycleSummary } from "../src/shared/research/cycle-summary";
import { researchGain } from "../src/shared/research/gain";
import type { ExtraSave } from "../src/shared/research/gain-measure";
import { gainWords } from "../src/shared/research/gain-words";
import { savedAccountOf } from "../src/shared/research/saved-account";
import type { IdleonRawData } from "../src/types/raw-json";

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const [dir, ...savePaths] = process.argv.slice(2);
if (!dir) {
  stop("Usage: bun scripts/research-gain.ts <research folder> [raw Save]...");
}
const sessionsDir = join(dir!, "sessions");
if (!existsSync(sessionsDir)) {
  stop("The research folder has no sessions folder.");
}

const readSave = (path: string, i: number): ExtraSave => {
  const name = `Raw Save ${i + 1}`;
  let raw: Record<string, unknown>;
  try {
    raw = parseRawSave(readFileSync(path, "utf8"));
  } catch {
    return stop(`${name} cannot be read.`);
  }
  const research = parseResearch(raw as unknown as IdleonRawData);
  const saved = research && savedAccountOf(research);
  if (!research || !saved) {
    return stop(`${name} does not say where Research stands.`);
  }
  if (saved.clock === null) {
    return stop(`${name} does not say when it was written.`);
  }
  return { saved, shapes: research.shapes };
};

const store = createSessionStore<ResearchCycleSummary>({ dir: sessionsDir });
const sessions = store
  .list()
  .map(({ id }) => ({ id, cycles: store.read(id) }))
  .sort((a, b) => a.cycles[0]!.start - b.cycles[0]!.start);
const [first] = sessions;

const gain = researchGain({
  cycles: sessions.flatMap(({ cycles }) => cycles),
  saves: savePaths.map(readSave),
  kept:
    first === undefined
      ? null
      : createFirstForecasts({ dir: join(dir!, "forecasts") }).read(first.id),
});
if (gain === null) {
  stop("There are no two Saves to compare yet.");
} else {
  console.log(gainWords(gain).join("\n"));
}
