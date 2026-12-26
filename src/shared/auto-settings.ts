import type { ScriptMap } from "../types/scripts";

/** The Autos whose settings the window tells the main process. The Daily Auto
 *  starts no other (ADR 0094), so each Daily step's Auto is one of them. */
export const AUTOS_WITH_SETTINGS = [
  "world2.alchemy.alchemy",
  "world3.construction.construction",
  "world7.sushiStation.sushi",
  "world7.research.research",
  "world7.minehead.minehead",
] as const satisfies readonly (keyof ScriptMap)[];

export type AutoWithSettings = (typeof AUTOS_WITH_SETTINGS)[number];
