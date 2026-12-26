// The `coins` mode (#706): the Pay 2 Win levels that the rules name, up to the
// day's share of the coins, planned anew after each.
//
// What is spent is on disk before the click. A click that brought no level is
// taken off again once the game cannot have it any more.

import {
  COINS_BECAUSE,
  upgradeName,
  whyNoLevel,
} from "../../../../shared/alchemy/coin-words";
import {
  type PayToWinPlan,
  type PayToWinUpgrade,
  payToWinPrice,
} from "../../../../shared/alchemy/pay-to-win";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import { shownAmount } from "../../../../shared/alchemy/shown-amount";
import { errorMessage } from "../../../../shared/error-message";
import type { AlchemyData } from "../../../../types/alchemy";
import type { SaveSnapshot } from "../../../save/save-holder";
import { type ReachState, reachState } from "../../_shared/reach-state";
import {
  type CoinDay,
  type CoinDayStore,
  coinDayOf,
  resetOf,
} from "./coin-day";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import {
  buyPoint,
  type PayToWinPicks,
  readPayToWinButton,
  readPayToWinLevel,
  readPayToWinPicks,
  readPayToWinPrice,
  shownPriceOf,
  stationPoint,
  upgradeButton,
} from "./pay-to-win-screen";
import type { AnswerTo, CoinsRequest } from "./planning-job";
import {
  CannotTell,
  type ModeDeps,
  openTab,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type CoinsDeps = ModeDeps & {
  memory: AlchemyMemory;
  coinDay: CoinDayStore;
  plan: (request: CoinsRequest) => Promise<AnswerTo<CoinsRequest>>;
};

/** Clicks in a row on one upgrade that brought no level. */
const MOST_FOR_NOTHING = 3;
/** Times in a row an upgrade shows another level than was planned by. */
const MOST_PLANS_ON_ONE = 4;
/** Upgrades left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

/** The count of the day cannot be kept: nothing more is bought. */
class NotCounted extends Error {
  constructor(what: string, cause: unknown) {
    super(`the coins of the day cannot be ${what}: ${errorMessage(cause)}`, {
      cause,
    });
    this.name = "NotCounted";
  }
}

const keep = (store: CoinDayStore, day: CoinDay): void => {
  try {
    store.write(day);
  } catch (error) {
    throw new NotCounted("written down", error);
  }
};
const kept = (store: CoinDayStore): CoinDay | null => {
  try {
    return store.read();
  } catch (error) {
    throw new NotCounted("read", error);
  }
};

/** The count of the Game day that a Save belongs to; why when it cannot be
 *  told. Throws when it cannot be read or written. */
const dayOf = (
  coinDay: CoinDayStore,
  latest: Pick<SaveSnapshot, "save">,
  coins: number | null
): CoinDay | string => {
  if (coins === null) {
    return COINS_BECAUSE.coinsUnread;
  }
  const reset = resetOf(latest);
  if (reset === null) {
    return "the Save does not say when the day ends";
  }
  const before = kept(coinDay);
  const day = coinDayOf(before, { reset, coins });
  if (day !== before) {
    keep(coinDay, day);
  }
  return day;
};

/** The same for a look at what is due. */
export const coinsOfDay = (
  ...args: Parameters<typeof dayOf>
): CoinDay | string => {
  try {
    return dayOf(...args);
  } catch (error) {
    if (error instanceof NotCounted) {
      return error.message;
    }
    throw error;
  }
};

// ── What to do next ─────────────────────────────────────────────────────────

type Planned = { alchemy: AlchemyData; day: CoinDay; plan: PayToWinPlan };

const planNow = async (
  { coinDay, memory, plan, save }: CoinsDeps,
  settings: AlchemySettings,
  leftOut: readonly PayToWinUpgrade[] = []
): Promise<Planned | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  if (alchemy === null) {
    return "the Save holds no Alchemy";
  }
  const day = dayOf(coinDay, latest, alchemy.coins);
  if (typeof day === "string") {
    return day;
  }
  return {
    alchemy,
    day,
    plan: await plan({
      ask: "coins",
      alchemy,
      wishes: wishesOf(settings),
      coinsAtFirstLook: day.atFirstLook,
      coinsSpentToday: day.spent,
      leftOut,
    }),
  };
};

// ── In the game ─────────────────────────────────────────────────────────────

/** What is picked in the part of an upgrade, as one word: "2 newBubble". */
const pickIn = (
  picks: PayToWinPicks,
  { group }: PayToWinUpgrade
): string | null => {
  const pick = picks[group];
  return pick === null || typeof pick === "string"
    ? pick
    : `${"cauldron" in pick ? pick.cauldron : pick.liquid} ${pick.upgrade}`;
};
const wordOf = (upgrade: PayToWinUpgrade): string =>
  upgrade.group === "cauldron"
    ? `${upgrade.cauldron} ${upgrade.kind}`
    : upgrade.group === "liquid"
      ? `${upgrade.liquid} ${upgrade.kind}`
      : upgrade.kind;

/** Opens the tab and picks the upgrade. Each click is a switch, so one goes out
 *  only on a pick that is read and is another one. */
const pickUpgrade = async (
  deps: ScreenDeps,
  upgrade: PayToWinUpgrade
): Promise<void> => {
  await openTab(deps, "payToWin");
  const read = async () => pickIn(await readPayToWinPicks(deps.game), upgrade);
  const reach = async (
    state: Pick<ReachState<string>, "isThere" | "click" | "from">
  ): Promise<void> => {
    const { answer, clicks } = await reachState<string>(deps, {
      ...state,
      read,
      options: SHORT_CLICK,
    });
    if (answer !== "there") {
      throw new CannotTell(
        `it cannot be picked: ${
          answer === "unchanged"
            ? `nothing changed after ${clicks} clicks`
            : "what is picked does not read"
        }`
      );
    }
  };
  const station =
    upgrade.group === "cauldron"
      ? upgrade.cauldron
      : upgrade.group === "liquid"
        ? upgrade.liquid
        : null;
  if (station !== null) {
    const part = upgrade.group === "cauldron" ? "cauldron" : "liquid";
    const isIts = (pick: string) => pick.startsWith(`${station} `);
    // Another one's picture stands in the first place, and a click there drops
    // it.
    await reach({
      isThere: (pick) => pick === "none" || isIts(pick),
      click: stationPoint(part, 0),
    });
    await reach({
      isThere: isIts,
      from: "none",
      click: stationPoint(part, station),
    });
  }
  await reach({
    isThere: (pick) => pick === wordOf(upgrade),
    click: upgradeButton(upgrade.group, upgrade.kind),
  });
};

/** Its level, while it is the one that is picked. */
const readLevel = async (
  { game }: Pick<ScreenDeps, "game">,
  upgrade: PayToWinUpgrade
): Promise<{ level: number } | Unread> => {
  if (pickIn(await readPayToWinPicks(game), upgrade) !== wordOf(upgrade)) {
    return new Unread("what is picked");
  }
  const level = await readPayToWinLevel(game, upgrade.group, upgrade.kind);
  return level === null ? new Unread("its level") : { level };
};

type Offer = { level: number; price: string; isPayable: boolean };
const readOffer = async (
  deps: Pick<ScreenDeps, "game">,
  upgrade: PayToWinUpgrade
): Promise<Offer | Unread> => {
  const seen = await readLevel(deps, upgrade);
  if (seen instanceof Unread) {
    return seen;
  }
  const button = await readPayToWinButton(deps.game, upgrade.group);
  const price = await readPayToWinPrice(deps.game, upgrade.group);
  return button === null || price === null
    ? new Unread("the price")
    : {
        ...seen,
        price: JSON.stringify([price.highest, price.counts]),
        isPayable: button === "payable",
      };
};

type Bought = { upgrade: PayToWinUpgrade; from: number; to: number };
type Done = { levels: Map<string, Bought>; coins: number };

const createBuyer = (deps: CoinsDeps, done: Done) => {
  const { coinDay, game, log, memory, now } = deps;
  let plansOnOne = { name: "", count: 0 };
  const forNothing = new Map<string, number>();

  const levelAfter = async (
    upgrade: PayToWinUpgrade,
    before: number
  ): Promise<number> => {
    const { level } = await steady(
      deps,
      () => readLevel(deps, upgrade),
      (seen) => seen.level > before
    );
    return level;
  };

  /** One level, or up to the point where a new plan is needed. */
  return async (
    upgrade: PayToWinUpgrade,
    known: number,
    day: CoinDay
  ): Promise<void> => {
    const name = upgradeName(upgrade);
    const coins = payToWinPrice(upgrade, known);
    await pickUpgrade(deps, upgrade);
    const { level, price, isPayable } = await steady(deps, () =>
      readOffer(deps, upgrade)
    );
    if (level < known) {
      throw new CannotTell(
        `its level reads ${level}, less than the ${known} it had`
      );
    }
    if (level > known) {
      memory.sawPaidLevel(upgrade, level, now());
      plansOnOne =
        plansOnOne.name === name
          ? { name, count: plansOnOne.count + 1 }
          : { name, count: 1 };
      if (plansOnOne.count > MOST_PLANS_ON_ONE) {
        throw new CannotTell("its level goes on changing");
      }
      return;
    }
    const worked = shownPriceOf(upgrade.group, coins);
    if (price !== JSON.stringify([worked.highest, worked.counts])) {
      throw new CannotTell(
        "the game asks another price than was worked out. Nothing is bought there"
      );
    }
    if (!isPayable) {
      throw new CannotTell("the game says it cannot be paid");
    }

    keep(coinDay, { ...day, spent: day.spent + coins });
    await game.click(buyPoint(upgrade.group), SHORT_CLICK);
    let to = await levelAfter(upgrade, level);
    if (to === level) {
      // Once another tab shows, the click has come or is lost.
      await openTab(deps, "liquid");
      await pickUpgrade(deps, upgrade);
      to = await levelAfter(upgrade, level);
    }
    if (to < level) {
      throw new Error(`${name} reads level ${to} after ${level}`);
    }
    plansOnOne = { name: "", count: 0 };
    if (to === level) {
      keep(coinDay, day);
      const count = (forNothing.get(name) ?? 0) + 1;
      forNothing.set(name, count);
      if (count === MOST_FOR_NOTHING) {
        throw new CannotTell(`nothing was bought after ${count} clicks`);
      }
      return;
    }
    forNothing.delete(name);
    let paid = 0;
    for (let one = level; one < to; one++) {
      paid += payToWinPrice(upgrade, one);
    }
    memory.sawPaidLevel(upgrade, to, now());
    memory.spentCoins(paid, now());
    done.coins += paid;
    done.levels.set(name, {
      upgrade,
      from: done.levels.get(name)?.from ?? level,
      to,
    });
    if (paid !== coins) {
      keep(coinDay, { ...day, spent: day.spent + paid });
    }
    log(
      "info",
      `${name}: level ${level} to ${to} for ${shownAmount(paid)} coins`
    );
  };
};

const buyThem = async (
  deps: CoinsDeps,
  settings: AlchemySettings,
  done: Done,
  leftOut: PayToWinUpgrade[]
): Promise<string> => {
  const { log } = deps;
  const buy = createBuyer(deps, done);
  let inDoubt = 0;
  for (;;) {
    const planned = await planNow(deps, settings, leftOut);
    if (typeof planned === "string") {
      return planned;
    }
    const [next] = planned.plan.buys;
    if (next === undefined) {
      const why = whyNoLevel(planned.plan, settings.coinShare);
      return leftOut.length > 0
        ? `${times(leftOut.length, "upgrade")} left out, and of the others: ${why}`
        : why;
    }
    try {
      await buy(next.upgrade, next.from, planned.day);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      leftOut.push(next.upgrade);
      log("warn", `leave ${upgradeName(next.upgrade)} out: ${error.message}`);
      inDoubt++;
      if (inDoubt === MOST_IN_DOUBT) {
        throw new Error(
          `${times(inDoubt, "upgrade")} in a row had to be left`,
          {
            cause: error,
          }
        );
      }
    }
  }
};

/** The Pay 2 Win levels that the day's coins pay for. */
export const coinsJob =
  (settings: AlchemySettings): Prepare<CoinsDeps> =>
  async (deps) => {
    const { log } = deps;
    let first: Planned | string;
    try {
      first = await planNow(deps, settings);
    } catch (error) {
      if (!(error instanceof NotCounted)) {
        throw error;
      }
      first = error.message;
    }
    if (typeof first === "string") {
      log("warn", `nothing is bought in Pay 2 Win: ${first}`);
      return { nothing: first, isKnown: false };
    }
    if (first.plan.buys.length === 0) {
      const isKnown = first.plan.state !== "unknown";
      const nothing = whyNoLevel(first.plan, settings.coinShare);
      log(
        isKnown ? "info" : "warn",
        `nothing is bought in Pay 2 Win: ${nothing}`
      );
      return { nothing, isKnown };
    }
    const done: Done = { levels: new Map(), coins: 0 };
    const leftOut: PayToWinUpgrade[] = [];
    let why = "it did not finish";
    return {
      play: async (inside) => {
        why = await buyThem(inside, settings, done, leftOut);
      },
      report: () => {
        const all = [...done.levels.values()];
        const levels = all.reduce((sum, { from, to }) => sum + to - from, 0);
        log(
          "info",
          `bought ${times(levels, "Pay 2 Win level")}${
            all.length > 0
              ? ` for ${shownAmount(done.coins)} coins (${all
                  .map(
                    ({ upgrade, from, to }) =>
                      `${upgradeName(upgrade)} ${from} to ${to}`
                  )
                  .join("; ")})`
              : ""
          }: ${why}`
        );
        return {
          why,
          did: levels,
          leftOut: leftOut.length,
          rose: all.map(({ upgrade, from, to }) => ({
            name: upgradeName(upgrade),
            from,
            to,
          })),
        };
      },
    };
  };

/** Buys Pay 2 Win levels. Without one it says why and sends no input. */
export const runCoins = (
  deps: CoinsDeps,
  settings: AlchemySettings
): Promise<void> => runOnce(deps, coinsJob(settings));
