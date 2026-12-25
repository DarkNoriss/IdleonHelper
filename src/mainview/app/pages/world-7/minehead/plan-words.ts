// The Minehead plan in words. Its chances and gains are modelled: they come
// from simulated games.
import { notateNumber } from "@/lib/notateNumber";
import type {
  BuyPlan,
  BuyReason,
  PlannedBuy,
  SavingUp,
} from "@/shared/minehead/buy-plan";
import type { LaterBuy } from "@/shared/minehead/buys-ahead";
import type { ChanceToWin } from "@/shared/minehead/play-rule";
import { UPGRADES } from "@/shared/minehead/tables";
import type { MineheadGlance } from "./glance";
import type { Part } from "./plan-keeper";

export const PLANNING = "planning…";
export const NOT_MEASURED = "not measured yet";
export const NO_BASE_DAMAGE =
  "the app reads your base damage in the game when it plays";

/** Why a part of the plan is not there. */
export const partText = (kind: Exclude<Part<unknown>["kind"], "ready">) =>
  ({
    planning: PLANNING,
    notMeasured: `${NOT_MEASURED}: ${NO_BASE_DAMAGE}`,
    unavailable:
      "This cannot be planned: the part of the app that works it out did not start",
    failed: "This could not be planned",
  })[kind];

export const upgradeText = (upgrade: number): string => UPGRADES[upgrade]!.name;

const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/** A share that something adds, "+52%". */
export const moreText = (share: number): string => {
  const percent = 100 * share;
  if (percent < 0.1) {
    return "under +0.1%";
  }
  return `+${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
};

/** A chance from simulated games: never quite 0 nor 100%. */
export const chanceText = (chance: number): string => {
  const percent = 100 * chance;
  if (percent < 0.1) {
    return "under 0.1%";
  }
  if (percent > 99) {
    return "over 99%";
  }
  return `${percent < 1 ? percent.toFixed(1) : Math.round(percent)}%`;
};

/** The Mine Currency per hour is that of a running game, and so is this. */
export const hoursText = (hours: number): string => {
  if (hours < 1) {
    return "less than an hour";
  }
  return hours < 48
    ? `about ${count(Math.round(hours), "hour")}`
    : `about ${count(Math.round(hours / 24), "day")}`;
};
export const GAME_OPEN = "with the game open";

export const reasonText = (why: BuyReason): string => {
  switch (why.kind) {
    case "strength":
      return `${moreText(why.gain)} Strength`;
    case "meanwhile":
      return `${moreText(why.gain)} Strength, cheap enough to buy while saving up for ${upgradeText(why.savingFor)}`;
    case "currency":
      return `brings back ${why.timesBack.toFixed(1)} times its cost in 30 days`;
    case "cheaper":
      return `saves ${why.timesBack.toFixed(1)} times its cost in 30 days`;
  }
};

/** Why it goes before the others. */
const firstText = (why: BuyReason): string =>
  why.kind === "strength"
    ? `${reasonText(why)}, the most for its cost`
    : reasonText(why);

export type UpgradeBuys = {
  upgrade: number;
  from: number;
  to: number;
  cost: number;
  /** Of its first level. */
  why: BuyReason;
};

/** The levels by upgrade, in the order of each one's first buy. */
export const byUpgrade = (buys: readonly PlannedBuy[]): UpgradeBuys[] => {
  const rows = new Map<number, UpgradeBuys>();
  for (const { upgrade, level, cost, why } of buys) {
    const row = rows.get(upgrade);
    rows.set(
      upgrade,
      row === undefined
        ? { upgrade, from: level - 1, to: level, cost, why }
        : { ...row, to: level, cost: row.cost + cost }
    );
  }
  return [...rows.values()];
};

/** What the plan saves up for: how much is missing, and how long that takes
 *  when it is known. */
export const savingText = ({ upgrade, level, short, hours }: SavingUp) =>
  [
    `saving up for ${upgradeText(upgrade)} ${level}`,
    `${Math.ceil(short).toLocaleString("en-US")} Mine Currency short`,
    ...(hours === null ? [] : [`${hoursText(hours)} ${GAME_OPEN}`]),
  ].join(", ");

export const NO_RATE =
  "How long is not known: the app reads your Mine Currency per hour in the game when it plays, or learns it from two Saves with nothing bought between them";
export const NO_CURRENCY_BUYS =
  "Upgrades that bring Mine Currency or lower costs are left out until your Mine Currency per hour is known";

const capital = (words: string): string =>
  words.charAt(0).toUpperCase() + words.slice(1);

export type RowText = {
  now: string;
  more: string;
  /** What it gives and what for. */
  gain?: [string, string];
};

const buyPlanText = ({ buys, savingFor, strength }: BuyPlan): RowText => {
  const [first] = buys;
  const saving = savingFor === null ? "" : savingText(savingFor);
  if (first === undefined) {
    return {
      now: "Nothing to buy now",
      more:
        saving === ""
          ? "every open Minehead upgrade is at its highest level or more than 7 days away"
          : capital(saving),
    };
  }
  const upgrades = new Set(buys.map(({ upgrade }) => upgrade)).size;
  const spent = buys.reduce((sum, { cost }) => sum + cost, 0);
  const next = `first ${upgradeText(first.upgrade)} ${first.level} for ${notateNumber(first.cost)}: ${firstText(first.why)}`;
  return {
    now: `Buy ${count(buys.length, "level")} of ${count(upgrades, "upgrade")}`,
    more: capital([next, saving].filter((it) => it !== "").join(" · then ")),
    gain: [
      `x${(strength.after / strength.before).toFixed(2)} Strength`,
      `for ${notateNumber(spent)}, modelled`,
    ],
  };
};

export const buyText = (buys: Part<BuyPlan>): RowText => {
  switch (buys.kind) {
    case "ready":
      return buyPlanText(buys.answer);
    case "planning":
      return {
        now: `What to buy: ${PLANNING}`,
        more: "this can take a minute with much Mine Currency to spend",
      };
    default:
      return {
        now: "What to buy is not known",
        more: partText(buys.kind),
      };
  }
};

export const playText = ({ next, triesLeft }: MineheadGlance): string => {
  const against =
    next === null || next === "all-beaten" ? "" : ` against ${next.name}`;
  if (triesLeft === null) {
    return "Daily tries left: unknown";
  }
  return triesLeft <= 0
    ? "No daily try left"
    : `Play ${count(triesLeft, "daily try", "daily tries")}${against}`;
};

export const whenText = ({ hours }: LaterBuy): string => {
  if (hours === null) {
    return "";
  }
  return hours === 0 ? "now" : `in ${hoursText(hours)}`;
};

/** The chance to win at least one of so many games. */
export const chanceIn = ({ chance }: ChanceToWin, games: number): number =>
  1 - (1 - chance) ** games;

/** Days until it is as likely as not that the Opponent has fallen. */
export const fallsText = (after: ChanceToWin, triesADay: number): string => {
  const aDay = chanceIn(after, triesADay);
  if (aDay <= 0) {
    return "not in sight";
  }
  const days = aDay >= 0.5 ? 1 : Math.ceil(Math.log(0.5) / Math.log1p(-aDay));
  return days > 365 ? "not within a year" : `within ${count(days, "day")}`;
};
