// What the Script takes from the Save to read and play a Minehead game. The
// screen says neither how large the grid is nor what the upgrades give.

import { parseMinehead } from "../../../../parsers/minehead";
import { parseResearch } from "../../../../parsers/research";
import { baseDamageFromSave } from "../../../../shared/minehead/base-damage";
import { gameKit } from "../../../../shared/minehead/game";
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
import type { SaveSnapshot } from "../../../save/save-holder";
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

/** A few milliseconds' work; or why the Save is not enough. */
export const accountNow = (
  snapshot: SaveSnapshot | null
): MineheadSavedNow | string => {
  if (snapshot === null) {
    return "there is no Save yet, sign in to sync one";
  }
  const save = parseMinehead(snapshot.save);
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
    upgrades: {
      upgradeLevels: save.upgradeLevels,
      doubledUpgrades: save.doubledUpgrades,
      bestHit: save.bestHit,
      jellyBosses: save.jellyBosses,
      summereadingLevel: save.summereadingLevel,
    },
    saveClock: save.gameClock,
  };
};
