// The rows of the Minehead screen's Upgrades tab for the tests: names, levels,
// costs and buttons as the game's code has them (docs/game-data/minehead.md),
// with the scroll bar left to the screen around them.

import { type MineheadAccount, upgradeCost } from "@/shared/minehead/rules";
import { UPGRADES } from "@/shared/minehead/tables";
import type { Hsv, Point, ReadTextRequest } from "../../../../game/game";
import {
  buttonCorner,
  buyPoint,
  LAST_FIRST,
  ROWS,
  scrollPoint,
  UPGRADE_BUTTON,
} from "../upgrades-tab";

/** What becomes of a click on a button: it is lost, or lands this much later. */
export type BuyFault = "lost" | number;

export type RowsState = {
  /** The upgrade in the first row. */
  first: number;
  levels: number[];
  currency: number;
  switchOn: boolean;
  /** The Research level: rows above it are not open. */
  opened: number;
  /** The upgrades bought, in order. */
  bought: number[];
};

export type RowsOptions = {
  account: MineheadAccount;
  /** By the number of the click on a row's button, from 1. */
  fault?: (click: number) => BuyFault | undefined;
  /** The game's server value in the costs. */
  serverCost?: number;
  /** What each click takes off the currency; the cost by default. */
  takes?: (cost: number) => number;
};

export const rowsState = (
  account: MineheadAccount,
  currency: number
): RowsState => ({
  first: 0,
  levels: account.upgradeLevels.map((level) => level ?? 0),
  currency,
  switchOn: false,
  opened: 21,
  bought: [],
});

/** As the game shortens a number: rounded up to three digits. */
export const shownAs = (value: number): string => {
  if (value < 1000) {
    return String(Math.floor(value));
  }
  const thousands = Math.floor(Math.log10(value) / 3);
  const unit = 1000 ** thousands;
  const step = 10 ** (Math.floor(Math.log10(value)) - 2);
  return `${Number(((Math.ceil(value / step - 1e-9) * step) / unit).toFixed(2))}${["", "K", "M", "B", "T"][thousands]}`;
};

/** @param later - Runs something once so many ms have passed. */
export const createUpgradeRows = (
  options: RowsOptions,
  state: RowsState,
  later: (ms: number, run: () => void) => void
) => {
  const { account } = options;
  let buyClicks = 0;

  const costOf = (upgrade: number): number =>
    upgradeCost(
      upgrade,
      { ...account, upgradeLevels: state.levels },
      50,
      options.serverCost
    )!;
  const isMax = (upgrade: number): boolean =>
    state.levels[upgrade]! >= (UPGRADES[upgrade]!.cap ?? Infinity);
  const canBuy = (upgrade: number): boolean =>
    !isMax(upgrade) && state.currency >= costOf(upgrade);

  const buy = (upgrade: number): void => {
    if (upgrade >= state.opened || state.switchOn || !canBuy(upgrade)) {
      return;
    }
    const cost = costOf(upgrade);
    state.currency -= options.takes?.(cost) ?? cost;
    state.levels[upgrade]!++;
    state.bought.push(upgrade);
  };

  /** Whether a click on the open tab was one on a row's button. */
  const click = ({ x, y }: Point): boolean => {
    if (x >= 599 && x <= 697) {
      const row = Array.from({ length: ROWS }).findIndex(
        (_, n) => Math.abs(y - buyPoint(n).y) <= 20
      );
      if (row >= 0) {
        const upgrade = state.first + row;
        buyClicks++;
        const fault = options.fault?.(buyClicks);
        if (typeof fault === "number") {
          later(fault, () => buy(upgrade));
        } else if (fault === undefined) {
          buy(upgrade);
        }
        return true;
      }
    }
    return false;
  };

  /** Moves the rows when the click is on the scroll bar. */
  const scroll = ({ x, y }: Point): void => {
    if (x === scrollPoint(0).x) {
      const first = Array.from({ length: LAST_FIRST + 1 }).findIndex(
        (_, n) => scrollPoint(n).y === y
      );
      state.first = first < 0 ? state.first : first;
    }
  };

  const text = ({ region: { x, y } }: ReadTextRequest): string => {
    const row = Math.floor((y - 173) / 52);
    const upgrade = state.first + row;
    const info = UPGRADES[upgrade];
    if (info === undefined || upgrade >= state.opened) {
      return "???";
    }
    const from = y - 52 * row;
    if (x === 176) {
      // Two lines of text under each name
      const name = info.name.replaceAll(" ", "").replaceAll("j", "i");
      return from !== 179
        ? "????,?"
        : upgrade === 1
          ? `${name}?Currentmaxisa7?`
          : name;
    }
    const level = state.levels[upgrade]!;
    const cap = info.cap;
    if (from === 184) {
      return isMax(upgrade)
        ? "??"
        : `Lv${level}${cap === null ? "" : `/${cap}`}`.replaceAll("0", "O");
    }
    if (from === 195) {
      return isMax(upgrade) ? "MAXLV" : "??";
    }
    return from === 206 && !isMax(upgrade)
      ? `?${shownAs(state.currency)}${canBuy(upgrade) ? "/" : "?"}${shownAs(costOf(upgrade))}`
      : "";
  };

  const paint = (colours: Map<string, Hsv>): void => {
    for (let row = 0; row < ROWS; row++) {
      const upgrade = state.first + row;
      if (upgrade >= state.opened) {
        continue;
      }
      const picture = state.switchOn
        ? "doubler"
        : canBuy(upgrade)
          ? "lit"
          : "dull";
      UPGRADE_BUTTON.at.forEach(({ x, y }, i) => {
        const corner = buttonCorner(row);
        colours.set(
          `${corner.x + x},${corner.y + y}`,
          UPGRADE_BUTTON.pictures[picture][i]!
        );
      });
    }
  };

  return { click, scroll, text, paint, costOf, buyClicks: () => buyClicks };
};
