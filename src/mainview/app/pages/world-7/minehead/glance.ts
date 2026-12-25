// What the Minehead page shows of a Save (#561), as plain data. The page's
// worker works it out (ADR 0014): it parses the whole Save.
import {
  activeCharacterIndex,
  researchOfCharacters,
} from "@/parsers/characters";
import { parseMinehead } from "@/parsers/minehead";
import { openSave, readNumber } from "@/parsers/save-values";
import { parseWhereabouts } from "@/parsers/whereabouts";
import type { BuyPlanInput } from "@/shared/minehead/buy-plan";
import { type DueSave, dueSaveOf } from "@/shared/minehead/due";
import { planInputOf, upgradesOf } from "@/shared/minehead/plan-input";
import {
  dailyTries,
  depthCharges,
  isMaxed,
  opponentHp,
  upgradeResearchLevel,
} from "@/shared/minehead/rules";
import { OPPONENTS, UPGRADES } from "@/shared/minehead/tables";
import { type HigherLevel, higherLevel } from "@/shared/research/rules";
import type { DepthChargeCuts, MineheadSave } from "@/types/minehead";
import type { ResearchCharacter } from "@/types/research";
import type { SavedCurrency } from "./currency-rate";

export type OpponentGlance = {
  /** From 1, of the 32. */
  place: number;
  name: string;
  /** null when the game gives nothing for it yet. */
  reward: string | null;
  hp: number;
  /** The HP counts with an assumed server value. */
  hpAssumed: boolean;
  /** null while a cut is unknown. */
  depthCharges: number | null;
};

export type UpgradeGlance = {
  name: string;
  level: number | null;
  cap: number | null;
  maxed: boolean | null;
  doubled: boolean | null;
  opensAt: number;
  /** Open to the active character; null when its level is not known. */
  open: boolean | null;
};

export type Planning =
  | {
      kind: "possible";
      input: Omit<BuyPlanInput, "currencyPerHour">;
      /** The next Opponent's. */
      hp: number;
    }
  /** The Save lacks this for a plan, and nothing is planned on a guess. */
  | { kind: "missing"; what: string[] }
  /** No Opponent is left, or Minehead is not open. */
  | { kind: "none" };

export type MineheadGlance = {
  /** When the game wrote the Save by its own clock, ms. */
  savedAt: number | null;
  /** About when unused daily tries are lost, by our clock, ms. */
  resetAt: number | null;
  open: boolean | null;
  higher: HigherLevel | null;
  /** The active character's Research level. */
  level: number | null;
  /** null when the Save does not say how many were beaten. */
  next: OpponentGlance | "all-beaten" | null;
  triesLeft: number | null;
  triesADay: number | null;
  mineCurrency: number | null;
  upgrades: UpgradeGlance[];
  cuts: DepthChargeCuts;
  /** How many Depth Charges Legend talent 40 takes away at its level. */
  legendCut: number | null;
  /** Minehead Doublers that can be placed. */
  doublersLeft: number | null;
  /** What two Saves give the Mine Currency per hour from. */
  currency: SavedCurrency;
  planning: Planning;
  /** For what is due. */
  due: DueSave;
};

const nextOf = ({
  opponentsBeaten,
  depthChargeCuts,
}: MineheadSave): MineheadGlance["next"] => {
  if (opponentsBeaten === null) {
    return null;
  }
  const info = OPPONENTS[opponentsBeaten];
  if (!info) {
    return "all-beaten";
  }
  const hp = opponentHp(opponentsBeaten);
  return {
    place: opponentsBeaten + 1,
    ...info,
    hp,
    hpAssumed: hp !== opponentHp(opponentsBeaten, 1),
    depthCharges: depthCharges(opponentsBeaten, depthChargeCuts),
  };
};

/** The last Opponent's with this cut alone: it has enough of them for every
 *  cut to show. */
const chargesWithTalent = (legendTalent40: number | null): number | null =>
  depthCharges(OPPONENTS.length - 1, {
    superBit66: false,
    cloud41: false,
    emporium45: false,
    legendTalent40,
  });

const legendCutOf = ({ legendTalent40 }: DepthChargeCuts): number | null => {
  const without = chargesWithTalent(0);
  const left = chargesWithTalent(legendTalent40);
  return without === null || left === null ? null : without - left;
};

const planningOf = (
  save: MineheadSave,
  next: MineheadGlance["next"],
  researchLevel: number | null
): Planning => {
  if (save.open === false || next === "all-beaten") {
    return { kind: "none" };
  }
  const plan = planInputOf(
    save,
    next === null ? null : next.place - 1,
    researchLevel
  );
  return plan.kind === "missing" || next === null
    ? { kind: "missing", what: plan.kind === "missing" ? plan.what : [] }
    : { ...plan, hp: next.hp };
};

export const glanceOf = (
  save: MineheadSave,
  characters: readonly ResearchCharacter[],
  active: number | null,
  due: DueSave
): MineheadGlance => {
  const { gameClock, secondsToReset, doubledUpgrades, doublersOwned } = save;
  const next = nextOf(save);
  const level =
    characters.find(({ character }) => character === active)?.level ?? null;
  return {
    savedAt: gameClock === null ? null : gameClock * 1000,
    resetAt:
      gameClock === null || secondsToReset === null
        ? null
        : (gameClock + secondsToReset) * 1000,
    open: save.open,
    higher: higherLevel(characters, level),
    level,
    next,
    triesLeft: save.triesLeft,
    triesADay: dailyTries(save.square147),
    mineCurrency: save.mineCurrency,
    upgrades: UPGRADES.map(({ name, cap }, i) => ({
      name,
      level: save.upgradeLevels[i] ?? null,
      cap,
      maxed: isMaxed(i, save),
      doubled: doubledUpgrades?.includes(i) ?? null,
      opensAt: upgradeResearchLevel(i),
      open: level === null ? null : level >= upgradeResearchLevel(i),
    })),
    cuts: save.depthChargeCuts,
    legendCut: legendCutOf(save.depthChargeCuts),
    doublersLeft:
      doublersOwned === null || doubledUpgrades === null
        ? null
        : Math.max(0, doublersOwned - doubledUpgrades.length),
    currency: {
      clock: gameClock,
      mineCurrency: save.mineCurrency,
      opponentsBeaten: save.opponentsBeaten,
      account: upgradesOf(save),
    },
    planning: planningOf(save, next, level),
    due,
  };
};

/** The glance at a Save's text; null when it holds no Minehead. */
export const readGlance = (rawJson: string): MineheadGlance | null => {
  const envelope = JSON.parse(rawJson) as { lastUpdated?: unknown } | null;
  const save = parseMinehead(envelope);
  const root = openSave(envelope)?.root;
  return save === null || !root
    ? null
    : glanceOf(
        save,
        researchOfCharacters(root),
        activeCharacterIndex(root),
        dueSaveOf(
          save,
          parseWhereabouts(envelope),
          readNumber(envelope?.lastUpdated)
        )
      );
};
