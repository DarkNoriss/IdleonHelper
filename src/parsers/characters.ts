import type { IdleonRawData } from "@/types/raw-json";
import type { AccountLevel, ResearchCharacter } from "@/types/research";
import { readArray, readNumber } from "./save-values";

const RESEARCH_SKILL = 20;
const DIVINITY_SKILL = 14;

/** The index of every character: those with a `Lv0_<c>`, from 0 up. */
export const characterIndexes = (root: IdleonRawData): number[] => {
  const indexes: number[] = [];
  while (root[`Lv0_${indexes.length}`] !== undefined) {
    indexes.push(indexes.length);
  }
  return indexes;
};

/**
 * The index of the character played last: the one with the largest
 * `PTimeAway_<c>`, the time it was last saved in play. null when none has one.
 */
export const activeCharacterIndex = (root: IdleonRawData): number | null => {
  let active: number | null = null;
  let latest = 0;
  for (const c of characterIndexes(root)) {
    const played = readNumber(root[`PTimeAway_${c}`]) ?? 0;
    if (played > latest) {
      active = c;
      latest = played;
    }
  }
  return active;
};

/** Every character's Research level and EXP. */
export const researchOfCharacters = (
  root: IdleonRawData
): ResearchCharacter[] =>
  characterIndexes(root).map((character) => {
    const read = (key: "Lv0" | "Exp0" | "ExpReq0") =>
      readNumber(readArray(root[`${key}_${character}`])?.[RESEARCH_SKILL]);
    return {
      character,
      level: read("Lv0"),
      exp: read("Exp0"),
      expNeeded: read("ExpReq0"),
    };
  });

/**
 * The account's Research level: the highest of any character, with the most EXP
 * of those at it. All get the same EXP, but only the one in play turns it into
 * levels, so the others stay behind until they are played. The game itself sets
 * the active one to this 2 seconds after every map load
 * (docs/game-data/research.md#one-level-for-the-account).
 */
export const accountLevelOf = (
  characters: readonly ResearchCharacter[]
): AccountLevel | null =>
  characters.reduce<AccountLevel | null>(
    (best, { level, exp }) =>
      level !== null &&
      (best === null ||
        level > best.level ||
        (level === best.level && (exp ?? 0) > (best.exp ?? 0)))
        ? { level, exp }
        : best,
    null
  );

/** The active character's Divinity level, 0 when no character is active. */
export const activeDivinityLevel = (root: IdleonRawData): number => {
  const active = activeCharacterIndex(root);
  return active === null
    ? 0
    : (readNumber(readArray(root[`Lv0_${active}`])?.[DIVINITY_SKILL]) ?? 0);
};
