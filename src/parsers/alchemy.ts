import {
  BARGAINS,
  bubbleAt,
  CAULDRON_BUBBLES,
  CLASS_BUBBLES,
  DA_DAILY_DRIP,
  LAAARRRRYYYY,
  UNDEVELOPED_COSTS,
} from "@/shared/alchemy/bubbles";
import {
  bonusValue,
  costBoostPercent,
  PRISMA_HIGHEST,
  prismaMultiplier,
} from "@/shared/alchemy/formulas";
import { BARLEY_BREW, VIALS } from "@/shared/alchemy/vials";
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
import {
  arcadeBonus,
  at,
  isAchieved,
  known,
  paletteBonus,
  range,
  rowOf,
  vialAtLeast,
  vialMultiplier,
} from "./alchemy-sources";
import { readWorks } from "./alchemy-works";
import { activeCharacterIndex } from "./characters";
import { companionBonus } from "./companions";
import { parseConstructionPayments } from "./construction-save";
import { openSave, readArray, readNumber } from "./save-values";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

/** Places in `OptLacc`. */
const TAGS_HELD = 62;
const PARTICLE_UPGRADES_LEFT = 135;
const FRAGMENTS = 383;
const PRISMA_BUBBLES = 384;

/** Places in `CauldronInfo`; 0 to 3 are the levels of the cauldrons. */
const VIAL_LEVELS = 4;
const BOUGHT = 10;

const SALTS = 6;
/** What Bubbles and Vials take that is not kept in the chest. */
const SAILING_TREASURES = [1, 9, 11, 13, 20, 24, 28];
const CROPS = [4, 30, 46, 72, 99];
const ESSENCES = 5;
const SPELUNK_ITEMS = 4;
/** The storage counts a stack from here on. */
const GREEN_STACK = 1e7;

/** Alchemy by a Save. null when it is none, or holds neither the levels nor the
 *  account's options. `seenLevels`, by `flatIndex`, are levels of Bubbles read in
 *  the game since: they count in all that Bubbles do to each other.
 *  @see docs/game-data/alchemy.md */
export const parseAlchemy = (
  save: unknown,
  seenLevels?: ReadonlyMap<number, number>
): AlchemyData | null => {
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
    return range(
      BUBBLES_PER_CAULDRON,
      (i) =>
        seenLevels?.get(cauldron * BUBBLES_PER_CAULDRON + i) ??
        readNumber(row?.[i])
    );
  });
  const vials = rowOf(cauldrons?.[VIAL_LEVELS]);
  const vialLevels = VIALS.map(({ vial }) => readNumber(vials?.[vial]));
  const prismatic = readPrismaBubbles(options?.[PRISMA_BUBBLES]);
  const multiplier = readPrismaMultiplier(root, companion);
  const valueOf = bubbleValues(bubbleLevels, prismatic, multiplier);
  const multiplierOfVials = vialMultiplier(root, vialLevels);
  const payments = parseConstructionPayments(save);

  return {
    bubbleLevels,
    prismaFragments: readNumber(options?.[FRAGMENTS]),
    prismaticBubbleFlatIndices: prismatic,
    prismaMultiplier: multiplier,
    discounts: {
      bargain: readBargains(root, valueOf),
      costBoost: readCostBoosts(root),
      barleyBrew: readBarleyBrew(vialLevels, multiplierOfVials),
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
    ...readWorks(root, companion, {
      bubbleLevels,
      vialAtLeast: (effect) =>
        vialAtLeast(effect, vialLevels, multiplierOfVials),
      liquidCapBubble: valueOf(DA_DAILY_DRIP)?.least ?? null,
    }),
    storage: readStorage(root),
    uncountedStacks: readUncountedStacks(root),
    buildingSalts: payments
      ? dearestNextSalts(payments)
      : range(SALTS, () => null),
  };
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

const readBarleyBrew = (
  vialLevels: (number | null)[],
  multiplier: Range
): Range => {
  const level = vialLevels[BARLEY_BREW]!;
  if (level === null) {
    return UNKNOWN_PERCENT;
  }
  const value = bonusValue(VIALS[BARLEY_BREW]!, level);
  return {
    least: value * multiplier.least,
    most: level === 0 ? 0 : Math.min(value * multiplier.most, 100),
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

/** Items the game keeps in a feature's own field, never in the chest. */
const heldElsewhere = (root: IdleonRawData): Record<string, number | null> => {
  const { Sailing, Gaming, Ninja, FarmCrop, Summon, Spelunk } = root;
  const places: [item: string, value: unknown][] = [
    ...SAILING_TREASURES.map((treasure): [string, unknown] => [
      `SailTr${treasure}`,
      at(Sailing, 1, treasure),
    ]),
    ["Bits", at(Gaming, 0)],
    ["W6item0", at(Ninja, 102, 1)],
    ...CROPS.map((crop, i): [string, unknown] => [
      `W6item${1 + i}`,
      at(FarmCrop, crop),
    ]),
    ...range(ESSENCES, (i): [string, unknown] => [
      `W6item${6 + i}`,
      at(Summon, 2, i),
    ]),
    ...range(SPELUNK_ITEMS, (i): [string, unknown] => [
      `W7item${i}`,
      at(Spelunk, 19, i),
    ]),
  ];
  return Object.fromEntries(
    places.map(([item, value]) => [item, readNumber(value)])
  );
};

const readStorage = (root: IdleonRawData): AlchemyData["storage"] => {
  const slots = chestSlots(root);
  if (slots === null) {
    return null;
  }
  const storage: Record<string, number | null> = heldElsewhere(root);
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
    arcade: arcadeBonus(root, companion, 54, {
      curve: "decay",
      x1: 10,
      x2: 100,
    }),
    sushi: readArray(sushi?.[5])
      ? rogBonusQTY(23, computeUniqueSushi(sushi))
      : null,
    jellyOperator: jellyBosses === null ? null : jellyBosses > 36 ? 1 : 0,
    trophy: trophyPercent(root),
    palette: paletteBonus(root, 28, 6),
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

const trophyPercent = (root: IdleonRawData): number | null => {
  const slab = readArray(at(root.Cards, 1)) ?? readArray(root.Cards1);
  return slab?.length ? (slab.includes("Trophy23") ? 10 : 0) : null;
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
