import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import type { SquareConditions } from "@/types/research";
import { companionBonus } from "./companions";
import { readArray, readNumber } from "./save-values";

const BOAT_LEVEL = 400;
/** The game calls it Rift 61, but its code asks for this much of `Rift[0]`. */
const COOKING_MASTERY_RIFT = 59;

const atLeast = (value: unknown, least: number): boolean | null => {
  const number = readNumber(value);
  return number === null ? null : number >= least;
};

const cookingMastery = (
  root: IdleonRawData,
  companion: CompanionRawData | null
): boolean | null => {
  const byRift = atLeast(readArray(root.Rift)?.[0], COOKING_MASTERY_RIFT);
  if (byRift === true || companionBonus(root, companion, 87).bonus > 0) {
    return true;
  }
  return readArray(companion?.l) === null ? null : byRift;
};

/** What some Grid squares wait for before they do anything.
 *  @see docs/game-data/research.md#what-some-grid-squares-wait-for */
export const readSquareConditions = (
  root: IdleonRawData,
  companion: CompanionRawData | null
): SquareConditions => {
  const crowns = readArray(readArray(root.Research)?.[11]);
  const boats = readArray(root.Boats);
  return {
    firstCrown: crowns === null ? null : crowns.length > 0,
    loreBoss7: atLeast(readArray(readArray(root.Spelunk)?.[0])?.[6], 1),
    boat400:
      boats === null
        ? null
        : boats.some((boat) => {
            const levels = readArray(boat);
            const [loot, speed] = [levels?.[3], levels?.[5]].map(readNumber);
            return (loot ?? 0) + (speed ?? 0) >= BOAT_LEVEL;
          }),
    button: atLeast(readArray(root.OptLacc)?.[594], 1),
    cookingMastery: cookingMastery(root, companion),
  };
};
