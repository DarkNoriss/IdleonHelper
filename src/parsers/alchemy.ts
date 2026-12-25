import {
  BARGAINS,
  bubbleAt,
  CAULDRON_BUBBLES,
  CLASS_BUBBLES,
  LAAARRRRYYYY,
  UNDEVELOPED_COSTS,
} from "@/shared/alchemy/bubbles";
import {
  bonusValue,
  costBoostPercent,
  HIGHEST_VIAL,
  PRISMA_HIGHEST,
  prismaMultiplier,
} from "@/shared/alchemy/formulas";
import {
  BARLEY_BREW,
  UNCOUNTED_FOR_MASTERY,
  VIALS,
} from "@/shared/alchemy/vials";
import { dearestNextSalts } from "@/shared/construction/buildings";
import {
  type AlchemyData,
  BUBBLES_PER_CAULDRON,
  CAULDRON_ORDER,
  type PrismaMultiplier,
  type PrismaSource,
  type Range,
} from "@/types/alchemy";
import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import { activeCharacterIndex } from "./characters";
import { companionBonus, isCompanionAcquired } from "./companions";
import { parseConstructionPayments } from "./construction-save";
import { openSave, readArray, readNumber, readRecord } from "./save-values";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

/** Places in `OptLacc`. */
const TAGS_HELD = 62;
const PARTICLE_UPGRADES_LEFT = 135;
const FRAGMENTS = 383;
const PRISMA_BUBBLES = 384;
const MERITOCRACY = 453;

/** Places in `CauldronInfo`; 0 to 3 are the levels of the cauldrons. */
const VIAL_LEVELS = 4;
const LIQUIDS = 6;
const BOUGHT = 10;

const SALTS = 6;
/** The storage counts a stack from here on. */
const GREEN_STACK = 1e7;

/** Alchemy by a Save. null when it is none, or holds neither the levels nor the
 *  account's options.
 *  @see docs/game-data/alchemy.md */
export const parseAlchemy = (save: unknown): AlchemyData | null => {
  const opened = openSave(save);
  if (!opened) {
    return null;
  }
  const { root, companion } = opened;
  const options = readArray(root.OptLacc);
  const cauldrons = readArray(root.CauldronInfo);
  if (!options?.length && !cauldrons?.length) {
    return null;
  }

  const bubbleLevels = CAULDRON_ORDER.map((_, cauldron) => {
    const row = rowOf(cauldrons?.[cauldron]);
    return range(BUBBLES_PER_CAULDRON, (i) => readNumber(row?.[i]));
  });
  const vials = rowOf(cauldrons?.[VIAL_LEVELS]);
  const vialLevels = VIALS.map(({ vial }) => readNumber(vials?.[vial]));
  const prismatic = readPrismaBubbles(options?.[PRISMA_BUBBLES]);
  const multiplier = readPrismaMultiplier(root, companion);
  const valueOf = bubbleValues(bubbleLevels, prismatic, multiplier);
  const liquids = rowOf(cauldrons?.[LIQUIDS]);
  const payments = parseConstructionPayments(save);

  return {
    bubbleLevels,
    prismaFragments: readNumber(options?.[FRAGMENTS]),
    prismaticBubbleFlatIndices: prismatic,
    prismaMultiplier: multiplier,
    discounts: {
      bargain: readBargains(root, valueOf),
      costBoost: readCostBoosts(root),
      barleyBrew: readBarleyBrew(root, options, vialLevels),
      undevelopedCosts: valueOf(UNDEVELOPED_COSTS) ?? UNKNOWN_PERCENT,
      tags: readNumber(options?.[TAGS_HELD]),
      achievement: isAchieved(root, 108),
    },
    tagsBoughtToday: readNumber(rowOf(cauldrons?.[BOUGHT])?.[10]),
    // Without its level: from no Bubble to its limit in a Prisma bubble.
    extraLevels: valueOf(LAAARRRRYYYY) ?? {
      least: 0,
      most: bubbleAt(LAAARRRRYYYY)!.x1 * PRISMA_HIGHEST,
    },
    vialLevels,
    particles: readNumber(readArray(root.Divinity)?.[39]),
    particleUpgradesLeft: readNumber(options?.[PARTICLE_UPGRADES_LEFT]),
    boron: readNumber(readArray(root.Atoms)?.[4]),
    liquids: range(4, (i) => {
      const amount = readNumber(liquids?.[i]);
      return amount !== null && amount < 0 ? "locked" : amount;
    }),
    storage: readStorage(root),
    uncountedStacks: readUncountedStacks(root),
    buildingSalts: payments
      ? dearestNextSalts(payments)
      : range(SALTS, () => null),
  };
};

const range = <T>(length: number, of: (index: number) => T): T[] =>
  Array.from({ length }, (_, i) => of(i));

const known = (value: number): Range => ({ least: value, most: value });

/** A list of the Save that is one, or an object with number keys. */
const rowOf = (value: unknown): Record<number, unknown> | null =>
  readArray(value) ?? readRecord(value);

const at = (value: unknown, ...indexes: number[]): unknown => {
  let current = value;
  for (const index of indexes) {
    current = rowOf(current)?.[index];
  }
  return current;
};

const isAchieved = (root: IdleonRawData, achievement: number) => {
  const state = readNumber(at(root.AchieveReg, achievement));
  return state === null ? null : state === -1;
};

// ── Bubbles ─────────────────────────────────────────────────────────────────

/** The game's letters for the four cauldrons. */
const CAULDRON_LETTERS = "_abc";

/** "_16,a3,": the letter of a cauldron, the place in it, a comma. The field
 *  starts as the number 0, which can stay in front of the first. */
const readPrismaBubbles = (value: unknown): ReadonlySet<number> | null => {
  if (typeof value !== "string") {
    return value === 0 ? new Set() : null;
  }
  const found = [...value.matchAll(/([_abc])(\d+)(?!\d)/g)].map(
    ([, letter, place]) => ({
      cauldron: CAULDRON_LETTERS.indexOf(letter!),
      place: Number(place),
    })
  );
  return new Set(
    found
      .filter(({ place }) => place < BUBBLES_PER_CAULDRON)
      .map(({ cauldron, place }) => cauldron * BUBBLES_PER_CAULDRON + place)
  );
};

type BubbleValue = (flatIndex: number) => Range | null;

/** What Bubbles give by themselves, without what other Bubbles do to them;
 *  null for one whose level cannot be read. */
const bubbleValues =
  (
    levels: AlchemyData["bubbleLevels"],
    prismatic: ReadonlySet<number> | null,
    multiplier: PrismaMultiplier
  ): BubbleValue =>
  (flatIndex) => {
    const bubble = bubbleAt(flatIndex)!;
    const level =
      levels[CAULDRON_ORDER.indexOf(bubble.cauldron)]![bubble.indexInCauldron]!;
    if (level === null) {
      return null;
    }
    const value = bonusValue(bubble, level);
    const prisma = prismatic?.has(flatIndex);
    return {
      least: value * (prisma ? multiplier.value : 1),
      most: value * (prisma === false ? 1 : multiplier.most),
    };
  };

// ── Discounts ───────────────────────────────────────────────────────────────

const UNKNOWN_PERCENT: Range = { least: 0, most: 100 };

/** The classes, by the game's numbers, that the class Bubble of each cauldron
 *  works for: warriors, archers, mages. */
const CLASSES = [
  [7, 17],
  [18, 29],
  [30, 41],
] as const;

const readBargains = (root: IdleonRawData, valueOf: BubbleValue): Range[] => {
  const active = activeCharacterIndex(root);
  const playedClass =
    active === null ? null : readNumber(root[`CharacterClass_${active}`]);

  return BARGAINS.map((bargain, cauldron) => {
    const value = valueOf(bargain);
    if (value === null) {
      return UNKNOWN_PERCENT;
    }
    const classes = CLASSES[cauldron];
    // Yellow Bargain has neither of the two Bubbles.
    if (!classes) {
      return value;
    }
    const forCauldron = valueOf(CAULDRON_BUBBLES[cauldron]!);
    const forClass = valueOf(CLASS_BUBBLES[cauldron]!);
    if (forCauldron === null || forClass === null) {
      return { least: value.least, most: UNKNOWN_PERCENT.most };
    }
    const itsClass =
      playedClass === null
        ? null
        : playedClass >= classes[0] && playedClass <= classes[1];
    return {
      least:
        value.least *
        Math.max(1, forCauldron.least) *
        (itsClass ? Math.max(1, forClass.least) : 1),
      most:
        value.most *
        Math.max(1, forCauldron.most) *
        (itsClass === false ? 1 : Math.max(1, forClass.most)),
    };
  });
};

/** The third of the four Boosts of each cauldron. */
const readCostBoosts = (root: IdleonRawData): Range[] =>
  CAULDRON_ORDER.map((_, cauldron) => {
    const level = readNumber(at(root.CauldUpgLVs, 4 * cauldron + 2));
    return level === null ? UNKNOWN_PERCENT : known(costBoostPercent(level));
  });

/** The levels of Vial Overtune in the vault, and what one of them adds. */
const VAULT_VIALS = { place: 42, highest: 3, percent: 10 };
/** From this Rift level on each Vial at the highest level raises all. */
const MASTERY_RIFT = 35;
const MASTERY_PERCENT = 2;

const readBarleyBrew = (
  root: IdleonRawData,
  options: unknown[] | null,
  vialLevels: (number | null)[]
): Range => {
  const level = vialLevels[BARLEY_BREW]!;
  if (level === null) {
    return UNKNOWN_PERCENT;
  }
  if (level === 0) {
    return known(0);
  }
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
  const value = bonusValue(VIALS[BARLEY_BREW]!, level);
  // Whether a lab bonus is on turns on where the characters stand in the lab,
  // which the Save does not say: x1 or x2.
  const least = value * (1 + byAll.least / 100);
  const most = 2 * value * (1 + byAll.most / 100);
  // How much the week's Meritocracy adds is not worked out; which one it is
  // the Save says.
  const meritocracy = readNumber(options?.[MERITOCRACY]);
  return {
    least,
    most:
      meritocracy !== null && meritocracy !== 20
        ? most
        : Math.max(most, UNKNOWN_PERCENT.most),
  };
};

// ── Storage ─────────────────────────────────────────────────────────────────

const chestSlots = (
  root: IdleonRawData
): { item: string; amount: number | null }[] | null => {
  const items = readArray(root.ChestOrder);
  const amounts = readArray(root.ChestQuantity);
  return items?.length && amounts?.length
    ? items.map((item, slot) => ({
        item: String(item),
        amount: readNumber(amounts[slot]),
      }))
    : null;
};

const readStorage = (root: IdleonRawData): AlchemyData["storage"] => {
  const slots = chestSlots(root);
  if (slots === null) {
    return null;
  }
  const storage: Record<string, number | null> = {};
  for (const { item, amount } of slots) {
    const before = storage[item] === undefined ? 0 : storage[item];
    storage[item] = before === null || amount === null ? null : before + amount;
  }
  return storage;
};

const readUncountedStacks = (root: IdleonRawData): string[] | null => {
  const slots = chestSlots(root);
  const counted = readArray(root.GreenStacks);
  return slots && counted
    ? [
        ...new Set(
          slots
            .filter(
              ({ item, amount }) =>
                amount !== null &&
                amount >= GREEN_STACK &&
                !counted.includes(item)
            )
            .map(({ item }) => item)
        ),
      ]
    : null;
};

// ── What multiplies a Prisma bubble ─────────────────────────────────────────

const readPrismaMultiplier = (
  root: IdleonRawData,
  companion: CompanionRawData | null
): PrismaMultiplier => {
  const sushi = readArray(root.Sushi);
  const jellyBosses = readNumber(at(root.Research, 7, 9));
  const legend = readNumber(at(root.Spelunk, 18, 36));
  const breakdown: Record<PrismaSource, number | null> = {
    tesseract: readNumber(at(root.Arcane, 45)),
    arcade: arcadePercent(root, companion),
    sushi: readArray(sushi?.[5])
      ? rogBonusQTY(23, computeUniqueSushi(sushi))
      : null,
    jellyOperator: jellyBosses === null ? null : jellyBosses > 36 ? 1 : 0,
    trophy: trophyPercent(root),
    palette: palettePercent(root),
    etherealSigils: sigilPercent(root),
    exoticMarket: exoticMarketPercent(root),
    legendTalent: legend === null ? null : Math.round(3 * legend),
    companion: companion && 50 * companionBonus(root, companion, 88).bonus,
  };
  const names = Object.keys(breakdown) as PrismaSource[];
  const missing = names.filter((name) => breakdown[name] === null);
  const value = prismaMultiplier(
    names.reduce((sum, name) => sum + (breakdown[name] ?? 0), 0)
  );
  return {
    value,
    most: missing.length > 0 ? PRISMA_HIGHEST : value,
    breakdown,
    missing,
  };
};

const arcadePercent = (
  root: IdleonRawData,
  companion: CompanionRawData | null
): number | null => {
  const level = readNumber(at(root.ArcadeUpg, 54));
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
    bonusValue({ curve: "decay", x1: 10, x2: 100 }, level) *
    byLevel *
    (isCompanionAcquired(companion, 27) ? 2 : 1)
  );
};

const trophyPercent = (root: IdleonRawData): number | null => {
  const slab = readArray(at(root.Cards, 1)) ?? readArray(root.Cards1);
  return slab?.length ? (slab.includes("Trophy23") ? 10 : 0) : null;
};

const palettePercent = (root: IdleonRawData): number | null => {
  const points = readNumber(at(root.Spelunk, 9, 28));
  if (points === null || points === 0) {
    return points;
  }
  const legend = readNumber(at(root.Spelunk, 18, 10));
  const lore = readNumber(at(root.Spelunk, 0, 8));
  const more = readNumber(at(root.Spelunk, 49, 28));
  return legend === null || lore === null || more === null
    ? null
    : bonusValue({ curve: "decay", x1: 6, x2: 25 }, points) *
        (1 + 0.25 * legend) *
        Math.max(1, 1 + more + Math.floor(more / 2)) *
        (lore >= 1 ? 1.5 : 1);
};

/** 0.2 for each Sigil that has opened its third tier: charge and tier take
 *  turns in the list. */
const sigilPercent = (root: IdleonRawData): number | null => {
  const tiers = readArray(at(root.CauldronP2W, 4))
    ?.filter((_, i) => i % 2 === 1)
    .map(readNumber);
  return tiers?.length && !tiers.includes(null)
    ? 0.2 * tiers.filter((tier) => tier !== null && tier >= 3).length
    : null;
};

const exoticMarketPercent = (root: IdleonRawData): number | null => {
  const level = readNumber(at(root.FarmUpg, 68));
  if (level === null) {
    return null;
  }
  const doubled = readArray(at(root.Spelunk, 50));
  return level > 0 && doubled === null
    ? null
    : bonusValue({ curve: "decay", x1: 2, x2: 1000 }, level) *
        (doubled?.some((one) => readNumber(one) === 48) ? 2 : 1);
};

