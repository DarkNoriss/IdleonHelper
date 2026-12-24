import { SQUARES } from "@/shared/research/tables";
import type { DepthChargeCuts, MineheadSave } from "@/types/minehead";
import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import { companionBonus } from "./companions";
import { computeGridAllMulti, readGridBonus } from "./research-grid";
import { openSave, readArray, readNumber, readRecord } from "./save-values";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

/** "Mr Minehead Linguistics", the Grid square that opens Minehead. */
const MINEHEAD_SQUARE = 129;
/** "Depth Charge Rematch!", one more daily try a level. */
const TRIES_SQUARE = 147;
/** "Risky Strategy", percent for each revealed tile. */
const COMBO_SQUARE = 146;
/** "Minehead Copium", saves from a Depth Charge. */
const SAVES_SQUARE = 166;
const UPGRADES = 29;
/** The Menagerie boost that gives a Minehead Doubler a level. */
const DOUBLER_BOOST = 8;
const DOUBLER_COMPANION = 149;
/** The Summereading Shrine among the Buildings. */
const SUMMEREADING_SHRINE = 23;
/** The Sailing artifact that raises base damage. */
const DAMAGE_ARTIFACT = 38;

/** The game's letters (`Number2Letter`) for Super Bit 66 and Emporium 45. */
const SUPER_BIT_66 = "答";
const EMPORIUM_45 = "S";
const LEGEND_TALENT = 40;
const CLOUD_DONE = -1;

/**
 * Reads Minehead from a Save envelope. null when the Save has no readable
 * `Research`; any other field it lacks is null in the answer, never a made-up
 * 0 or "no".
 * @see docs/game-data/minehead.md
 */
export const parseMinehead = (save: unknown): MineheadSave | null => {
  const opened = openSave(save);
  const research = readArray(opened?.root.Research);
  if (!opened || !research) {
    return null;
  }
  const { root, companion } = opened;
  const squares = readArray(research[0]);
  const square = readNumber(squares?.[MINEHEAD_SQUARE]);
  const state = readArray(research[7]);
  const levels = readArray(research[8]);
  const clocks = readRecord(root.TimeAway);
  const spelunk = readArray(root.Spelunk);
  const sushi = readArray(root.Sushi);
  const sushiKinds = Array.isArray(sushi?.[5])
    ? computeUniqueSushi(sushi)
    : null;
  return {
    open: square === null ? null : square >= 1,
    opponentsBeaten: readNumber(state?.[4]),
    mineCurrency: readNumber(state?.[5]),
    bestHit: readNumber(state?.[6]),
    triesLeft: readNumber(state?.[8]),
    square147: readNumber(squares?.[TRIES_SQUARE]),
    gameClock: readNumber(clocks?.GlobalTime),
    secondsToReset: readNumber(clocks?.ShopRestock),
    upgradeLevels: Array.from({ length: UPGRADES }, (_, i) =>
      readNumber(levels?.[i])
    ),
    doubledUpgrades: readIds(spelunk?.[51]),
    doublersOwned: readDoublersOwned(root, companion),
    jellyBosses: readNumber(state?.[9]),
    summereadingLevel: readNumber(readArray(root.Tower)?.[SUMMEREADING_SHRINE]),
    damageArtifact: readNumber(
      readArray(readArray(root.Sailing)?.[3])?.[DAMAGE_ARTIFACT]
    ),
    square146:
      readNumber(squares?.[COMBO_SQUARE]) === null
        ? null
        : readGridBonus(
            root,
            COMBO_SQUARE,
            SQUARES.get(COMBO_SQUARE)!.base,
            // A bonus of every square that the Save lacks counts as 0
            computeGridAllMulti(
              root,
              companion,
              rogBonusQTY(53, sushiKinds ?? 0)
            )
          ),
    square166: readNumber(squares?.[SAVES_SQUARE]),
    sushiKinds,
    depthChargeCuts: readDepthChargeCuts(root, spelunk),
  };
};

const readDepthChargeCuts = (
  root: IdleonRawData,
  spelunk: unknown[] | null
): DepthChargeCuts => ({
  superBit66: hasLetter(readArray(root.Gaming)?.[12], SUPER_BIT_66),
  cloud41: cloudDone(readRecord(root.WeeklyBoss), 41),
  emporium45: hasLetter(
    readArray(readArray(root.Ninja)?.[102])?.[9],
    EMPORIUM_45
  ),
  legendTalent40: readNumber(readArray(spelunk?.[18])?.[LEGEND_TALENT]),
});

/** null when one of the three sources cannot be read. The count of the Sushi
 *  Station's Doublers takes such a source for 0. */
const readDoublersOwned = (
  root: IdleonRawData,
  companion: CompanionRawData | null
): number | null => {
  const boost = readNumber(
    readArray(readArray(root.Menagerie)?.[3])?.[DOUBLER_BOOST]
  );
  const bundles = readRecord(root.BundlesReceived);
  if (
    boost === null ||
    bundles === null ||
    readArray(companion?.l) === null ||
    // It says which companions a pet bonus token turns on
    readArray(root.OptLacc) === null
  ) {
    return null;
  }
  return (
    boost +
    (readNumber(bundles.ban_l) === 1 ? 3 : 0) +
    companionBonus(root, companion, DOUBLER_COMPANION).bonus
  );
};

/** A list of ids, null when one of them cannot be read: the rest would pass for
 *  all there are. */
const readIds = (value: unknown): number[] | null => {
  const ids = readArray(value)?.map(readNumber);
  return ids?.every((id) => id !== null) ? ids : null;
};

/** Whether a letter stands in a list of bonuses bought. The game reads a number
 *  there as text, so a 0 is an empty list. */
const hasLetter = (letters: unknown, letter: string): boolean | null =>
  typeof letters === "string" || typeof letters === "number"
    ? String(letters).includes(letter)
    : null;

/** The game takes a missing entry for a cloud that is not finished. */
const cloudDone = (
  clouds: Record<string, unknown> | null,
  cloud: number
): boolean | null => {
  if (clouds === null) {
    return null;
  }
  const progress = clouds[`d_${cloud}`];
  if (progress === undefined) {
    return false;
  }
  const number = readNumber(progress);
  return number === null ? null : number === CLOUD_DONE;
};
