// What the Alchemy Script read and did in the game, kept while the app runs
// until a Save can show it (#645). Its modes share it.

import { parseAlchemy } from "../../../../parsers/alchemy";
import { costBoostPercent } from "../../../../shared/alchemy/formulas";
import type { LiquidUpgrade } from "../../../../shared/alchemy/liquid-jobs";
import { without } from "../../../../shared/alchemy/materials";
import {
  type PayToWinUpgrade,
  withPaidLevel,
} from "../../../../shared/alchemy/pay-to-win";
import { raisedSigils } from "../../../../shared/alchemy/posts";
import {
  CLOUD_WRITE_INTERVAL_MS,
  newestCount,
} from "../../../../shared/save-lag";
import type {
  AlchemyData,
  AlchemyPost,
  ProgressLevel,
  SavedCauldron,
} from "../../../../types/alchemy";
import type { RawJson } from "../../../../types/raw-json";
import type { AlchemyPriceOff, CountSeen } from "../../../../types/scripts";
import { createSaveAge, SAVE_TRAVEL_MS } from "../../_shared/save-age";

/** What upgrades took: the screen shows what is held too roughly to read it. */
export type Spent = {
  particles: number;
  liquids: readonly { liquid: number; amount: number }[];
  material?: { item: string; amount: number } | null;
};

type Seen = {
  /** Levels of Bubbles, by `flatIndex`. */
  levels: Map<number, CountSeen>;
  /** Levels of Vials, by the place in `VIALS`. */
  vialLevels: Map<number, CountSeen>;
  upgradesLeft: CountSeen | null;
  spent: (Spent & { at: number })[];
  /** Bargain Tags held, and bought since the daily reset. */
  tags: CountSeen | null;
  tagsBought: CountSeen | null;
  /** Prisma bubbles, with the fragments that each took. */
  prismatic: { bubble: number; fragments: number; at: number }[];
  /** The Cap and Rate levels of the liquids. */
  liquidLevels: Map<string, { level: ProgressLevel; seenAt: number }>;
  /** Pay 2 Win: levels as the tab shows them, and what was paid. */
  paidLevels: { upgrade: PayToWinUpgrade; level: number; seenAt: number }[];
  coins: { amount: number; at: number }[];
  /** What the panels of cauldrons showed, the newest last. */
  cauldrons: {
    cauldron: number;
    state: Partial<SavedCauldron>;
    seenAt: number;
  }[];
  /** Where the list of characters shows each: null is one it does not show. */
  posts: Map<number, { post: AlchemyPost | null; seenAt: number }>;
  /** Whether lab bonus 12 is on. */
  sigilsCharge: { isOn: boolean; seenAt: number } | null;
  /** When the fourth tab had been open long enough to raise the full Sigils. */
  sigilsRaisedAt: number | null;
};

const NOTHING = (): Seen => ({
  levels: new Map(),
  vialLevels: new Map(),
  upgradesLeft: null,
  spent: [],
  tags: null,
  tagsBought: null,
  prismatic: [],
  liquidLevels: new Map(),
  paidLevels: [],
  coins: [],
  cauldrons: [],
  posts: new Map(),
  sigilsCharge: null,
  sigilsRaisedAt: null,
});

/** Whether what was seen at `at` is newer than a Save may show. */
const isNewer = (at: number, builtAt: number): boolean =>
  builtAt < at + CLOUD_WRITE_INTERVAL_MS;

export const createAlchemyMemory = (
  publish: {
    upgradesLeft: (seen: CountSeen | null) => void;
    pricesOff: (off: AlchemyPriceOff[]) => void;
  } = { upgradesLeft: () => {}, pricesOff: () => {} },
  appStartedAt = Date.now()
) => {
  let seen = NOTHING();
  let pricesOff: AlchemyPriceOff[] = [];
  /** Why DECANT is not clicked any more. */
  let decantStopped: string | null = null;
  let since: { at: number; what: "app" | "game" } = {
    at: appStartedAt,
    what: "app",
  };

  const sawUpgradesLeft = (left: number, now: number): void => {
    seen.upgradesLeft = { left, seenAt: now };
    publish.upgradesLeft(seen.upgradesLeft);
  };
  const sawLevel = (bubble: number, level: number, now: number): void => {
    seen.levels.set(bubble, { left: level, seenAt: now });
  };

  const areSigilsRaised = (builtAt: number): boolean =>
    seen.sigilsRaisedAt !== null && isNewer(seen.sigilsRaisedAt, builtAt);

  return {
    /** Until when a Save can show what was done in the game. */
    builtAt: createSaveAge(),
    /** What must have started before a Save for it to be bought by: the app,
     *  or the game when that was restarted. null when this one will do. */
    tooOldFor: (builtAt: number): "app" | "game" | null =>
      builtAt > since.at ? null : since.what,

    /** Alchemy by a Save, with what was seen since. */
    account: (save: RawJson, builtAt: number): AlchemyData | null => {
      const levels = new Map(
        [...seen.levels].flatMap(([bubble, { left, seenAt }]) =>
          isNewer(seenAt, builtAt) ? [[bubble, left] as const] : []
        )
      );
      const alchemy = parseAlchemy(save, levels);
      if (alchemy === null) {
        return null;
      }
      const spent = seen.spent.filter(({ at }) => isNewer(at, builtAt));
      const taken = [0, 0, 0, 0];
      for (const { liquid, amount } of spent.flatMap((one) => one.liquids)) {
        taken[liquid]! += amount;
      }
      let { storage } = alchemy;
      for (const { material } of spent) {
        const held = material && storage?.[material.item];
        if (material && held) {
          storage = without(
            storage,
            material.item,
            Math.min(held, material.amount)
          );
        }
      }
      const sinceOr = (
        count: CountSeen | null,
        saved: number | null
      ): number | null =>
        count !== null && isNewer(count.seenAt, builtAt) ? count.left : saved;
      const liquidLevel = (
        liquid: number,
        upgrade: LiquidUpgrade,
        saved: ProgressLevel
      ): ProgressLevel => {
        const known = seen.liquidLevels.get(`${upgrade} ${liquid}`);
        return known && isNewer(known.seenAt, builtAt) ? known.level : saved;
      };
      const cauldrons = alchemy.cauldrons.map((saved, cauldron) =>
        seen.cauldrons
          .filter(
            (one) => one.cauldron === cauldron && isNewer(one.seenAt, builtAt)
          )
          .reduce((stands, { state }) => ({ ...stands, ...state }), saved)
      );
      const made = seen.prismatic.filter(({ at }) => isNewer(at, builtAt));
      return {
        ...alchemy,
        vialLevels: alchemy.vialLevels.map((saved, vial) =>
          sinceOr(seen.vialLevels.get(vial) ?? null, saved)
        ),
        prismaticBubbleFlatIndices:
          alchemy.prismaticBubbleFlatIndices &&
          new Set([
            ...alchemy.prismaticBubbleFlatIndices,
            ...made.map(({ bubble }) => bubble),
          ]),
        prismaFragments:
          alchemy.prismaFragments &&
          Math.max(
            0,
            made.reduce(
              (left, { fragments }) => left - fragments,
              alchemy.prismaFragments
            )
          ),
        cauldrons,
        payToWin: seen.paidLevels
          .filter(({ seenAt }) => isNewer(seenAt, builtAt))
          .reduce(
            (levels, { upgrade, level }) =>
              withPaidLevel(levels, upgrade, level),
            alchemy.payToWin
          ),
        coins:
          alchemy.coins &&
          Math.max(
            0,
            seen.coins
              .filter(({ at }) => isNewer(at, builtAt))
              .reduce((left, { amount }) => left - amount, alchemy.coins)
          ),
        workers: alchemy.workers.map((worker) => {
          const known = seen.posts.get(worker.character);
          return known && isNewer(known.seenAt, builtAt)
            ? { ...worker, post: known.post }
            : worker;
        }),
        sigils: areSigilsRaised(builtAt)
          ? raisedSigils(alchemy.sigils)
          : alchemy.sigils,
        storage,
        discounts: {
          ...alchemy.discounts,
          costBoost: alchemy.discounts.costBoost.map((saved, cauldron) => {
            const { level } = cauldrons[cauldron]!.cost;
            const percent = level === null ? null : costBoostPercent(level);
            return percent === null ? saved : { least: percent, most: percent };
          }),
          tags: sinceOr(seen.tags, alchemy.discounts.tags),
        },
        tagsBoughtToday: sinceOr(seen.tagsBought, alchemy.tagsBoughtToday),
        particleUpgradesLeft: newestCount(seen.upgradesLeft, {
          left: alchemy.particleUpgradesLeft,
          at: builtAt,
        }),
        particles:
          alchemy.particles &&
          Math.max(
            0,
            spent.reduce((left, one) => left - one.particles, alchemy.particles)
          ),
        liquids: alchemy.liquids.map((one, liquid) =>
          one === null || one === "locked" || one.amount === null
            ? one
            : {
                ...one,
                amount: Math.max(0, one.amount - taken[liquid]!),
                capLevel: liquidLevel(liquid, "cap", one.capLevel),
                rateLevel: liquidLevel(liquid, "rate", one.rateLevel),
              }
        ),
      };
    },

    /** Whether lab bonus 12 is on, as the game showed it. The Save can prove
     *  it on only, and is asked where this is null. */
    sigilsCharge: (builtAt: number): boolean | null =>
      seen.sigilsCharge !== null && isNewer(seen.sigilsCharge.seenAt, builtAt)
        ? seen.sigilsCharge.isOn
        : null,
    /** Whether the full Sigils were raised, and the Save may not show it. */
    areSigilsRaised,

    sawUpgradesLeft,
    sawLevel,
    sawVialLevel: (vial: number, level: number, now: number): void => {
      seen.vialLevels.set(vial, { left: level, seenAt: now });
    },
    /** A Bubble that is prismatic, and the fragments that went into it since. */
    sawPrismatic: (bubble: number, now: number, fragments = 0): void => {
      seen.prismatic.push({ bubble, fragments, at: now });
    },
    /** A Cap or Rate level as the game shows it, with the progress that is
     *  stored beside it; null when that is not known any more. */
    sawLiquidLevel: (
      liquid: number,
      upgrade: LiquidUpgrade,
      level: ProgressLevel,
      now: number
    ): void => {
      seen.liquidLevels.set(`${upgrade} ${liquid}`, { level, seenAt: now });
    },
    sawPaidLevel: (
      upgrade: PayToWinUpgrade,
      level: number,
      now: number
    ): void => {
      seen.paidLevels.push({ upgrade, level, seenAt: now });
    },
    spentCoins: (amount: number, now: number): void => {
      seen.coins.push({ amount, at: now });
    },
    /** What the panel of a cauldron shows; the rest stands as it did. */
    sawCauldron: (
      cauldron: number,
      state: Partial<SavedCauldron>,
      now: number
    ): void => {
      seen.cauldrons.push({ cauldron, state, seenAt: now });
    },
    sawPost: (
      character: number,
      post: AlchemyPost | null,
      now: number
    ): void => {
      seen.posts.set(character, { post, seenAt: now });
    },
    sawSigilsCharge: (isOn: boolean, now: number): void => {
      seen.sigilsCharge = { isOn, seenAt: now };
    },
    raisedSigils: (now: number): void => {
      seen.sigilsRaisedAt = now;
    },
    /** As the liquid shop shows them. */
    sawTags: (
      { held, boughtToday }: { held: number; boughtToday: number },
      now: number
    ): void => {
      seen.tags = { left: held, seenAt: now };
      seen.tagsBought = { left: boughtToday, seenAt: now };
    },
    /** Upgrades of a Bubble are sent: until they are read, its level is not
     *  known. A Run that is stopped then leaves it so. The first upgrade of any
     *  Bubble uses up the Bargain Tags held. */
    sends: (bubble: number, now: number): void => {
      seen.levels.delete(bubble);
      seen.tags = { left: 0, seenAt: now };
    },
    spent: (what: Spent, now: number): void => {
      seen.spent.push({ ...what, at: now });
    },
    /** By so much less is held than was thought, as the game shows it. Nothing
     *  was bought for it. */
    holdsLess: (what: Spent, now: number): void => {
      seen.spent.push({ ...what, at: now });
    },

    /** The player started a mode that spends: every Bubble gets a new try. */
    newStart: (): void => {
      if (pricesOff.length > 0) {
        pricesOff = [];
        publish.pricesOff(pricesOff);
      }
    },
    /** The Bubbles whose price was not the one worked out. Nothing is bought on
     *  them before a new start. */
    leftOutByPrice: (): Set<number> =>
      new Set(pricesOff.map(({ bubble }) => bubble)),
    priceOff: (off: AlchemyPriceOff): void => {
      pricesOff = [...pricesOff, off];
      publish.pricesOff(pricesOff);
    },

    /** DECANT took more than it can. It is not clicked again before the app
     *  restarts: neither a new start nor a Game restart makes it known. */
    stopDecant: (why: string): void => {
      decantStopped = `${why} until the app restarts`;
    },
    decantStopped: (): string | null => decantStopped,

    /** After a Game restart (#457) what was done may be lost, and only a Save
     *  of the restarted game tells. */
    forgetGame: (now = Date.now()): void => {
      seen = NOTHING();
      since = { at: now + SAVE_TRAVEL_MS, what: "game" };
      publish.upgradesLeft(null);
    },
  };
};

export type AlchemyMemory = ReturnType<typeof createAlchemyMemory>;
