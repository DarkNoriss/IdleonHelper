// The `buy` mode (#570): spends Mine Currency on the levels of the list the
// page showed when its button was pressed, and on nothing else. The list is the
// plan's (ADR 0073); this file orders and adds nothing. A game that stands is
// finished first, and the character comes back to its map (ADR 0055).

import { upgradesOf } from "@/shared/minehead/plan-input";
import {
  ASSUMED_SERVER_VALUES,
  baseDamageWith,
  fittingServerCost,
  sushiDiscount,
} from "@/shared/minehead/rules";
import { UPGRADES } from "@/shared/minehead/tables";
import { openWorlds } from "@/shared/research/trip";
import type { MineheadSave } from "@/types/minehead";
import type { MineheadBuy } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { type AwayDeps, endsHere, goAway } from "../../_shared/away/go-away";
import type { LeftCharacter } from "../../_shared/away/left-character";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { createSaveAge } from "../../_shared/save-age";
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

export type BuyDeps = Omit<AwayDeps, keyof BackFromBefore> &
  EndDeps & {
    save: RunSave;
    /** Or why the Save is not enough. */
    savedOf: (snapshot: SaveSnapshot) => SavedForBuys | string;
    memory: Pick<
      MineheadMemory,
      "buyingStoppedAt" | "levelsBought" | "measured" | "measure"
    >;
    untouched: Pick<UntouchedStore, "keep" | "drop">;
    left: LeftCharacter;
    /** Plays a game that stands to its end. */
    finish: () => Promise<void>;
    /** What a Game restart or a cut-off Run left to do first; null when this
     *  Run ends there. */
    beforeMode: () => Promise<BackFromBefore | null>;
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

/** The newest Save, and the ones that follow for the same character. */
const followSaves = (
  { save, savedOf, now, broughtTo }: BuyDeps & BackFromBefore,
  first: SaveSnapshot,
  start: SavedForBuys
) => {
  const builtAt = createSaveAge();
  /** With the map this Run brought the character to: no Save may show it yet. */
  const placed = (read: SavedForBuys): SavedForBuys =>
    broughtTo === undefined
      ? read
      : {
          ...read,
          whereabouts: { ...read.whereabouts, currentMap: broughtTo },
        };
  let saved = placed(start);
  let from = builtAt(first);
  let since = first.receivedAt;
  return {
    saved: () => saved,
    newer: async (timeoutMs: number): Promise<boolean> => {
      const deadline = now() + timeoutMs;
      while (now() < deadline) {
        const newer = await save.waitForNewer(since, {
          timeoutMs: deadline - now(),
        });
        if (newer === null) {
          return false;
        }
        since = newer.receivedAt;
        const at = builtAt(newer);
        const read = at > from ? savedOf(newer) : "nothing new in it";
        if (typeof read === "string") {
          continue;
        }
        if (read.character !== start.character) {
          throw new Error("another character is active now");
        }
        from = at;
        saved = placed(read);
        return true;
      }
      return false;
    },
  };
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
  given: BuyDeps,
  list: readonly MineheadBuy[]
): Promise<void> => {
  const { log, save, savedOf, memory, left } = given;
  const problem = Array.isArray(list) ? listProblem(list) : "it is no list";
  if (problem !== null) {
    throw new Error(`nothing bought: the list is not valid, ${problem}`);
  }

  // Neither a panel nor a trip works in a game
  await given.finish();
  const back = await given.beforeMode();
  if (back === null) {
    return;
  }

  const first = save.latest();
  const start =
    first === null ? "no Save yet, sign in to sync one" : savedOf(first);
  if (first === null || typeof start === "string") {
    log("warn", `nothing bought: ${String(start)}`);
    return;
  }
  const saves = followSaves({ ...given, ...back }, first, start);
  const isBought = ({ upgrade, level }: MineheadBuy): boolean =>
    (saves.saved().minehead.upgradeLevels[upgrade] ?? 0) >= level;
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
    return openWorlds(saves.saved().whereabouts) < MINEHEAD_WORLD
      ? "World 7 is not open to the active character"
      : null;
  };
  const reason = nothingToDo();
  /** A Run before this one left the character: it is brought back all the
   *  same. */
  const isLeft = left.get()?.character === start.character;
  if (reason !== null) {
    log("info", `nothing bought: ${reason}`);
    if (!isLeft) {
      return;
    }
  }

  const deps: BuyDeps & BackFromBefore = { ...given, ...back };
  const stays = await goAway(
    deps,
    {
      character: start.character,
      whereabouts: () => saves.saved().whereabouts,
      newerSave: saves.newer,
      changed: isLeft ? undefined : nothingToDo,
      stranded: left.get(),
      onStranded: left.set,
    },
    async (away) => {
      if (nothingToDo() !== null) {
        return;
      }
      await away.goToTown();
      const why = await openScreen(deps, true);
      if (why !== null) {
        throw new Error(why);
      }
      await createBuying(deps, {
        character: start.character,
        saved: () => saves.saved().minehead,
      }).buy(list);
      await closeScreen(deps);
    }
  );
  if (stays !== null) {
    log("warn", `nothing bought: ${stays}`);
  }
};
