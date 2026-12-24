// What Construction keeps while the app runs, one of each for the app. The
// dashboard's tile follows the count of Jewel Cogs.

import { setState } from "../../../state-hub";
import { createCogMemory } from "./cog-memory";

export const cogMemory = createCogMemory((seen) =>
  setState("constructionJewelCogs", seen)
);
