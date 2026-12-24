// Buying on the open Upgrades tab (#570): the levels of a list, in its order
// and one at a time.
//
// A level cannot be given back, so its button is clicked only right after its
// row said the planned name, level and cost, and the button itself that the
// Minehead Doubler switch is off. After a click the level must read one more. The game
// can lose a click: it is sent again only while the whole row still reads as
// before (ADR 0070). Anything else on the screen ends the buying.

import { UPGRADE, UPGRADES } from "@/shared/minehead/tables";
import type { MineheadBuy } from "@/types/scripts";
import { reachState } from "../../_shared/reach-state";
import type { EndDeps } from "./game-end";
import type { ShownNumber } from "./shown-number";
import {
  buyPoint,
  LAST_FIRST,
  readButtons,
  readFirst,
  readHeader,
  readRow,
  ROWS,
  type RowButton,
  scrollPoint,
  type TabHeader,
  type UpgradeRow,
  UPGRADES_TAB,
} from "./upgrades-tab";

/** Longer than 30 of the game's frames would buy level after level. */
const HOLD_MS = 50;
/** How long a level gets to show, and how often it is clicked for. */
const SHOWS_MS = 1500;
const BUY_CLICKS = 3;
const POLL_MS = 100;
const HEADER_READS = 3;
/** The game pays Mine Currency while its shop is open. When it does is not
 *  known, so what comes in this long is allowed on top. */
const PAID_AHEAD_MS = 10 * 60_000;
const HOUR_MS = 3_600_000;

const nameOf = (upgrade: number): string =>
  UPGRADES[upgrade]?.name ?? `upgrade ${upgrade}`;

export const buyText = ({ upgrade, level }: MineheadBuy): string =>
  `${nameOf(upgrade)} to ${level}`;

export const amount = (currency: number): string =>
  Math.ceil(currency).toLocaleString("en-US");

/** The game rounds up to three digits, or down to a whole one below 1,000. */
const isShownAs = (value: number, shown: ShownNumber): boolean =>
  Math.abs(value - shown.value) <= shown.step;

const rowText = ({
  upgrade,
  level,
  cap,
  have,
  cost,
  button,
}: UpgradeRow): string => {
  const buttonText: Record<RowButton, string> = {
    lit: "a lit button",
    dull: "a grey button",
    switch: "the button of the Minehead Doubler switch",
  };
  return [
    upgrade === null ? "a name that does not read" : nameOf(upgrade),
    level === null
      ? "a level that does not read"
      : level === "max"
        ? "MAX LV"
        : `level ${level}${cap === null ? "" : ` of ${cap}`}`,
    cost === null ? "no cost" : `a cost of ${amount(cost.value)}`,
    have === null ? "no Mine Currency" : `${amount(have.value)} owned`,
    button === null ? "no button" : buttonText[button],
  ].join(", ");
};

/** What the row says of the next level, beside what the rules make of it. */
const nextText = ({ upgrade, cost }: MineheadBuy, row: UpgradeRow): string => {
  if (row.cost === null) {
    return "";
  }
  const shown = `, and the next level costs ${amount(row.cost.value)}`;
  // This one makes its own next level cheaper as well
  return upgrade === UPGRADE.elCheapoUpgrado
    ? shown
    : `${shown}, predicted ${amount(cost * UPGRADES[upgrade]!.growth)}`;
};

/** The level a row shows; the last one when it is maxed. */
const levelOf = ({ upgrade, level }: UpgradeRow): number | null =>
  level === "max"
    ? upgrade === null
      ? null
      : (UPGRADES[upgrade]?.cap ?? null)
    : level;

const isAtLevel = (step: MineheadBuy, row: UpgradeRow): boolean =>
  row.upgrade === step.upgrade && levelOf(row) === step.level;

export type ShopDeps = EndDeps & {
  /** Right before the first click on each level, with the levels the screen has
   *  shown so far by upgrade; throws when it may not be bought. */
  beforeBuy: (levels: ReadonlyMap<number, number>) => void;
};

export type Shop = {
  bought: () => readonly MineheadBuy[];
  /** Whether a level was clicked for and nothing shows what came of it. */
  isUnsettled: () => boolean;
  /** Buys the list in its order. `onDamage` is told the base damage on the
   *  screen before and after; null when it does not read. */
  buy: (
    list: readonly MineheadBuy[],
    onDamage: (before: number | null, after: number | null) => void
  ) => Promise<void>;
};

/** Buys on the open Minehead screen, whatever tab is in front. */
export const createShop = (deps: ShopDeps): Shop => {
  const { game, log, wait, now } = deps;
  const bought: MineheadBuy[] = [];
  /** A level that was clicked for, while nothing shows what came of it. */
  let unsettled: MineheadBuy | null = null;
  let header: TabHeader | null = null;
  /** By upgrade, as the screen last showed them. */
  const levels = new Map<number, number>();
  /** The Mine Currency when it was first read, and what went since. */
  let purse: { start: ShownNumber; at: number; spent: number } | null = null;

  // ── Getting to a row ─────────────────────────────────────────────────────

  const showTab = async (): Promise<void> => {
    const { answer } = await reachState(deps, {
      read: async () =>
        (await readHeader(game)) === null ? "another tab" : "upgrades",
      isThere: (state) => state === "upgrades",
      click: UPGRADES_TAB,
      options: { holdTime: 80 },
    });
    if (answer !== "there") {
      throw new Error("the Upgrades tab did not come to the front");
    }
    for (let reads = 0; reads < HEADER_READS; reads++) {
      header = await readHeader(game);
      if (header !== null && header.currencyPerHour !== null) {
        return;
      }
      await wait(POLL_MS);
    }
    log(
      "warn",
      "the Mine Currency per hour does not read: a buy that costs nothing would not be seen"
    );
  };

  /** Throws when the switch is on; false when no button tells. */
  const isSwitchOff = async (): Promise<boolean> => {
    const buttons = await readButtons(game);
    if (buttons.includes("switch")) {
      throw new Error(
        "the Minehead Doubler switch is on, so a click on an upgrade would place a Minehead Doubler: turn it off in the game"
      );
    }
    return buttons.some((button) => button !== null);
  };

  /** Scrolls until an upgrade is in view; the row it is in. */
  const showUpgrade = async (upgrade: number): Promise<number> => {
    const first = await readFirst(game);
    if (first !== null && upgrade >= first && upgrade < first + ROWS) {
      return upgrade - first;
    }
    const wanted = Math.min(upgrade, LAST_FIRST);
    const { answer, state } = await reachState(deps, {
      read: () => readFirst(game),
      isThere: (at) => at === wanted,
      click: scrollPoint(wanted),
      options: { holdTime: 80 },
    });
    if (answer !== "there") {
      throw new Error(
        `the list did not scroll to ${nameOf(upgrade)}: ${state === null ? "no row reads" : `its first row is ${nameOf(state)}`}`
      );
    }
    return upgrade - wanted;
  };

  /** A row once all of it reads, or as it is when that takes too long. */
  const settledRow = async (row: number): Promise<UpgradeRow> => {
    const deadline = now() + SHOWS_MS;
    for (;;) {
      const isLast = now() >= deadline;
      const seen = await readRow(game, row);
      const isWhole =
        seen.upgrade !== null &&
        seen.button !== null &&
        (seen.level === "max" ||
          (seen.level !== null && seen.cost !== null && seen.have !== null));
      if (isWhole || isLast) {
        return seen;
      }
      await wait(POLL_MS);
    }
  };

  // ── The Mine Currency ────────────────────────────────────────────────────

  /** Holds what the row shows against what the costs leave. */
  const checkPurse = (have: ShownNumber): void => {
    if (purse === null) {
      purse = { start: have, at: now(), spent: 0 };
      return;
    }
    const { start, at, spent } = purse;
    const left = start.value - spent;
    const step = start.step + have.step;
    const currencyPerHour = header?.currencyPerHour ?? null;
    const paid =
      currencyPerHour === null
        ? Number.POSITIVE_INFINITY
        : (currencyPerHour * (now() - at + PAID_AHEAD_MS)) / HOUR_MS;
    if (have.value < left - step || have.value > left + step + paid) {
      throw new Error(
        `buying stops: ${amount(have.value)} Mine Currency is left on the screen, and the costs leave ${amount(left)}`
      );
    }
  };

  // ── The buys ─────────────────────────────────────────────────────────────

  /** Why a row is not the one planned; null when it is. */
  const misfit = (step: MineheadBuy, row: UpgradeRow): string | null => {
    const { cap } = UPGRADES[step.upgrade]!;
    return row.upgrade !== step.upgrade
      ? "is another upgrade"
      : row.level !== step.level - 1
        ? "is not one level below"
        : row.cap !== cap
          ? "has another last level"
          : row.cost === null || !isShownAs(step.cost, row.cost)
            ? "has another cost"
            : null;
  };

  const buyLevel = async (step: MineheadBuy, row: number): Promise<void> => {
    /** The last row read: a state is only a word. */
    let seen: UpgradeRow | null = null;
    unsettled = step;
    const { answer, clicks } = await reachState(deps, {
      read: async () => {
        seen = await readRow(game, row);
        return isAtLevel(step, seen)
          ? "bought"
          : misfit(step, seen) === null && seen.button === "lit"
            ? "for sale"
            : null;
      },
      isThere: (state) => state === "bought",
      from: "for sale",
      click: buyPoint(row),
      options: { holdTime: HOLD_MS },
      showsMs: SHOWS_MS,
      maxClicks: BUY_CLICKS,
    });
    if (clicks > 1 || answer === "unchanged") {
      // A click that seemed lost may only be late, and buys a level too
      await wait(SHOWS_MS);
      seen = await readRow(game, row);
    }
    const isBought = seen !== null && isAtLevel(step, seen);
    if (clicks > 0 && (answer === "there" || isBought)) {
      unsettled = null;
      bought.push(step);
      purse!.spent += step.cost;
      return;
    }
    const isUntouched = seen !== null && misfit(step, seen) === null;
    if (clicks === 0 || (answer === "unchanged" && isUntouched)) {
      unsettled = null;
    }
    throw new Error(
      answer === "unchanged" && isUntouched
        ? `buying stops: the game took none of ${clicks} clicks for ${buyText(step)}`
        : `buying stops: ${clicks === 0 ? "before" : "after"} the click for ${buyText(step)} the row shows ${seen === null ? "nothing" : rowText(seen)}`
    );
  };

  /** Checks what the row shows once a level is bought. */
  const checkAfter = async (step: MineheadBuy, row: number): Promise<void> => {
    const after = await settledRow(row);
    if (!isAtLevel(step, after)) {
      throw new Error(
        `buying stops: ${buyText(step)} was bought, and then the row shows ${rowText(after)}`
      );
    }
    log(
      "info",
      `bought ${buyText(step)} for ${amount(step.cost)}${after.have === null ? "" : `: ${amount(after.have.value)} Mine Currency left`}${nextText(step, after)}`
    );
    if (after.have !== null) {
      checkPurse(after.have);
    }
  };

  /** false when the Mine Currency is over. */
  const buyStep = async (step: MineheadBuy): Promise<boolean> => {
    const row = await showUpgrade(step.upgrade);
    const seen = await settledRow(row);
    const level = levelOf(seen);
    if (seen.upgrade === step.upgrade && level !== null) {
      levels.set(step.upgrade, level);
    }
    if (
      seen.upgrade === step.upgrade &&
      level !== null &&
      level >= step.level
    ) {
      log("info", `${buyText(step)} is bought already: it is at ${level}`);
      return true;
    }
    const why = misfit(step, seen);
    if (why !== null) {
      throw new Error(
        `buying stops: the row for ${buyText(step)} at ${amount(step.cost)} ${why}: it shows ${rowText(seen)}`
      );
    }
    if (seen.button === null || seen.button === "switch") {
      throw new Error(
        `buying stops: whether the Minehead Doubler switch is off cannot be told, as the row for ${buyText(step)} shows ${rowText(seen)}`
      );
    }
    if (seen.have === null) {
      throw new Error(
        `buying stops: the Mine Currency left does not read in the row for ${buyText(step)}`
      );
    }
    checkPurse(seen.have);
    if (seen.button === "dull") {
      if (seen.have.value - seen.have.step >= step.cost) {
        throw new Error(
          `buying stops: ${buyText(step)} is not for sale: the row shows ${rowText(seen)}`
        );
      }
      log(
        "info",
        `${buyText(step)} costs ${amount(step.cost)}, and ${amount(seen.have.value)} Mine Currency is left`
      );
      return false;
    }
    deps.beforeBuy(levels);
    await buyLevel(step, row);
    await checkAfter(step, row);
    return true;
  };

  return {
    bought: () => bought,
    isUnsettled: () => unsettled !== null,
    buy: async (list, onDamage) => {
      try {
        await showTab();
        if (!(await isSwitchOff())) {
          // Rows that Research has not opened have no button
          await showUpgrade(list[0]!.upgrade);
          if (!(await isSwitchOff())) {
            throw new Error(
              "whether the Minehead Doubler switch is off cannot be told: no row shows a button"
            );
          }
        }
        for (const step of list) {
          if (!(await buyStep(step))) {
            break;
          }
        }
        onDamage(
          header?.baseDamage ?? null,
          (await readHeader(game))?.baseDamage ?? null
        );
      } finally {
        if (unsettled !== null) {
          log(
            "warn",
            `whether ${buyText(unsettled)} was bought is not known: its button may have been clicked, and the screen did not say`
          );
        }
        log(
          "info",
          `bought ${bought.length} of the ${list.length} levels on the list${bought.length === 0 ? "" : `, for ${amount(bought.reduce((sum, { cost }) => sum + cost, 0))} Mine Currency: ${bought.map(buyText).join(", ")}`}`
        );
      }
    },
  };
};
