// scripts/construction-gain.ts
//
// Usage: bun scripts/construction-gain.ts <construction folder>
//
// Prints what Construction Auto gained against the Untouched board, with the
// verdicts of #479 (#523). The folder is the app's `<userData>/construction`,
// with its `sessions`. Reads only, and prints no names and no paths.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { createSessionStore } from "../src/bun/scripts/_shared/session-store";
import type { ConstructionCycleSummary } from "../src/shared/construction/cycle-summary";
import { constructionGain } from "../src/shared/construction/gain";
import { gainWords } from "../src/shared/construction/gain-words";

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const [dir] = process.argv.slice(2);
if (!dir) {
  stop("Usage: bun scripts/construction-gain.ts <construction folder>");
}
const sessionsDir = join(dir!, "sessions");
if (!existsSync(sessionsDir)) {
  stop("The construction folder has no sessions folder.");
}
const store = createSessionStore<ConstructionCycleSummary>({
  dir: sessionsDir,
});
const gain = constructionGain(store.list().flatMap(({ id }) => store.read(id)));
if (gain === null) {
  stop("There are no two Construction Cycles to compare yet.");
} else {
  console.log(gainWords(gain).join("\n"));
}
