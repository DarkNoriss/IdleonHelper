// What Construction keeps while the app runs, one of each for the app. The
// dashboard's tile follows the count of Jewel Cogs.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { setState } from "../../../state-hub";
import { createCogMemory } from "./cog-memory";
import { createUntouchedBoard } from "./untouched-board";

export const cogMemory = createCogMemory((seen) =>
  setState("constructionJewelCogs", seen)
);

let untouched: ReturnType<typeof createUntouchedBoard> | null = null;

/** The app's Untouched board, in `<userData>/construction`. */
export const untouchedBoard = () =>
  (untouched ??= createUntouchedBoard(
    join(Utils.paths.userData, "construction")
  ));
