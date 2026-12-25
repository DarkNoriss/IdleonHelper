/** What several parts of Alchemy take from elsewhere in the Save. A bonus the
 *  Save does not hold is null: unknown, never 0. */
import { bonusValue, HIGHEST_VIAL } from "@/shared/alchemy/formulas";
import { UNCOUNTED_FOR_MASTERY, VIALS } from "@/shared/alchemy/vials";
import type { Range } from "@/types/alchemy";
import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import { characterIndexes } from "./characters";
import { companionBonus, isCompanionAcquired } from "./companions";
import { readArray, readNumber, readRecord } from "./save-values";

export const range = <T>(length: number, of: (index: number) => T): T[] =>
  Array.from({ length }, (_, i) => of(i));

export const known = (value: number): Range => ({ least: value, most: value });

/** A list of the Save that is one, or an object with number keys. */
export const rowOf = (value: unknown): Record<number, unknown> | null =>
  readArray(value) ?? readRecord(value);

export const at = (value: unknown, ...indexes: number[]): unknown => {
  let current = value;
  for (const index of indexes) {
    current = rowOf(current)?.[index];
  }
  return current;
};

export const isAchieved = (root: IdleonRawData, achievement: number) => {
  const state = readNumber(at(root.AchieveReg, achievement));
  return state === null ? null : state === -1;
};

/** An Arcade bonus: `x1` and `x2` are those of its curve. */
export const arcadeBonus = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  place: number,
  curve: { curve: "decay" | "add"; x1: number; x2: number }
): number | null => {
  const level = readNumber(at(root.ArcadeUpg, place));
  if (level === null || companion === null) {
    return level === 0 ? 0 : null;
  }
  // The game doubles exactly at 101, and raises 102 further.
  const byLevel =
    level === 101
      ? 2
      : level === 102
        ? Math.min(10, 6 + companionBonus(root, companion, 178).bonus)
        : 1;
  return (
    bonusValue(curve, level) *
    byLevel *
    (isCompanionAcquired(companion, 27) ? 2 : 1)
  );
};

/** A bonus of the Gaming palette that nears `limit`. Not for the six colours
 *  that a Super Bit doubles. */
export const paletteBonus = (
  root: IdleonRawData,
  place: number,
  limit: number
): number | null => {
  const points = readNumber(at(root.Spelunk, 9, place));
  if (points === null || points === 0) {
    return points;
  }
  const legend = readNumber(at(root.Spelunk, 18, 10));
  const lore = readNumber(at(root.Spelunk, 0, 8));
  const more = readNumber(at(root.Spelunk, 49, place));
  return legend === null || lore === null || more === null
    ? null
    : bonusValue({ curve: "decay", x1: limit, x2: 25 }, points) *
        (1 + 0.25 * legend) *
        Math.max(1, 1 + more + Math.floor(more / 2)) *
        (lore >= 1 ? 1.5 : 1);
};

/** The levels of Vial Overtune in the vault, and what one of them adds. */
const VAULT_VIALS = { place: 42, highest: 3, percent: 10 };
/** From this Rift level on each Vial at the highest level raises all. */
const MASTERY_RIFT = 35;
const MASTERY_PERCENT = 2;

/** What the game multiplies every Vial by. */
export const vialMultiplier = (
  root: IdleonRawData,
  vialLevels: (number | null)[]
): Range => {
  const rift = readNumber(at(root.Rift, 0));
  const counted = vialLevels.filter((_, i) => i !== UNCOUNTED_FOR_MASTERY);
  const crowns = (unknown: boolean) =>
    counted.filter((one) => (one === null ? unknown : one >= HIGHEST_VIAL))
      .length * MASTERY_PERCENT;
  const vault = readNumber(at(root.UpgVault, VAULT_VIALS.place));
  const byAll = {
    least:
      (rift !== null && rift >= MASTERY_RIFT ? crowns(false) : 0) +
      (vault ?? 0) * VAULT_VIALS.percent,
    most:
      (rift === null || rift >= MASTERY_RIFT ? crowns(true) : 0) +
      (vault ?? VAULT_VIALS.highest) * VAULT_VIALS.percent,
  };
  const lab = labBonusOn(root, LAB_VIALS) ? 2 : 1;
  // How much the week's Meritocracy adds is not worked out; which one it is
  // the Save says.
  const meritocracy = readNumber(at(root.OptLacc, MERITOCRACY));
  return {
    least: lab * (1 + byAll.least / 100),
    most:
      meritocracy !== null && meritocracy !== VIAL_MERITOCRACY
        ? 2 * (1 + byAll.most / 100)
        : Number.POSITIVE_INFINITY,
  };
};

/** Which Meritocracy the week has, and the one for Vials. */
const MERITOCRACY = 453;
const VIAL_MERITOCRACY = 20;

/** The least a Vial with the game's name of its bonus gives. */
export const vialAtLeast = (
  effect: string,
  vialLevels: (number | null)[],
  multiplier: Range
): number | null => {
  const vial = VIALS.find((one) => one.effect === effect)!;
  const level = vialLevels[vial.vial]!;
  return level === null ? null : bonusValue(vial, level) * multiplier.least;
};

// ── The lab ─────────────────────────────────────────────────────────────────

/** Bonuses of the lab that Alchemy turns on, by the game's numbers, and where
 *  they lie. */
const LAB_PLACES = {
  6: [753, 113],
  10: [1177, 163],
  12: [400, 390],
} as const;
export const LAB_LIQUIDS = 6;
const LAB_VIALS = 10;
export const LAB_SIGILS = 12;

/** The left end of the line, from which it goes to a first character. */
const PRISM = [43, 229] as const;
const LAB_SKILL = 12;

/** Whether a lab bonus is surely on. The line goes on from character to
 *  character, each as far as its own reach, and from any of them to a bonus.
 *  The Save does not hold what else widens a reach, so only the least one is
 *  counted: null when that does not get there, never false. */
export const labBonusOn = (
  root: IdleonRawData,
  bonus: keyof typeof LAB_PLACES
): true | null => {
  const people = characterIndexes(root).map((character) => ({
    at: [
      readNumber(at(root.Lab, 0, 2 * character)),
      readNumber(at(root.Lab, 0, 2 * character + 1)),
    ] as const,
    reach: 50 + 2 * (readNumber(at(root[`Lv0_${character}`], LAB_SKILL)) ?? 0),
    inLab: root[`AFKtarget_${character}`] === "Laboratory",
  }));
  const first = people.findIndex(
    ({ at: place, reach, inLab }) => inLab && distance(PRISM, place) < reach
  );
  // The game starts at the first character it can. One before it may be in the
  // lab by its god, or reach further than the least, so any of them can be it.
  return first >= 0 &&
    people.slice(0, first + 1).every((start) => {
      const line = [start];
      for (const one of line) {
        line.push(
          ...people.filter(
            (next) =>
              next.inLab &&
              !line.includes(next) &&
              distance(one.at, next.at) < next.reach
          )
        );
      }
      return line.some(
        ({ at: place }) =>
          distance(place, LAB_PLACES[bonus]) < LEAST_BONUS_REACH
      );
    })
    ? true
    : null;
};

const LEAST_BONUS_REACH = 80;

type Place = readonly [number | null, number | null];

const distance = ([x1, y1]: Place, [x2, y2]: Place): number =>
  x1 === null || y1 === null || x2 === null || y2 === null
    ? Number.POSITIVE_INFINITY
    : Math.hypot(x1 - x2, y1 - y2);
