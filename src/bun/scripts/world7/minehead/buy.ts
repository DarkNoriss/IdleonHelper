// The `buy` mode (#570): spends Mine Currency on the levels of the list the
// page showed when its button was pressed, and on nothing else. The list is the
// plan's (ADR 0073); this file orders and adds nothing. A game that stands is
// finished first, and the character comes back to its map (ADR 0055).

import { baseDamageWith } from "@/shared/minehead/rules";
import { UPGRADES } from "@/shared/minehead/tables";
import { openWorlds } from "@/shared/research/trip";
import type { MineheadSave } from "@/types/minehead";
import type { MineheadBuy } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import {
  type AwayDeps,
  endsHere,
  goAway,
  type Stranded,
} from "../../_shared/away/go-away";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { createSaveAge } from "../../_shared/save-age";
import { amount, createShop } from "./buy-shop";
import { closeScreen, type EndDeps, openScreen } from "./game-end";
import type { MineheadMemory } from "./minehead-memory";
import { isScreenOpen } from "./opponent-tab";
import type { UntouchedStore } from "./untouched-upgrades";

/** What buying needs of a Save. */
export type SavedForBuys = {
  minehead: MineheadSave;
  character: number;
  whereabouts: Whereabouts;
};

/** A character that a stopped Run left off its map, while the app runs. */
export const createLeftCharacter = () => {
  let left: Stranded | null = null;
  return {
    get: (): Stranded | null => left,
    set: (now: Stranded | null): void => {
      left = now;
    },
    /** A restarted game puts the character on a map of its own. */
    forgetGame: (): void => {
      left = null;
    },
  } as const;
};

export type BuyDeps = Omit<AwayDeps, keyof BackFromBefore> &
  EndDeps & {
    save: RunSave;
    /** Or why the Save is not enough. */
    savedOf: (snapshot: SaveSnapshot) => SavedForBuys | string;
    memory: Pick<MineheadMemory, "buyingStoppedAt">;
    untouched: Pick<UntouchedStore, "keep" | "drop">;
    left: ReturnType<typeof createLeftCharacter>;
    /** Plays a game that stands to its end. */
    finish: () => Promise<void>;
    /** What a Game restart or a cut-off Run left to do first; null when this
     *  Run ends there. */
    afterRestart: () => Promise<BackFromBefore | null>;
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

export const runMineheadBuys = async (
  given: BuyDeps,
  list: readonly MineheadBuy[]
): Promise<void> => {
  const { game, log, save, savedOf, memory, untouched, left, now } = given;
  const problem = Array.isArray(list) ? listProblem(list) : "it is no list";
  if (problem !== null) {
    throw new Error(`nothing bought: the list is not valid, ${problem}`);
  }

  // Neither a panel nor a trip works in a game
  await given.finish();
  const back = await given.afterRestart();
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
      return "every level on the list is bought already, by the last Save";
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

  const deps: BuyDeps & BackFromBefore = {
    ...given,
    ...back,
    clearScreen: async () => {
      if (await isScreenOpen(game)) {
        await closeScreen(given);
      }
      await given.clearScreen();
    },
  };
  const { minehead } = start;
  let isFirstEver = false;
  const shop = createShop({
    ...deps,
    beforeBuy: (levels) => {
      const { upgradeLevels, doubledUpgrades } = saves.saved().minehead;
      const kept = untouched.keep({
        // The screen is newer than the Save
        upgradeLevels:
          shop.bought().length > 0
            ? upgradeLevels
            : upgradeLevels.map((level, i) => levels.get(i) ?? level),
        doubledUpgrades,
        at: now(),
      });
      if (kept === "kept") {
        isFirstEver = true;
        log("info", "kept the Untouched upgrades: this is the first buy ever");
      }
    },
  });

  /** For the live check: what the rules make of the damage that was shown. */
  const sayDamage = (before: number | null, after: number | null): void => {
    if (before === null || after === null || shop.bought().length === 0) {
      return;
    }
    // What was bought before the list was read is in the damage already
    const from = withBought(
      minehead,
      shop
        .bought()
        .toReversed()
        .map((buy) => ({ ...buy, level: buy.level - 1 }))
    );
    const predicted = baseDamageWith(
      before,
      from,
      withBought(minehead, shop.bought())
    );
    log(
      "info",
      `base damage ${amount(before)} became ${amount(after)}${predicted === null ? "" : `, predicted ${Math.round(predicted).toLocaleString("en-US")}`}`
    );
  };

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
      const why = await openScreen(deps, { walks: true });
      if (why !== null) {
        throw new Error(why);
      }
      try {
        await shop.buy(list, sayDamage);
      } catch (error) {
        if (!endsHere(error)) {
          await given.keepFrame("buy-stopped");
        }
        throw error;
      } finally {
        if (isFirstEver && shop.bought().length === 0 && !shop.isUnsettled()) {
          untouched.drop();
        }
      }
      await closeScreen(deps);
    }
  );
  if (stays !== null) {
    log("warn", `nothing bought: ${stays}`);
  }
};
