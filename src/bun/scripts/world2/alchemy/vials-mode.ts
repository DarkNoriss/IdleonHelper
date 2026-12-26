// The `vials` mode (#704): every Vial level that can be paid, the cheapest
// first, planned anew after each.
//
// The Vials stand on a shelf that moves sideways, and no read says how far. So
// the bar under it is pressed, a click goes where the Vial stands then, and the
// title of the panel says whose it is. A click on the shelf buys nothing.

import { parseParticleUpgrades } from "../../../../parsers/particle-upgrades";
import { itemName } from "../../../../shared/alchemy/item-names";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  amountShown,
  shownAmount,
} from "../../../../shared/alchemy/shown-amount";
import type { VialLevel, VialPlan } from "../../../../shared/alchemy/vial-jobs";
import {
  VIAL_NOT_PAID,
  VIALS_BECAUSE,
} from "../../../../shared/alchemy/vial-words";
import type { Vial } from "../../../../shared/alchemy/vials";
import type { AlchemyData } from "../../../../types/alchemy";
import { watchFrozen } from "../../_shared/frozen-game";
import type { Price } from "./alchemy-screen";
import type { AlchemyMemory, Spent } from "./memory";
import { readVialPanel, vialUpgradePoint } from "./panels";
import type { AnswerTo, VialsRequest } from "./planning-job";
import { saveToBuyBy } from "./save-to-buy-by";
import { wayToVial } from "./vial-places";
import {
  CannotTell,
  inAlchemy,
  type ModeDeps,
  openTab,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type VialsDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: VialsRequest) => Promise<AnswerTo<VialsRequest>>;
};

/** The game must see the bar pressed when it draws a picture. */
const BAR_PRESS = { holdTime: 80 } as const;
/** Until the Vials of that part of the shelf are drawn. */
const SHELF_MOVES_MS = 400;
/** Ways to one Vial, before it is left out. */
const MOST_WAYS = 3;
/** Clicks on UPGRADE of one Vial in a row that brought no level. */
const MOST_FOR_NOTHING = 3;
/** Times in a row a Vial shows other numbers than were planned by. */
const MOST_PLANS_ON_ONE = 4;
/** Vials left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

// ── What to do next ─────────────────────────────────────────────────────────

type Planned = { alchemy: AlchemyData; plan: VialPlan };

const planNow = async (
  { memory, plan, save }: VialsDeps,
  settings: AlchemySettings,
  leftOut: ReadonlySet<number> = new Set()
): Promise<Planned | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  return alchemy === null
    ? "the Save holds no Alchemy"
    : {
        alchemy,
        plan: await plan({
          ask: "vials",
          alchemy,
          wishes: wishesOf(settings),
          particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
          leftOut,
        }),
      };
};

const whyNone = ({ because, notPaid }: VialPlan): string => {
  if (because !== null && because !== "notPayable") {
    return VIALS_BECAUSE[because];
  }
  const counts = new Map<string, number>();
  for (const { why } of notPaid) {
    counts.set(why, (counts.get(why) ?? 0) + 1);
  }
  const [most] = [...counts].sort(([, a], [, b]) => b - a);
  return most
    ? `${VIALS_BECAUSE.notPayable}, most often: ${VIAL_NOT_PAID[most[0] as keyof typeof VIAL_NOT_PAID]}`
    : VIALS_BECAUSE.notPayable;
};

const isUnknown = ({ state, notPaid }: VialPlan): boolean =>
  state === "unknown" || notPaid.some(({ why }) => why === "unknown");

// ── In the game ─────────────────────────────────────────────────────────────

/** Brings the Vial into view and opens its panel. */
const openVial = async (deps: VialsDeps, { vial }: Vial): Promise<void> => {
  const { game, wait } = deps;
  const way = wayToVial(vial);
  let open: number | null = null;
  for (let ways = 1; ways <= MOST_WAYS; ways++) {
    // No panel stands over the bar or the shelf then, and as the game takes
    // input in its order, no click of before comes late.
    await openTab(deps, "liquid");
    await openTab(deps, "vials");
    await game.click(way.bar, BAR_PRESS);
    await wait(SHELF_MOVES_MS);
    await game.click(way.vial, SHORT_CLICK);
    open = await steady(deps, async () => {
      const panel = await readVialPanel(game);
      return panel?.vial ?? new Unread("its panel");
    }).catch((error: unknown) => {
      if (error instanceof CannotTell) {
        return null;
      }
      throw error;
    });
    if (open === vial) {
      return;
    }
  }
  throw new CannotTell(
    open === null
      ? `its panel does not show after ${MOST_WAYS} tries`
      : "the panel of another Vial shows"
  );
};

type Offer = { level: number; prices: Price[]; isPayable: boolean };

/** Of the open panel, while it is that of this Vial. */
const readOffer = (deps: VialsDeps, { vial }: Vial): Promise<Offer> =>
  steady<Offer>(deps, async () => {
    const panel = await readVialPanel(deps.game);
    if (panel?.vial !== vial) {
      return new Unread("its panel");
    }
    const { level, prices, upgrade } = panel;
    if (level === null) {
      return new Unread("its level");
    }
    if (prices.includes("max level")) {
      return { level, prices: [], isPayable: false };
    }
    return upgrade === null || prices.includes(null)
      ? new Unread("the price")
      : {
          level,
          prices: prices as Price[],
          isPayable:
            upgrade === "payable" &&
            prices.every((price) => !(price as Price).short),
        };
  });

/** How much less of its item and liquid the game shows than was thought; null
 *  when it is not less. */
const holdsLess = (
  { item, liquid }: Vial,
  [material, poured]: Price[],
  { storage, liquids }: AlchemyData
): Spent | null => {
  const thought = liquids[liquid];
  const ofItem = (storage?.[item] ?? 0) - amountShown(material!.have);
  const ofLiquid =
    thought === null || thought === undefined || thought === "locked"
      ? 0
      : thought.amount - amountShown(poured!.have);
  return ofItem > 0 || ofLiquid > 0
    ? {
        particles: 0,
        material: ofItem > 0 ? { item, amount: ofItem } : null,
        liquids: ofLiquid > 0 ? [{ liquid, amount: ofLiquid }] : [],
      }
    : null;
};

type Bought = { vial: Vial; from: number; to: number };

const createBuyer = (deps: VialsDeps, done: Map<number, Bought>) => {
  const { game, log, memory, now } = deps;
  let plansOnOne = { vial: -1, count: 0 };
  const forNothing = new Map<number, number>();
  /** Its panel is open from the step before. */
  let open: number | null = null;

  /** The game shows other numbers than were planned by. */
  const planAgain = ({ vial }: Vial): void => {
    plansOnOne =
      plansOnOne.vial === vial
        ? { vial, count: plansOnOne.count + 1 }
        : { vial, count: 1 };
    if (plansOnOne.count > MOST_PLANS_ON_ONE) {
      throw new CannotTell("its numbers go on changing");
    }
  };

  const levelAfter = async (vial: Vial, before: number): Promise<number> => {
    const { level } = await steady(
      deps,
      async () => {
        const panel = await readVialPanel(game);
        return panel?.vial === vial.vial && panel.level !== null
          ? { level: panel.level }
          : new Unread("its level");
      },
      (seen) => seen.level > before
    );
    return level;
  };

  /** One level, or up to the point where a new plan is needed. */
  const buy = async (
    { vial, level: known, material, liquid }: VialLevel,
    alchemy: AlchemyData
  ): Promise<void> => {
    if (open !== vial.vial) {
      open = null;
      await openVial(deps, vial);
      open = vial.vial;
    }
    const { level, prices, isPayable } = await readOffer(deps, vial);
    if (level < known) {
      throw new CannotTell(
        `its level reads ${level}, less than the ${known} it had`
      );
    }
    if (level > known) {
      memory.sawVialLevel(vial.vial, level, now());
      planAgain(vial);
      return;
    }
    if (prices.length !== 2) {
      throw new CannotTell("its price does not read");
    }
    const less = holdsLess(vial, prices, alchemy);
    if (less !== null) {
      memory.spent(less, now());
      planAgain(vial);
      return;
    }
    const worked = [material, liquid].map(shownAmount);
    if (prices.some(({ need }, i) => need !== worked[i])) {
      throw new CannotTell(
        `the game asks ${prices.map(({ need }) => need).join(" and ")}, and ${worked.join(" and ")} was worked out. Nothing is bought there`
      );
    }
    if (!isPayable) {
      throw new CannotTell("the game says it cannot be paid");
    }
    await game.click(vialUpgradePoint(await cornerOf(vial)), SHORT_CLICK);
    let to = await levelAfter(vial, level);
    if (to === level) {
      // Once another tab shows, the click has come or is lost.
      open = null;
      await openVial(deps, vial);
      open = vial.vial;
      to = await levelAfter(vial, level);
    }
    if (to < level) {
      throw new Error(`${vial.name} reads level ${to} after ${level}`);
    }
    plansOnOne = { vial: -1, count: 0 };
    if (to === level) {
      const count = (forNothing.get(vial.vial) ?? 0) + 1;
      forNothing.set(vial.vial, count);
      if (count === MOST_FOR_NOTHING) {
        throw new CannotTell(`nothing was bought after ${count} clicks`);
      }
      return;
    }
    forNothing.delete(vial.vial);
    memory.sawVialLevel(vial.vial, to, now());
    memory.spent(
      {
        particles: 0,
        material: { item: vial.item, amount: material },
        liquids: [{ liquid: vial.liquid, amount: liquid }],
      },
      now()
    );
    done.set(vial.vial, {
      vial,
      from: done.get(vial.vial)?.from ?? level,
      to,
    });
    log(
      "info",
      `${vial.name}: level ${level} to ${to} for ${shownAmount(material)} ${itemName(vial.item)} and ${liquid} of liquid ${vial.liquid + 1}`
    );
  };

  /** Read right before the click: the panel stands beside its Vial. */
  const cornerOf = async ({ vial }: Vial) => {
    const panel = await readVialPanel(game);
    if (panel?.vial !== vial) {
      throw new CannotTell("its panel does not read");
    }
    return panel.corner;
  };

  return {
    buy,
    /** The screen could not be told: what is open is not known. */
    forget: (): void => {
      open = null;
    },
  };
};

const buyThem = async (
  deps: VialsDeps,
  settings: AlchemySettings,
  done: Map<number, Bought>
): Promise<string> => {
  const { log } = deps;
  const leftOut = new Set<number>();
  const buyer = createBuyer(deps, done);
  let inDoubt = 0;
  for (;;) {
    const planned = await planNow(deps, settings, leftOut);
    if (typeof planned === "string") {
      return planned;
    }
    const [next] = planned.plan.levels;
    if (next === undefined) {
      return leftOut.size > 0
        ? `${times(leftOut.size, "Vial")} left out, and of the others ${whyNone(planned.plan)}`
        : whyNone(planned.plan);
    }
    try {
      await buyer.buy(next, planned.alchemy);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      buyer.forget();
      leftOut.add(next.vial.vial);
      log("warn", `leave ${next.vial.name} out: ${error.message}`);
      inDoubt++;
      if (inDoubt === MOST_IN_DOUBT) {
        throw new Error(`${times(inDoubt, "Vial")} in a row had to be left`, {
          cause: error,
        });
      }
    }
  }
};

/** Buys the Vial levels of the day. Without one it says why and sends no
 *  input. */
export const runVials = async (
  given: VialsDeps,
  settings: AlchemySettings
): Promise<void> => {
  const deps = { ...given, game: watchFrozen(given.game) };
  const { log } = deps;
  if ((await saveToBuyBy(deps)) === null) {
    return;
  }
  const first = await planNow(deps, settings);
  if (typeof first === "string") {
    log("warn", `no Vial level is bought: ${first}`);
    return;
  }
  if (first.plan.levels.length === 0) {
    log(
      isUnknown(first.plan) ? "warn" : "info",
      `no Vial level is bought: ${whyNone(first.plan)}`
    );
    return;
  }
  const done = new Map<number, Bought>();
  let end = "it did not finish";
  try {
    await inAlchemy(deps, async (inside) => {
      end = await buyThem(inside, settings, done);
    });
  } finally {
    // Also of a Run that was stopped or failed: they are bought.
    const all = [...done.values()];
    const levels = all.reduce((sum, { from, to }) => sum + to - from, 0);
    log(
      "info",
      `bought ${times(levels, "Vial level")}${
        all.length > 0
          ? ` (${all.map(({ vial, from, to }) => `${vial.name} ${from} to ${to}`).join("; ")})`
          : ""
      }: ${end}`
    );
  }
};
