// What the Script takes from the Save to read and play a Minehead game. The
// screen says neither how large the grid is nor what the upgrades give.

import {
  activeCharacterIndex,
  researchOfCharacters,
} from "../../../../parsers/characters";
import { parseMinehead } from "../../../../parsers/minehead";
import { parseResearch } from "../../../../parsers/research";
import { openSave } from "../../../../parsers/save-values";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { baseDamageFromSave } from "../../../../shared/minehead/base-damage";
import { resetByGameClock } from "../../../../shared/minehead/due";
import { gameKit } from "../../../../shared/minehead/game";
import { upgradesOf } from "../../../../shared/minehead/plan-input";
import {
  depthCharges,
  gridSize,
  type MineheadAccount,
} from "../../../../shared/minehead/rules";
import { OPPONENTS } from "../../../../shared/minehead/tables";
import { squareBonus } from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import type { MineheadSave } from "../../../../types/minehead";
import type { ResearchData } from "../../../../types/research";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { SaveSnapshot } from "../../../save/save-holder";
import type { SavedForBuys } from "./buy";
import type { GameSetup } from "./game-screen";

export type MineheadAccountNow = {
  /** The next Opponent by its index; null when the Save does not say. */
  opponent: number | null;
  /** Against an Opponent. A cut that cannot be told counts as not there: one
   *  Depth Charge too many only makes the play more careful. */
  setup: (opponent: number) => GameSetup;
  /** null when the Save lacks a part of it. */
  baseDamage: number | null;
  /** What could not be told, for the log. With the first one unknown a Hit off
   *  the rules proves nothing about them. */
  assumed: { combo: boolean; square166: boolean; cuts: boolean };
};

/** With what only a Run that starts games asks for. */
export type MineheadSavedNow = MineheadAccountNow & {
  /** Whether Minehead is; null when the Save does not say. */
  open: boolean | null;
  isAllBeaten: boolean;
  triesLeft: number | null;
  /** What the levels give, to work a measured number out for other levels. */
  upgrades: MineheadAccount;
  /** The game's clock when it wrote the Save, in seconds. */
  saveClock: number | null;
  /** The next daily reset by the game's clock, in ms. */
  reset: number | null;
};

const RISKY_STRATEGY = 146;
const COPIUM = 166;
const DAMAGIO = 167;

/** A Grid square's bonus, and whether every part of it is known. */
const bonusOf = (
  research: ResearchData,
  square: number
): { value: number; isSure: boolean } => {
  const account = savedAccountOf(research)?.account ?? research;
  const { value, missing } = squareBonus(account, square);
  return {
    value,
    isSure: missing.length === 0 || research.squares[square]?.level === 0,
  };
};

const sureCuts = (save: MineheadSave) => {
  const { superBit66, cloud41, emporium45, legendTalent40 } =
    save.depthChargeCuts;
  return {
    superBit66: superBit66 ?? false,
    cloud41: cloud41 ?? false,
    emporium45: emporium45 ?? false,
    legendTalent40: legendTalent40 ?? 0,
  };
};

/** The levels after buys that the Save may not show yet; null for none. */
export type LevelsAhead = readonly (number | null)[] | null;

/** Minehead by a Save, with the levels that were bought since: none is ever
 *  taken away. */
const mineheadOf = (
  { save }: SaveSnapshot,
  ahead: LevelsAhead
): MineheadSave | null => {
  const minehead = parseMinehead(save);
  return minehead === null || ahead === null
    ? minehead
    : {
        ...minehead,
        upgradeLevels: minehead.upgradeLevels.map((level, i) =>
          level === null ? null : Math.max(level, ahead[i] ?? 0)
        ),
      };
};

/** A few milliseconds' work; or why the Save is not enough. */
export const accountNow = (
  snapshot: SaveSnapshot | null,
  ahead: LevelsAhead = null
): MineheadSavedNow | string => {
  if (snapshot === null) {
    return "there is no Save yet, sign in to sync one";
  }
  const save = mineheadOf(snapshot, ahead);
  const research = parseResearch(snapshot.save);
  if (save === null || research === null) {
    return "the Save holds no Minehead";
  }
  const grid = gridSize(save);
  const combo = bonusOf(research, RISKY_STRATEGY);
  const square166 = research.squares[COPIUM]?.level ?? null;
  const cuts = sureCuts(save);
  const kit = gameKit(save, {
    depthCharges: 1,
    square146: combo.value,
    // Taken as there when it cannot be told: then no silent tile is clicked
    // twice
    square166: square166 ?? 1,
  });
  if (grid === null || kit === null) {
    return "the Save does not say every Minehead upgrade, so the game cannot be read";
  }
  const damagio = bonusOf(research, DAMAGIO);
  const { opponentsBeaten } = save;
  return {
    opponent:
      opponentsBeaten === null
        ? null
        : Math.min(opponentsBeaten, OPPONENTS.length - 1),
    setup: (opponent) => ({
      grid,
      kit: { ...kit, depthCharges: depthCharges(opponent, cuts)! },
    }),
    baseDamage: baseDamageFromSave(save, damagio.isSure ? damagio.value : null),
    assumed: {
      combo: !combo.isSure,
      square166: square166 === null,
      cuts: Object.values(save.depthChargeCuts).includes(null),
    },
    open: save.open,
    isAllBeaten:
      opponentsBeaten !== null && opponentsBeaten >= OPPONENTS.length,
    triesLeft: save.triesLeft,
    upgrades: upgradesOf(save),
    saveClock: save.gameClock,
    reset: resetByGameClock(save),
  };
};

/** The character in play and where it is by a Save, or why it is not known. */
export const savedOf = ({
  save,
}: SaveSnapshot): { character: number; whereabouts: Whereabouts } | string => {
  const root = openSave(save)?.root;
  const character = root ? activeCharacterIndex(root) : null;
  const whereabouts = parseWhereabouts(save);
  return character === null || whereabouts === null
    ? "the Save does not say which character is active, or where"
    : { character, whereabouts };
};

/** What buying needs of a Save, or why it is not enough. */
export const savedForBuys = (
  snapshot: SaveSnapshot,
  ahead: LevelsAhead = null
): SavedForBuys | string => {
  const minehead = mineheadOf(snapshot, ahead);
  if (minehead === null) {
    return "the Save holds no Minehead";
  }
  const saved = savedOf(snapshot);
  return typeof saved === "string" ? saved : { minehead, ...saved };
};

/** What Minehead Auto needs of a Save. */
export type SavedForAuto = SavedForBuys & {
  /** Of the character in play: it opens the Minehead upgrades. */
  researchLevel: number | null;
};

/** With what was bought since, and the Mine Currency that left; or why it is
 *  not enough. */
export const savedForAuto = (
  snapshot: SaveSnapshot,
  ahead: LevelsAhead,
  currencyAhead: number | null
): SavedForAuto | string => {
  const saved = savedForBuys(snapshot, ahead);
  const root = openSave(snapshot.save)?.root;
  if (typeof saved === "string" || !root) {
    return typeof saved === "string" ? saved : "the Save holds no Minehead";
  }
  const { minehead, character } = saved;
  return {
    ...saved,
    minehead: {
      ...minehead,
      mineCurrency: currencyAhead ?? minehead.mineCurrency,
    },
    researchLevel:
      researchOfCharacters(root).find((one) => one.character === character)
        ?.level ?? null,
  };
};
