// The Bargain Tags of the liquid shop (#700): how many are held, by the percent
// the shop takes off, and buying the ones that miss to the full 90%. Each is
// read before and after, as liquid is gone for good (docs/game-input.md).

import {
  FULL_SET_OF_TAGS,
  tagsPrice,
} from "../../../../shared/alchemy/formulas";
import { shownAmount } from "../../../../shared/alchemy/shown-amount";
import { reachOrStop } from "../../_shared/reach-state";
import type { Price } from "./alchemy-screen";
import type { AlchemyMemory } from "./memory";
import { PERCENT_OFF } from "./panel-marks";
import {
  BARGAIN_TAG,
  type BargainTagPanel,
  PURCHASE,
  readBargainTag,
  readShelf,
  SHELF_ON,
} from "./panels";
import {
  CannotTell,
  openTab,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type ShopDeps = ScreenDeps & { memory: AlchemyMemory };

export type TagsHeld = {
  /** At most a full set: more read the same. */
  held: number;
  /** Since the daily reset. The first ones of a day cost the same: it is then
   *  what was known before, or the most it can be. */
  boughtToday: number;
  /** Of liquids 2 and 3, as the game prints what is held. */
  have: readonly [string, string];
};

/** What was known of them before the shop was read. */
export type TagsKnown = { held: number | null; boughtToday: number | null };

/** Liquids 2 and 3. */
export const TAG_LIQUIDS = [1, 2] as const;
/** More than anyone can buy in a day: the next one costs a billion. */
const MOST_A_DAY = 120;
/** Times PURCHASE is clicked in a row with nothing bought. */
const MOST_FOR_NOTHING = 3;

type Seen = {
  held: number;
  need: string;
  have: readonly [string, string];
  purchase: NonNullable<BargainTagPanel["purchase"]>;
};

const readTag = async ({
  game,
}: Pick<ShopDeps, "game">): Promise<Seen | Unread> => {
  const panel = await readBargainTag(game);
  if (panel === null) {
    return new Unread("the Bargain Tag's panel");
  }
  const { percentOff, purchase } = panel;
  const [second, third] = panel.prices as (Price | null | undefined)[];
  if (percentOff === null) {
    return new Unread("what the Bargain Tags take off");
  }
  if (!second || !third || second.need !== third.need) {
    return new Unread("the price of a Bargain Tag");
  }
  if (purchase === null) {
    return new Unread("PURCHASE");
  }
  return {
    held: PERCENT_OFF.findIndex(([percent]) => percent === percentOff),
    need: second.need,
    have: [second.have, third.have],
    purchase: second.short || third.short ? "short" : purchase,
  };
};

const asksAfter = (bought: number, need: string): boolean =>
  shownAmount(tagsPrice(1, bought)) === need;

/** How many can have been bought today, by what the next one costs. */
const boughtBy = (need: string): number[] =>
  Array.from({ length: MOST_A_DAY }, (_, bought) => bought).filter((bought) =>
    asksAfter(bought, need)
  );

/** Every normal upgrade needs the shop, so what cannot be told there ends the
 *  job, not the one Bubble. */
const orEnd = async <T>(read: Promise<T>): Promise<T> => {
  try {
    return await read;
  } catch (error) {
    throw error instanceof CannotTell
      ? new Error(`the liquid shop: ${error.message}`, { cause: error })
      : error;
  }
};

export const createLiquidShop = (deps: ShopDeps) => {
  const { game, memory, now } = deps;

  const open = async (): Promise<void> => {
    await openTab(deps, "liquid");
    if ((await readBargainTag(game)) !== null) {
      return;
    }
    await reachOrStop(deps, "turn to the second shelf", {
      read: () => readShelf(game),
      isThere: (shelf) => shelf === 2,
      click: SHELF_ON,
      options: SHORT_CLICK,
    });
    await reachOrStop(deps, "open the Bargain Tag", {
      read: async () => {
        // The shelf reads with the panel open too, and it tells the shop from
        // a screen that shows nothing known.
        const shelf = await readShelf(game);
        return shelf !== 2
          ? null
          : (await readBargainTag(game)) === null
            ? "closed"
            : "open";
      },
      isThere: (panel) => panel === "open",
      click: BARGAIN_TAG,
      options: SHORT_CLICK,
    });
  };

  const see = (isDone?: (seen: Seen) => boolean): Promise<Seen> =>
    orEnd(steady(deps, () => readTag(deps), isDone));

  const keep = ({ held, have }: Seen, boughtToday: number): TagsHeld => {
    const tags = { held, boughtToday, have };
    memory.sawTags(tags, now());
    return tags;
  };

  /** `can` is every number that can have been bought today, `bought` the one
   *  to go by. */
  const lookFirst = async (
    known: TagsKnown
  ): Promise<{ seen: Seen; can: number[]; bought: number }> => {
    await open();
    const seen = await see();
    const can = boughtBy(seen.need);
    if (can.length === 0) {
      throw new Error(
        `the liquid shop asks ${seen.need} for a Bargain Tag, which is not a price worked out. None is bought`
      );
    }
    const { held, boughtToday } = known;
    return {
      seen,
      can,
      bought:
        boughtToday !== null && held === seen.held && can.includes(boughtToday)
          ? boughtToday
          : Math.max(...can),
    };
  };

  return {
    /** What the shop says, with nothing bought. */
    look: async (known: TagsKnown): Promise<TagsHeld> => {
      const { seen, bought } = await lookFirst(known);
      return keep(seen, bought);
    },

    /** Buys what misses to the full 90% off, for at most `mostLiquid` of each
     *  of the two liquids. Calls `onBought` for those that are read. */
    fill: async (
      known: TagsKnown,
      mostLiquid: number,
      onBought: (tags: number) => void
    ): Promise<TagsHeld> => {
      let { seen, can, bought } = await lookFirst(known);
      let forNothing = 0;
      let spent = 0;
      while (seen.held < FULL_SET_OF_TAGS) {
        const rest = tagsPrice(FULL_SET_OF_TAGS - seen.held, bought);
        if (spent + rest > mostLiquid) {
          throw new Error(
            `the Bargain Tags that miss take ${rest} of liquids 2 and 3 each, more than was planned. No more are bought`
          );
        }
        if (seen.purchase !== "payable") {
          throw new Error(
            seen.purchase === "short"
              ? "the liquid shop says that a Bargain Tag cannot be paid"
              : "a Bargain Tag that is bought has no room to go to"
          );
        }
        const before = seen;
        await game.click(PURCHASE, SHORT_CLICK);
        seen = await see(({ held }) => held > before.held);
        const came = seen.held - before.held;
        if (came === 0) {
          forNothing++;
          if (forNothing === MOST_FOR_NOTHING) {
            throw new Error(
              `no Bargain Tag was bought after ${forNothing} clicks`
            );
          }
          continue;
        }
        // A click thought lost may still have come: past 90% only the price
        // tells.
        const { held, need } = seen;
        const unseen = held === FULL_SET_OF_TAGS ? forNothing : 0;
        const count = Array.from(
          { length: unseen + 1 },
          (_, more) => came + more
        ).find((n) => can.some((one) => asksAfter(one + n, need)));
        if (came < 0 || count === undefined) {
          throw new Error(
            "what the liquid shop shows after a Bargain Tag is not what was bought"
          );
        }
        forNothing = 0;
        const amount = tagsPrice(count, bought);
        spent += amount;
        can = can
          .map((one) => one + count)
          .filter((one) => asksAfter(one, need));
        bought = can.includes(bought + count)
          ? bought + count
          : Math.max(...can);
        memory.spent(
          {
            particles: 0,
            liquids: TAG_LIQUIDS.map((liquid) => ({ liquid, amount })),
          },
          now()
        );
        keep(seen, bought);
        onBought(count);
      }
      return keep(seen, bought);
    },
  };
};

export type LiquidShop = ReturnType<typeof createLiquidShop>;
