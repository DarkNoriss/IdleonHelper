import type { SavedPayments } from "@/shared/construction/buildings";
import { COG_MAKERS, cogsWaiting } from "@/shared/construction/makers";
import { freeSparePlaces } from "@/shared/construction/spare-places";
import type {
  AtLeast,
  Building,
  Cog,
  CogKind,
  CogNumbers,
  CogPlace,
  CogShape,
  CogSlot,
  ConstructionSave,
  SmallCog,
} from "@/types/construction-save";
import type { IdleonRawData } from "@/types/raw-json";
import { activeCharacterIndex, characterIndexes } from "./characters";
import { openSave, readArray, readNumber, readRecord } from "./save-values";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

const BOARD = 96;
const MAKERS_FROM = 96;
const SPARE_FROM = 108;
const SPARE = 120;
const SIDE_FROM = 228;
const SIDE = 24;
/** Where the Side columns begin in `FlagU`; 96 to 107 are makers in `CogO`. */
const SIDE_SLOTS_FROM = 96;
const FLAGS = 4;
/** What `FlagU` holds for an open Cog slot. */
const OPEN = -11;

const BUILDINGS = 27;
const BUILT_FROM = 27;
const BUILD_SLOTS_FROM = 54;
const BUILD_SLOTS = 8;
const MAKER_PROGRESS_FROM = 62;
/** The maker of Ulti Cogs, the last one. */
const ULTI = 3;
const PROGRESS_FROM = 66;

const SMALL_COG_SQUARE = 89;
const CONSTRUCTION_SKILL = 8;
const SALTS = 6;

/** Spare places every account has, and the most there are. */
const SPARE_BASE = 23;
const SPARE_EACH = 4;

/** The game's letters (`Number2Letter`) for Super Bit 33 and Event Shop
 *  bonuses 14 and 39. */
const SUPER_BIT_33 = "G";
const EVENT_14 = "n";
const EVENT_39 = "M";

const PLAYER = "Player_";
const SMALL = /^CogSm([_ab])(\d+)$/;
const SMALL_RATES: Record<string, SmallCog["rate"]> = {
  _: "flaggyRate",
  a: "buildRate",
  b: "constructionExp",
};

const KINDS: [prefix: string, kind: CogKind][] = [
  ["CogCry", "jewel"],
  ["CogZA", "yin"],
  ["CogY", "yang"],
  ["Cog0", "nooby"],
  ["Cog1", "decent"],
  ["Cog2", "superb"],
  ["Cog3", "ulti"],
];

const SHAPES: ReadonlySet<string> = new Set<CogShape>([
  "adjacent",
  "diagonal",
  "left",
  "right",
  "up",
  "down",
  "row",
  "column",
  "corners",
  "around",
  "everything",
]);

/**
 * Reads Construction from a Save envelope. null when the Save has no readable
 * `CogO`; any other field it lacks is null in the answer, never a made-up 0.
 * @see docs/game-data/construction.md
 */
export const parseConstructionSave = (
  save: unknown
): ConstructionSave | null => {
  const root = openSave(save)?.root;
  const cogs = readArray(root?.CogO);
  if (!root || !cogs || cogs.length === 0) {
    return null;
  }
  const numbers = readRecord(root.CogM);
  const locks = readArray(root.FlagU);
  const flags = readArray(root.FlagP);
  const tower = readArray(root.Tower);
  const active = activeCharacterIndex(root);
  const bonuses = readBonuses(root);
  const sideColumnsOpen = readSideColumnsOpen(root);

  const place = (index: number): CogPlace => ({
    place: index,
    cog: readCog(cogs[index], numbers, index),
  });
  const slot = (index: number, lock: number): CogSlot => {
    const filled = readNumber(locks?.[lock]);
    return {
      ...place(index),
      slot: lock,
      open: filled === null ? null : filled === OPEN,
      filled: filled === OPEN ? null : filled,
    };
  };
  const sparePlaces = range(SPARE, (i) => place(SPARE_FROM + i));

  return {
    open: opensFor(root, active),
    sideColumnsOpen,
    board: range(BOARD, (i) => slot(i, i)),
    sideColumns: range(SIDE, (i) => slot(SIDE_FROM + i, SIDE_SLOTS_FROM + i)),
    makers: COG_MAKERS.map((maker, m) => {
      const progress = readNumber(tower?.[MAKER_PROGRESS_FROM + m]);
      return {
        progress,
        waiting: progress === null ? null : cogsWaiting(maker, progress),
        places: range(3, (i) => place(MAKERS_FROM + 3 * m + i)),
      };
    }),
    sparePlaces,
    sparePlacesUsable: usablePlaces(sparePlaces, bonuses),
    flags: range(FLAGS, (i) => indexOr(flags?.[i], "none")),
    buildings: readBuildings(tower),
    buildSlots: range(BUILD_SLOTS, (i) =>
      indexOr(tower?.[BUILD_SLOTS_FROM + i], "empty")
    ),
    buildSlotsOwned: ownedBuildSlots(bonuses),
    daily: {
      jewelCogsTaken: readNumber(at(root.OptLacc, 414)),
      jewelCogsADay: jewelCogsADay(bonuses),
      smallCogsADay: smallCogsADay(sideColumnsOpen, bonuses),
      gameClock: readNumber(readRecord(root.TimeAway)?.GlobalTime),
      secondsToReset: readNumber(readRecord(root.TimeAway)?.ShopRestock),
    },
    characters: characterIndexes(root).map((character) => ({
      character,
      level: readNumber(at(root[`Lv0_${character}`], CONSTRUCTION_SKILL)),
      class: readNumber(root[`CharacterClass_${character}`]),
    })),
    salts: readSalts(root, active),
    bonuses,
  };
};

/** The numbers of Construction that a day's jobs turn on, without the rest of
 *  it. null when the Save has no readable `CogO`. */
export const parseConstructionDaily = (save: unknown) => {
  const root = openSave(save)?.root;
  const cogs = readArray(root?.CogO);
  if (!root || !cogs || cogs.length === 0) {
    return null;
  }
  const bonuses = readDailyBonuses(root);
  const progress = readNumber(
    readArray(root.Tower)?.[MAKER_PROGRESS_FROM + ULTI]
  );
  const sparePlaces = range(SPARE, (i) => ({
    place: SPARE_FROM + i,
    cog: readCog(cogs[SPARE_FROM + i], null, SPARE_FROM + i),
  }));
  return {
    jewelCogsTaken: readNumber(at(root.OptLacc, 414)),
    jewelCogsADay: jewelCogsADay(bonuses),
    ultiCogsWaiting:
      progress === null ? null : cogsWaiting(COG_MAKERS[ULTI], progress),
    smallCogsADay: smallCogsADay(readSideColumnsOpen(root), bonuses),
    freeSparePlaces: freeSparePlaces({
      sparePlaces,
      sparePlacesUsable: usablePlaces(sparePlaces, bonuses),
    }),
  };
};

/** What the levels to finish and to pay turn on, without the rest of it. null
 *  when the Save has no readable `CogO`, as for the whole. */
export const parseConstructionPayments = (
  save: unknown
): SavedPayments | null => {
  const root = openSave(save)?.root;
  if (!root || !readArray(root.CogO)?.length) {
    return null;
  }
  return {
    buildings: readBuildings(readArray(root.Tower)),
    salts: readSalts(root, activeCharacterIndex(root)),
    bonuses: readBonuses(root),
  };
};

const readSideColumnsOpen = (root: IdleonRawData): boolean | null => {
  const small = readNumber(at(root.Research, 0, SMALL_COG_SQUARE));
  return small === null ? null : small >= 1;
};

const range = <T>(length: number, of: (index: number) => T): T[] =>
  Array.from({ length }, (_, i) => of(i));

/** The value at a path of indexes in a list of lists. */
const at = (value: unknown, ...indexes: number[]): unknown => {
  let current = value;
  for (const index of indexes) {
    current = readArray(current)?.[index];
  }
  return current;
};

/** An index the Save holds; below 0 it stands for `none`. */
const indexOr = <None extends string>(
  value: unknown,
  none: None
): number | None | null => {
  const index = readNumber(value);
  return index === null ? null : index < 0 ? none : index;
};

const readCog = (
  name: unknown,
  numbers: Record<string, unknown> | null,
  place: number
): Cog | "empty" | null => {
  if (typeof name !== "string" || name === "") {
    return null;
  }
  if (name === "Blank") {
    return "empty";
  }
  const small = SMALL.exec(name);
  if (small) {
    return {
      name,
      kind: "small",
      rate: SMALL_RATES[small[1]!]!,
      level: Number(small[2]),
    };
  }
  const entry = readRecord(numbers?.[place]);
  const stored = { name, numbers: entry && readNumbers(entry) };
  if (name.startsWith(PLAYER)) {
    return {
      ...stored,
      kind: "player",
      character: name.slice(PLAYER.length),
      alreadyBoosted: true,
    };
  }
  const kind = KINDS.find(([prefix]) => name.startsWith(prefix))?.[1];
  return { ...stored, kind: kind ?? "unknown", alreadyBoosted: false };
};

const readNumbers = (entry: Record<string, unknown>): CogNumbers => {
  const number = (key: string): number | null =>
    entry[key] === undefined ? 0 : readNumber(entry[key]);
  const shape = entry.h;
  return {
    buildRate: number("a"),
    constructionExp: number("b"),
    flaggyRate: number("c"),
    boardExp: number("d"),
    boostBuildRate: number("e"),
    boostExp: number("f"),
    boostFlaggyRate: number("g"),
    boostFlags: number("j"),
    shape:
      shape === undefined
        ? "none"
        : SHAPES.has(String(shape))
          ? (shape as CogShape)
          : null,
  };
};

const readBuildings = (tower: unknown[] | null): Building[] =>
  range(BUILDINGS, (i) => readBuilding(tower, i));

const readBuilding = (tower: unknown[] | null, building: number): Building => {
  const level = readNumber(tower?.[building]);
  const built = readNumber(tower?.[BUILT_FROM + building]);
  return {
    building,
    level,
    progress: readNumber(tower?.[PROGRESS_FROM + building]),
    unpaid: level === null || built === null ? null : built > level,
  };
};

/** The Codex opens Construction once the played character has opened the way
 *  out of World 2's town. */
const opensFor = (
  root: IdleonRawData,
  character: number | null
): boolean | null => {
  const left =
    character === null ? null : readNumber(at(root[`KLA_${character}`], 50, 0));
  return left === null ? null : left < 1;
};

type PlaceBonuses = Pick<
  ConstructionSave["bonuses"],
  "gemSparePlaces" | "bribeSparePlaces" | "vialSparePlaces"
>;

/** The vial's bonus grows with multipliers the Save does not hold, so with it
 *  the sources only give the least. A taken place is proof too. */
const usablePlaces = (places: CogPlace[], bonuses: PlaceBonuses): AtLeast => {
  const { gemSparePlaces: gem, bribeSparePlaces: bribe } = bonuses;
  const vial = bonuses.vialSparePlaces;
  const taken = places.findLastIndex(
    ({ cog }) => cog !== null && cog !== "empty"
  );
  const atLeast = Math.min(
    SPARE,
    Math.max(
      taken + 1,
      SPARE_BASE + SPARE_EACH * ((gem ?? 0) + (bribe ?? 0)) + (vial ?? 0)
    )
  );
  return {
    atLeast,
    exact: atLeast === SPARE || (gem !== null && bribe !== null && vial === 0),
  };
};

const ownedBuildSlots = ({
  gemBuildSlots,
  meritBuildSlots,
}: ConstructionSave["bonuses"]): number | null =>
  gemBuildSlots === null || meritBuildSlots === null
    ? null
    : Math.min(BUILD_SLOTS, 2 + gemBuildSlots + Math.ceil(meritBuildSlots / 2));

const jewelCogsADay = ({
  superBitJewelCogs,
  legendCogLover,
}: Pick<ConstructionSave["bonuses"], "superBitJewelCogs" | "legendCogLover">):
  | number
  | null => {
  if (superBitJewelCogs === 0) {
    return 0;
  }
  return superBitJewelCogs === null || legendCogLover === null
    ? null
    : 1 + 2 * legendCogLover;
};

const smallCogsADay = (
  unlocked: boolean | null,
  {
    sushiSmallCogs,
    eventSmallCogs,
  }: Pick<ConstructionSave["bonuses"], "sushiSmallCogs" | "eventSmallCogs">
): number | null => {
  if (unlocked === false) {
    return 0;
  }
  return unlocked === null || sushiSmallCogs === null || eventSmallCogs === null
    ? null
    : (1 + sushiSmallCogs) * (1 + eventSmallCogs);
};

const readSalts = (
  root: IdleonRawData,
  character: number | null
): (number | null)[] =>
  range(SALTS, (i) => carried(root, character, `Refinery${i + 1}`));

/** How many of an item lie in the storage chest and in the inventory of one
 *  character; null when the Save lacks either, or an amount of the item. */
const carried = (
  root: IdleonRawData,
  character: number | null,
  item: string
): number | null => {
  const chest = amountOf(item, root.ChestOrder, root.ChestQuantity);
  const inventory = amountOf(
    item,
    root[`InventoryOrder_${character}`],
    root[`ItemQTY_${character}`]
  );
  return chest === null || inventory === null ? null : chest + inventory;
};

const amountOf = (
  item: string,
  names: unknown,
  amounts: unknown
): number | null => {
  const items = readArray(names);
  const counts = readArray(amounts);
  if (!items?.length || !counts?.length) {
    return null;
  }
  let sum = 0;
  for (const [i, name] of items.entries()) {
    if (name === item) {
      const count = readNumber(counts[i]);
      if (count === null) {
        return null;
      }
      sum += count;
    }
  }
  return sum;
};

const letterIn = (letters: unknown, letter: string): number | null =>
  typeof letters === "string" ? Number(letters.includes(letter)) : null;

/** What the Spare places and the daily numbers need of the bonuses. */
const readDailyBonuses = (root: IdleonRawData) => {
  const sushi = readArray(root.Sushi);
  return {
    gemSparePlaces: readNumber(at(root.GemItemsPurchased, 116)),
    bribeSparePlaces: readNumber(at(root.BribeStatus, 16)),
    vialSparePlaces: readNumber(readRecord(at(root.CauldronInfo, 4))?.["31"]),
    legendCogLover: readNumber(at(root.Spelunk, 18, 18)),
    superBitJewelCogs: letterIn(at(root.Gaming, 12), SUPER_BIT_33),
    eventSmallCogs: letterIn(at(root.OptLacc, 311), EVENT_39),
    sushiSmallCogs: sushi && rogBonusQTY(40, computeUniqueSushi(sushi)),
  };
};

const readBonuses = (root: IdleonRawData): ConstructionSave["bonuses"] => {
  const gem = (item: number) => readNumber(at(root.GemItemsPurchased, item));
  const spelunk = (...path: number[]) => readNumber(at(root.Spelunk, ...path));
  const menagerie = (...path: number[]) =>
    readNumber(at(root.Menagerie, ...path));
  const sushi = readArray(root.Sushi);

  return {
    ...readDailyBonuses(root),
    gemBuildSlots: gem(117),
    gemFlaggyRate: gem(118),
    meritBuildSlots: readNumber(at(root.TaskZZ2, 2, 0)),
    atomCarbon: readNumber(at(root.Atoms, 5)),
    atomNitrogen: readNumber(at(root.Atoms, 6)),
    legendInevitableBuilder: spelunk(18, 33),
    eventTrimmedSlot: letterIn(at(root.OptLacc, 311), EVENT_14),
    gambitPoints: gambitPoints(root),
    mineheadBeaten: readNumber(at(root.Research, 7, 4)),
    labSapphireRhinestone: readNumber(at(root.Lab, 14, 3)),
    sushiShrineCap: sushi && rogBonusQTY(58, computeUniqueSushi(sushi)),
    riftProgress: readNumber(at(root.Rift, 0)),
    dancingCoral: spelunk(4, 6),
    menagerieShrineCap: menagerie(3, 5),
    yellowJellyfish: menagerie(2, 12),
    menagerieSmallCogTier: menagerie(2, 21),
    jellyfishProgress: menagerie(0, 15),
    jellyfishBuildRate: menagerie(0, 11),
    jellyfishExp: menagerie(0, 12),
    jellyfishFlaggyRate: menagerie(0, 13),
    jellyfishLumi: menagerie(0, 14),
  };
};

/** The six Gambit times as points. The game multiplies the sum by bonuses that
 *  are not worked out here, 1 or more together. null when the Save does not
 *  hold every time. */
export const gambitPoints = (root: IdleonRawData): number | null => {
  const times = range(6, (i) => readNumber(at(root.Holes, 11, 65 + i)));
  let points = 0;
  for (const [i, time] of times.entries()) {
    if (time === null) {
      return null;
    }
    points +=
      (i === 0 ? 100 : 200) *
      (time + 3 * Math.floor(time / 10) + 10 * Math.floor(time / 60));
  }
  return points;
};
