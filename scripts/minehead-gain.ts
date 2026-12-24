// scripts/minehead-gain.ts
//
// Usage: bun scripts/minehead-gain.ts <minehead folder>
//
// Prints what Minehead Auto gained against the Untouched upgrades and the
// guide's order, and whether its games fit the model, with the verdicts of
// #548 (#573). The folder is the app's `<userData>/minehead`, with its
// `sessions`, `untouched-upgrades.json` and `state.json`. Reads only, and
// prints no names and no paths.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { createSessionStore } from "../src/bun/scripts/_shared/session-store";
import { createStateStore } from "../src/bun/scripts/world7/minehead/state-store";
import {
  createUntouchedUpgrades,
  type UntouchedUpgrades,
} from "../src/bun/scripts/world7/minehead/untouched-upgrades";
import type { MineheadCycleSummary } from "../src/shared/minehead/cycle-summary";
import { mineheadGain } from "../src/shared/minehead/gain";
import { gainWords } from "../src/shared/minehead/gain-words";

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const [dir] = process.argv.slice(2);
if (!dir) {
  stop("Usage: bun scripts/minehead-gain.ts <minehead folder>");
}
const sessionsDir = join(dir!, "sessions");
if (!existsSync(sessionsDir)) {
  stop("The minehead folder has no sessions folder.");
}

const readUntouched = (): UntouchedUpgrades | null => {
  try {
    return createUntouchedUpgrades(() => dir!).read();
  } catch {
    return stop("The Untouched upgrades cannot be read.");
  }
};

const store = createSessionStore<MineheadCycleSummary>({ dir: sessionsDir });
const { measured } = createStateStore(
  () => join(dir!, "state.json"),
  () => stop("What Minehead keeps (state.json) cannot be read.")
).read();
const gain = mineheadGain({
  cycles: store
    .list()
    .flatMap(({ id }) => store.read(id))
    // Earlier builds kept single games in this folder
    .filter((cycle) => "before" in cycle),
  untouched: readUntouched(),
  measured,
});
if (gain === null) {
  stop("There is no Minehead Cycle yet.");
} else {
  console.log(gainWords(gain).join("\n"));
}
