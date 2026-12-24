// What Construction keeps while the app runs, one of each for the app. The
// dashboard's tile follows the count of Jewel Cogs.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { setState } from "../../../state-hub";
import { createCogMemory } from "./cog-memory";
import { createTrimmedMemory } from "./trimmed-memory";
import { createUntouchedBoard } from "./untouched-board";

export const cogMemory = createCogMemory((seen) =>
  setState("constructionJewelCogs", seen)
);

const constructionDir = (): string =>
  join(Utils.paths.userData, "construction");

/** The Trimmed slots of the account, as the screen last showed them. */
export const trimmedMemory = createTrimmedMemory(constructionDir, (count) =>
  setState("constructionTrimmedSlots", count)
);
// The page shows it from the start.
setState("constructionTrimmedSlots", trimmedMemory.count());

let untouched: ReturnType<typeof createUntouchedBoard> | null = null;

/** The app's Untouched board, in `<userData>/construction`. */
export const untouchedBoard = () =>
  (untouched ??= createUntouchedBoard(constructionDir()));
