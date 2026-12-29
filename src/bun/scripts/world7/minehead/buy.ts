// The `buy` mode (#570): spends Mine Currency on the levels of the list the
// page showed when its button was pressed, and on nothing else. The list is the
// plan's (ADR 0073); this file orders and adds nothing. A game that stands is
// finished first. The character stays in the town (ADR 0111).

import { upgradesOf } from "@/shared/minehead/plan-input";
import {
  ASSUMED_SERVER_VALUES,
  baseDamageWith,
  fittingServerCost,
  sushiDiscount,
} from "@/shared/minehead/rules";
import { UPGRADES } from "@/shared/minehead/tables";
import { openWorlds } from "@/shared/world-map/reach";
import type { MineheadSave } from "@/types/minehead";
import type { MineheadBuy } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { type AwayDeps, endsHere, goAway } from "../../_shared/away/go-away";
import { amount, createShop, type Shop } from "./buy-shop";
import { closeScreen, type EndDeps, openScreen } from "./game-end";
import type { MineheadMemory } from "./minehead-memory";
import { rangeOf } from "./shown-number";
import type { UpgradesTab } from "./tab-numbers";
import type { UntouchedStore } from "./untouched-upgrades";

/** What buying needs of a Save. */
export type SavedForBuys = {
  minehead: MineheadSave;
  character: number;
  whereabouts: Whereabouts;
};

export type BuyDeps = AwayDeps &
  EndDeps & {
    save: RunSave;
    /** Or why the Save is not enough. */
    savedOf: (snapshot: SaveSnapshot) => SavedForBuys | string;
    memory: Pick<
      MineheadMemory,
      "buyingStoppedAt" | "levelsBought" | "measured" | "measure"
    >;
    untouched: Pick<UntouchedStore, "keep" | "drop">;
    /** Plays a game that stands to its end. */
    finish: () => Promise<void>;
    /** Waits for a Save of a restarted game; false when none came. */
    hasNewSave: () => Promise<boolean>;
    keepFrame: (why: string) => Promise<void>;
  };

/** The Minehead screen is opened in the town of this world. */
const MINEHEAD_WORLD = 7;

/** Why a list is none the plan could have made; null when it may be one. Each
 *  level of an upgrade follows the one before it. */
const listProblem = (list: readonly MineheadBuy[]): string | null => {
  const levels = new Map<number, number>();
  for (const { upgrade, level, cost } of list) {
    const info = UPGRADES[upgrade];
    if (info === undefined) {
      return `upgrade ${upgrade} is none this app knows`;
    }
    const before = levels.get(upgrade);
    if (
      !Number.isInteger(level) ||
      level < 1 ||
      level > (info.cap ?? Number.POSITIVE_INFINITY) ||
      (before !== undefined && level !== before + 1)
    ) {
      return `level ${level} of ${info.name} does not follow`;
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      return `${info.name} to ${level} has no cost`;
    }
    levels.set(upgrade, level);
  }
  return null;
};

/** The Save's levels with those that were bought. */
const withBought = (
  minehead: MineheadSave,
  bought: readonly MineheadBuy[]
): MineheadSave => {
  const upgradeLevels = [...minehead.upgradeLevels];
  for (const { upgrade, level } of bought) {
    upgradeLevels[upgrade] = level;
  }
  return { ...minehead, upgradeLevels };
};

type BuyingDeps = Pick<BuyDeps, "memory" | "untouched" | "keepFrame"> & EndDeps;

export type Buying = Pick<Shop, "bought" | "isUnsettled"> & {
  /** Buys the list in its order and keeps what the tab showed, however it
   *  ends. */
  buy: (list: readonly MineheadBuy[]) => Promise<void>;
};

/**
 * Buys on the open Minehead screen, and leaves it open.
 * @param saved - Minehead by the Save, asked again as it may get newer.
 */
export const createBuying = (
  deps: BuyingDeps,
  { character, saved }: { character: number; saved: () => MineheadSave }
): Buying => {
  const { log, memory, untouched, now } = deps;
  /** By upgrade, as the screen showed them before this Run bought one. */
  const startLevels = new Map<number, number>();
  /** The account before the first buy: the screen is newer than the Save. */
  const atStart = (): MineheadSave => {
    const minehead = saved();
    return {
      ...minehead,
      upgradeLevels: minehead.upgradeLevels.map(
        (level, i) => startLevels.get(i) ?? level
      ),
    };
  };
  const isNow = (): MineheadSave => withBought(atStart(), shop.bought());
  const tabs: UpgradesTab[] = [];
  let serverCost: number | null = null;
  let isFirstEver = false;
  const shop = createShop({
    ...deps,
    beforeBuy: () => {
      const { upgradeLevels, doubledUpgrades } = atStart();
      const kept = untouched.keep({
        upgradeLevels,
        doubledUpgrades,
        at: now(),
      });
      if (kept === "kept") {
        isFirstEver = true;
        log("info", "kept the Untouched upgrades: this is the first buy ever");
      }
    },
    onTab: (tab) => void tabs.push(tab),
    onRow: ({ upgrade, level, cost }) => {
      if (!startLevels.has(upgrade)) {
        startLevels.set(upgrade, level);
      }
      if (cost === null) {
        return;
      }
      const account = isNow();
      const held = serverCost ?? memory.measured()?.serverCost ?? null;
      const fits = fittingServerCost(
        upgrade,
        rangeOf(cost),
        account,
        sushiDiscount(account.sushiKinds),
        held
      );
      if (fits !== null) {
        serverCost = fits;
        if (fits !== (held ?? ASSUMED_SERVER_VALUES.cost)) {
          log("info", `the costs on the screen fit a server value of ${fits}`);
        }
      }
    },
  });

  /** Keeps what the tab showed, for the plans after this one. */
  const measure = (): void => {
    const seenAt = now();
    const { upgradeLevels } = saved();
    const levels = isNow().upgradeLevels;
    if (levels.some((level, i) => level !== upgradeLevels[i])) {
      memory.levelsBought({
        levels,
        currency: shop.left(),
        seenAt,
        saveClock: saved().gameClock,
      });
    }
    const [before, after] = tabs;
    // Only the second read is from after the buys
    const [tab, account] =
      after !== undefined && after.baseDamage !== null
        ? [after, isNow()]
        : [before, atStart()];
    if (tab !== undefined && tab.baseDamage !== null) {
      memory.measure({
        seenAt,
        character,
        baseDamage: tab.baseDamage,
        currencyPerHour: tab.currencyPerHour,
        serverHp: null,
        serverCost,
        account: upgradesOf(account),
      });
      return;
    }
    const held = memory.measured();
    if (held?.character === character) {
      memory.measure({ ...held, serverCost });
    }
  };

  /** For the live check: what the rules make of the damage that was shown. */
  const sayDamage = (): void => {
    const [before, after] = tabs.map(({ baseDamage }) => baseDamage);
    if (before == null || after == null || shop.bought().length === 0) {
      return;
    }
    const predicted = baseDamageWith(before, atStart(), isNow());
    log(
      "info",
      `base damage ${amount(before)} became ${amount(after)}${predicted === null ? "" : `, predicted ${Math.round(predicted).toLocaleString("en-US")}`}`
    );
  };

  return {
    bought: shop.bought,
    isUnsettled: shop.isUnsettled,
    buy: async (list) => {
      try {
        await shop.buy(list);
        sayDamage();
      } catch (error) {
        if (!endsHere(error)) {
          await deps.keepFrame("buy-stopped");
        }
        throw error;
      } finally {
        measure();
        if (isFirstEver && shop.bought().length === 0 && !shop.isUnsettled()) {
          untouched.drop();
        }
      }
    },
  };
};

export const runMineheadBuys = async (
  deps: BuyDeps,
  list: readonly MineheadBuy[]
): Promise<void> => {
  const { log, save, savedOf, memory } = deps;
  const problem = Array.isArray(list) ? listProblem(list) : "it is no list";
  if (problem !== null) {
    throw new Error(`nothing bought: the list is not valid, ${problem}`);
  }

  // Neither a panel nor a trip works in a game
  await deps.finish();
  if (!(await deps.hasNewSave())) {
    return;
  }

  const first = save.latest();
  const start =
    first === null ? "no Save yet, sign in to sync one" : savedOf(first);
  if (first === null || typeof start === "string") {
    log("warn", `nothing bought: ${String(start)}`);
    return;
  }
  const isBought = ({ upgrade, level }: MineheadBuy): boolean =>
    (start.minehead.upgradeLevels[upgrade] ?? 0) >= level;
  /** Why nothing is to be bought; null when something is. */
  const nothingToDo = (): string | null => {
    // Asked after the game, which may have been the one that did not fit
    if (memory.buyingStoppedAt() !== null) {
      return "buying is stopped, because the Hits of a game did not fit the rules";
    }
    if (list.length === 0) {
      return "the list is empty";
    }
    if (list.every(isBought)) {
      return "every level on the list is bought already";
    }
    return openWorlds(start.whereabouts) < MINEHEAD_WORLD
      ? "World 7 is not open to the active character"
      : null;
  };
  const reason = nothingToDo();
  if (reason !== null) {
    log("info", `nothing bought: ${reason}`);
    return;
  }

  await goAway(deps, { whereabouts: start.whereabouts }, async (away) => {
    await away.goToTown();
    const why = await openScreen(deps, true);
    if (why !== null) {
      throw new Error(why);
    }
    await createBuying(deps, {
      character: start.character,
      saved: () => start.minehead,
    }).buy(list);
    await closeScreen(deps);
  });
};
