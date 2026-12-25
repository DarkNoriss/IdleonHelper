import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import type { CompanionBonus } from "@/types/research";
import { activeDivinityLevel } from "./characters";
import { readArray } from "./save-values";

/**
 * Companion catalog: the companion's id in the game's own list
 * (`CompanionDB`), its name, and the bonus the game reads from it, plain
 * (`bonus`) and upgraded (`upgradedBonus`). What is owned lives in
 * `_comp/{uid}` (Realtime Database, NOT Firestore; see
 * `cloudsave-subscription.ts`).
 *
 * What a bonus number means differs by companion: some are percent, some a
 * factor's extra part, some a flag. `effect` says which. "Upgraded adds" names a
 * part the game gives for the upgrade alone (`CompanionBonus.upgraded`), apart
 * from the bonus.
 *
 * Add an entry whenever a feature reads a companion.
 * @see docs/game-data/research.md#companions
 */
export const COMPANIONS = {
  0: {
    name: "King Doot",
    bonus: 1,
    upgradedBonus: 1,
    effect:
      "A flag: +5 to the all-grid percent when square 173 has a level. Counts only at Divinity 2 or more on the active character.",
  },
  27: {
    name: "Spirit Reindeer",
    bonus: 1,
    upgradedBonus: 1.5,
    effect:
      "Arcade (Gold Ball Shop) bonuses x2. What an upgraded one gives is unknown: its text says x2.5, the game's formula tests the bonus for exactly 1.",
  },
  28: {
    name: "w7d1",
    bonus: 30,
    upgradedBonus: 40,
    effect: "Percent added to the World 7 AFK rate.",
  },
  52: {
    name: "w7b5",
    bonus: 0.5,
    upgradedBonus: 0.8,
    effect: "Research EXP x(1 + bonus).",
  },
  54: {
    name: "w7b6b",
    bonus: 1,
    upgradedBonus: 1,
    effect:
      "One more Grid shape from Research level 20. Upgraded adds Research EXP x1.5.",
  },
  55: {
    name: "Pirate Deckhand",
    bonus: 15,
    upgradedBonus: 25,
    effect: "Percent added to all Research grid bonuses.",
  },
  87: {
    name: "rift1",
    bonus: 1,
    upgradedBonus: 1.5,
    effect:
      "Opens Cooking Mastery without the Rift, with more of its EXP and points.",
  },
  88: {
    name: "rift4",
    bonus: 1,
    upgradedBonus: 1.5,
    effect: "+50% x bonus to the multiplier of Prisma bubbles.",
  },
  147: {
    name: "Mantaray",
    bonus: 50,
    upgradedBonus: 75,
    effect: "Percent more from every World 7 Button bonus.",
  },
  149: {
    name: "Ancientfish",
    bonus: 1,
    upgradedBonus: 2,
    effect: "Sushi Station Doublers.",
  },
  153: {
    name: "rift5",
    bonus: 1,
    upgradedBonus: 1,
    effect:
      "+10 Research Points, +20% Research AFK rate, Research EXP x2, +1 Lens. Upgraded adds +5 points, +10% AFK rate, EXP x3 instead of x2.",
  },
  178: {
    name: "w7c3",
    bonus: 1,
    upgradedBonus: 2,
    effect:
      "An Arcade bonus at level 102 is x(6 + bonus), at most x10, instead of x6.",
  },
} as const satisfies Record<
  number,
  { name: string; bonus: number; upgradedBonus: number; effect: string }
>;

/** The companions that touch Research, straight away or through the Arcade
 *  (27) and the Button (147). */
export const RESEARCH_COMPANION_IDS = [
  0, 27, 28, 52, 54, 55, 147, 153,
] as const;
export type ResearchCompanionId = (typeof RESEARCH_COMPANION_IDS)[number];

const KING_DOOT = 0;
const KING_DOOT_DIVINITY = 2;

/** The fields of each owned copy of a companion: `"id,?,?,?,level"`. */
const copiesOf = (companion: CompanionRawData | null, id: number): string[][] =>
  (readArray(companion?.l) ?? [])
    .map((entry) => String(entry ?? "").split(","))
    .filter((fields) => Number(fields[0]) === id);

/** The companions a pet bonus token turns on. A number 0 is a list never
 *  written, not King Doot. */
const tokenIds = (root: IdleonRawData): number[] => {
  const list = readArray(root.OptLacc)?.[606];
  return list === undefined || list === null || list === 0 || list === ""
    ? []
    : String(list).split(",").map(Number);
};

/**
 * What a companion gives now: its upgraded bonus when an owned copy is
 * upgraded, else its plain one when a copy is owned or a pet bonus token turns
 * it on (the comma list `OptLacc[606]`), else 0.
 */
export const companionBonus = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  id: keyof typeof COMPANIONS
): CompanionBonus => {
  const copies = copiesOf(companion, id);
  const upgraded = copies.some((fields) => Number(fields[4]) >= 1);
  const on = copies.length > 0 || tokenIds(root).includes(id);
  if (
    !on ||
    (id === KING_DOOT && activeDivinityLevel(root) < KING_DOOT_DIVINITY)
  ) {
    return { bonus: 0, upgraded };
  }
  const { bonus, upgradedBonus } = COMPANIONS[id];
  return { bonus: upgraded ? upgradedBonus : bonus, upgraded };
};

/** True when a copy of the companion is owned, upgraded or not. */
export const isCompanionAcquired = (
  companion: CompanionRawData | null,
  id: number
): boolean => copiesOf(companion, id).length > 0;
