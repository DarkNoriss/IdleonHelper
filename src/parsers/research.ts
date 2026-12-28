import type { IdleonRawData } from "@/types/raw-json";
import type { Lens, LensKind, ResearchData } from "@/types/research";
import {
  accountLevelOf,
  activeCharacterIndex,
  researchOfCharacters,
} from "./characters";
import { itemsInChest } from "./chest";
import {
  companionBonus,
  RESEARCH_COMPANION_IDS,
  type ResearchCompanionId,
} from "./companions";
import { readGridSquares } from "./research-grid";
import { openSave, readArray, readNumber, readRecord } from "./save-values";
import { readSquareConditions } from "./square-conditions";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

const LENS_KINDS = [
  "magnifyingGlass",
  "opticalMonocle",
  "kaleidoscope",
] as const satisfies readonly LensKind[];

/** "2 Hours of Research progress". */
const RESEARCH_HOURS_ITEM = "Quest115";

/**
 * Reads Research from a Save envelope. null when the Save has no readable
 * `Research` key; a number the Save lacks beside it is null, never a made-up
 * 0.
 * @see docs/game-data/research.md
 */
export const parseResearch = (save: unknown): ResearchData | null => {
  const opened = openSave(save);
  if (opened === null) {
    return null;
  }
  const { root, companion } = opened;
  const research = readArray(root.Research);
  const squares = readGridSquares(root);
  const [, , found, insightExp, insightLevel, lensSlots, shapeSlots, meta] = (
    research ?? []
  ).map(readArray);
  const lensCount = readNumber(meta?.[7]);
  if (
    !squares ||
    !found ||
    !insightExp ||
    !insightLevel ||
    !lensSlots ||
    !shapeSlots ||
    !meta ||
    lensCount === null
  ) {
    return null;
  }

  const characters = researchOfCharacters(root);
  const active = activeCharacterIndex(root);
  const clocks = readRecord(root.TimeAway);
  return {
    squares,
    observations: found.map((_, o) => ({
      found: numberAt(found, o) >= 1,
      insightLevel: numberAt(insightLevel, o),
      insightExp: numberAt(insightExp, o),
    })),
    lenses: readLenses(lensSlots, lensCount),
    shapes: groupsOfFour(shapeSlots).map(([x, y, angle]) => ({ x, y, angle })),
    rollsLeft: readNumber(meta[2]),
    missesInARow: readNumber(readArray(root.OptLacc)?.[514]),
    gameClock: readNumber(clocks?.GlobalTime),
    secondsToReset: readNumber(clocks?.ShopRestock),
    activeCharacter:
      characters.find(({ character }) => character === active) ?? null,
    characters,
    accountLevel: accountLevelOf(characters),
    hourItemsInChest: itemsInChest(root, RESEARCH_HOURS_ITEM),
    companions:
      readArray(companion?.l) === null
        ? null
        : (Object.fromEntries(
            RESEARCH_COMPANION_IDS.map((id) => [
              id,
              companionBonus(root, companion, id),
            ])
          ) as Record<ResearchCompanionId, ReturnType<typeof companionBonus>>),
    conditions: readSquareConditions(root, companion),
    bonuses: readBonuses(root, readNumber(meta[9]), research ?? []),
  };
};

/** The game's letter for Emporium bonus 46 (`Number2Letter[46]`). */
const EMPORIUM_46 = "T";
/** The one for Event Shop bonus 36, a Grid shape. */
const EVENT_36 = "J";

const readBonuses = (
  root: IdleonRawData,
  jellyBosses: number | null,
  research: readonly unknown[]
): ResearchData["bonuses"] => {
  const clouds = readRecord(root.WeeklyBoss);
  const cloud = (index: number): number | null =>
    clouds === null ? null : Number(readNumber(clouds[`d_${index}`]) === -1);
  const emporium = readArray(readArray(root.Ninja)?.[102])?.[9];
  const sushi = readArray(root.Sushi);
  const bundles = readRecord(root.BundlesReceived);
  const eventShop = readArray(root.OptLacc)?.[311];
  const lore = readNumber(readArray(readArray(root.Spelunk)?.[0])?.[7]);
  const jelly = (index: number, bonus: number): number | null =>
    jellyBosses === null ? null : jellyBosses > index ? bonus : 0;
  return {
    cloud71: cloud(71),
    cloud72: cloud(72),
    cloud76: cloud(76),
    sushi53: sushi === null ? null : rogBonusQTY(53, computeUniqueSushi(sushi)),
    emporium46:
      typeof emporium === "string"
        ? Number(emporium.includes(EMPORIUM_46))
        : null,
    jelly7: jelly(7, 40),
    jelly25: jelly(25, 1),
    stickers: readNumber(readArray(research[9])?.[1]),
    crowns: readArray(research[11])?.length ?? null,
    banM: bundles === null ? null : Number(readNumber(bundles["ban_m"]) === 1),
    event36:
      typeof eventShop === "string"
        ? Number(eventShop.includes(EVENT_36))
        : null,
    loreBoss7: lore === null ? null : Number(lore >= 1),
  };
};

const numberAt = (values: unknown[], index: number): number =>
  readNumber(values[index]) ?? 0;

type Four = [number, number, number, number];

const groupsOfFour = (values: unknown[]): Four[] =>
  Array.from({ length: Math.floor(values.length / 4) }, (_, i) => [
    numberAt(values, 4 * i),
    numberAt(values, 4 * i + 1),
    numberAt(values, 4 * i + 2),
    numberAt(values, 4 * i + 3),
  ]);

const readLenses = (slots: unknown[], count: number): Lens[] =>
  groupsOfFour(slots)
    .slice(0, count)
    .map(([x, y, observation, kind]) => ({
      kind: LENS_KINDS[kind] ?? null,
      observation: observation >= 0 ? observation : null,
      x,
      y,
    }));
