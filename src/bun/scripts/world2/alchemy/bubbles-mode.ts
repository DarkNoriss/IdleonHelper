// The `bubbles` mode (#700): the normal upgrades of the day, down the Bubble
// order. What may be bought is `planMaterialUpgrades`'s to say (ADR 0100); it
// is asked again after each, with what was read.
//
// Liquid, material and Bargain Tags are gone for good. So the Bubble's own
// panel is read before any tag is bought, and again with the full 90% off. The
// game says nothing when an upgrade is bought: only the level shows it, and
// the tags that are gone (docs/game-input.md).

import { parseParticleUpgrades } from "../../../../parsers/particle-upgrades";
import type {
  BuyPlan,
  MaterialUpgrade,
  NotBought,
} from "../../../../shared/alchemy/bubble-buys";
import { bubbleLabel } from "../../../../shared/alchemy/bubble-labels";
import { flatLevels } from "../../../../shared/alchemy/bubble-order";
import type { Bubble } from "../../../../shared/alchemy/bubbles";
import { NOT_BOUGHT, STOPPED } from "../../../../shared/alchemy/buy-words";
import type { AlchemyWishes } from "../../../../shared/alchemy/day-plan";
import {
  FULL_SET_OF_TAGS,
  liquidCosts,
  materialCostRange,
  PARTICLE_COST,
} from "../../../../shared/alchemy/formulas";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  amountShown,
  shownAmount,
} from "../../../../shared/alchemy/shown-amount";
import type { AlchemyData, Range } from "../../../../types/alchemy";
import { watchFrozen } from "../../_shared/frozen-game";
import {
  type ButtonLook,
  type Price,
  readLevel,
  readPanelParts,
  readPrices,
  upgradePoint,
} from "./alchemy-screen";
import {
  createLiquidShop,
  type LiquidShop,
  TAG_LIQUIDS,
  type TagsHeld,
} from "./liquid-shop";
import type { AlchemyMemory, Spent } from "./memory";
import type { AnswerTo, BubblesRequest } from "./planning-job";
import { saveToBuyBy } from "./save-to-buy-by";
import {
  type Bubbles,
  CannotTell,
  createBubbles,
  inAlchemy,
  type ModeDeps,
  openTab,
  readBrewing,
  SHORT_CLICK,
  steady,
  toBrewing,
  Unread,
} from "./way-in";

export type BubblesDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: BubblesRequest) => Promise<AnswerTo<BubblesRequest>>;
};

/** Times UPGRADE is clicked on a Bubble in a row with nothing bought. */
const MOST_FOR_NOTHING = 3;
/** Times in a row a Bubble shows other numbers than were planned by, before
 *  it is left out. */
const MOST_PLANS_ON_ONE = 4;
/** Bubbles left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

// ── What to do next ─────────────────────────────────────────────────────────

type Purchase = {
  kind: "buy";
  upgrade: MaterialUpgrade;
  /** By which it was planned. */
  alchemy: AlchemyData;
};
/** Nothing more to do, and why. */
type End = { kind: "end"; why: string; isKnown: boolean };
type Next = Purchase | End;

const ends = (why: string, isKnown = true): End => ({
  kind: "end",
  why,
  isKnown,
});

const whyNone = ({ stopped, notBought }: BuyPlan): End => {
  if (stopped !== null) {
    return ends(STOPPED[stopped], stopped !== "unknown");
  }
  const counts = new Map<NotBought, number>();
  for (const { why } of notBought) {
    counts.set(why, (counts.get(why) ?? 0) + 1);
  }
  const [most] = [...counts].sort(([, a], [, b]) => b - a);
  return most === undefined
    ? ends("no Bubble is in the order yet")
    : ends(
        `no Bubble of the order may be bought now, most often: ${NOT_BOUGHT[most[0]]}`,
        most[0] !== "unknown"
      );
};

const planNext = async (
  { memory, plan, save }: BubblesDeps,
  wishes: AlchemyWishes,
  leftOut: ReadonlySet<number>
): Promise<Next> => {
  // The newest one. An older one than at the start never comes.
  const latest = save.latest();
  if (latest === null) {
    return ends("there is no Save any more", false);
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  if (alchemy === null) {
    return ends("the Save holds no Alchemy", false);
  }
  const planned = await plan({
    ask: "bubbles",
    alchemy,
    wishes,
    particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
    leftOut,
  });
  const [upgrade] = planned.upgrades;
  return upgrade ? { kind: "buy", upgrade, alchemy } : whyNone(planned);
};

// ── The open Bubble ─────────────────────────────────────────────────────────

type Offer = { level: number; button: ButtonLook; prices: Price[] };

const lookAt = async (
  deps: BubblesDeps,
  bubbles: Bubbles,
  bubble: Bubble
): Promise<Omit<Offer, "prices"> | Unread> => {
  const screen = await readBrewing(deps, bubbles.pages());
  if (screen instanceof Unread) {
    return screen;
  }
  if (screen.open?.flatIndex !== bubble.flatIndex) {
    return new Unread("its panel");
  }
  const { upgrade: button } = await readPanelParts(deps.game, bubble);
  if (button === null) {
    return new Unread("UPGRADE");
  }
  const level = await readLevel(deps.game, bubble);
  return level === null ? new Unread("its level") : { level, button };
};

const readOffer = (
  deps: BubblesDeps,
  bubbles: Bubbles,
  bubble: Bubble
): Promise<Offer> =>
  steady<Offer>(deps, async () => {
    const seen = await lookAt(deps, bubbles, bubble);
    if (seen instanceof Unread) {
      return seen;
    }
    const prices = await readPrices(deps.game, bubble);
    return prices.includes(null)
      ? new Unread("the price")
      : { ...seen, prices: prices as Price[] };
  });

/** What an upgrade takes, in the order of the panel. */
type Cost = { material: Range | null; liquids: MaterialUpgrade["liquids"] };

/** With this many Bargain Tags held, as the shop shows them: a full set may
 *  also be more, which take a little more off. */
const costOf = (
  bubble: Bubble,
  level: number,
  { discounts }: AlchemyData,
  held: number
): Cost => {
  const withTags = (tags: number) =>
    materialCostRange(bubble, level, { ...discounts, tags });
  return {
    material: bubble.material && {
      least: withTags(held < FULL_SET_OF_TAGS ? held : held + 1).least,
      most: withTags(held).most,
    },
    liquids: liquidCosts(bubble, level),
  };
};

const isAsWorkedOut = (prices: Price[], { material, liquids }: Cost): boolean => {
  const paid = material ? prices.slice(1) : prices;
  const asked = material ? amountShown(prices[0]!.need) : 0;
  return (
    (material === null ||
      (asked >= amountShown(shownAmount(material.least)) &&
        asked <= amountShown(shownAmount(material.most)))) &&
    paid.length === liquids.length &&
    liquids.every(({ amount }, i) => paid[i]!.need === shownAmount(amount))
  );
};

const costText = ({ material, liquids }: Cost): string => {
  const parts = liquids.map(
    ({ liquid, amount }) => `${shownAmount(amount)} of liquid ${liquid + 1}`
  );
  if (material) {
    const [least, most] = [material.least, material.most].map(shownAmount);
    parts.unshift(
      `${least === most ? most : `${least} to ${most}`} of its material`
    );
  }
  return parts.join(" and ");
};

const pricesText = (prices: Price[], cost: Cost): string =>
  prices
    .map(({ need }, i) => {
      const liquid = cost.liquids[cost.material ? i - 1 : i]?.liquid;
      return liquid === undefined
        ? `${need} of its material`
        : `${need} of liquid ${liquid + 1}`;
    })
    .join(" and ");

const NOTHING_LESS: Spent = { particles: 0, liquids: [] };

/** How much less of each liquid the game shows than was thought. */
const liquidsLess = (
  shown: readonly (readonly [liquid: number, have: string])[],
  liquids: AlchemyData["liquids"]
): { liquid: number; amount: number }[] =>
  shown.flatMap(([liquid, have]) => {
    const thought = liquids[liquid];
    const amount =
      thought === null || thought === undefined || thought === "locked"
        ? 0
        : thought.amount - amountShown(have);
    return amount > 0 ? [{ liquid, amount }] : [];
  });

/** How much less of its material and liquids the game shows than was thought;
 *  null when it is not less. */
const holdsLess = (
  bubble: Bubble,
  prices: Price[],
  { storage, liquids }: AlchemyData
): Spent | null => {
  const [first] = prices;
  const paid = bubble.material ? prices.slice(1) : prices;
  const item = bubble.material?.item;
  const ofItem = item
    ? (storage?.[item] ?? 0) - amountShown(first!.have)
    : 0;
  const short = liquidsLess(
    bubble.liquids.map(({ liquid }, i) => [liquid, paid[i]!.have]),
    liquids
  );
  return ofItem > 0 || short.length > 0
    ? {
        ...NOTHING_LESS,
        liquids: short,
        material: item && ofItem > 0 ? { item, amount: ofItem } : null,
      }
    : null;
};

// ── The job ─────────────────────────────────────────────────────────────────

type Bought = { bubble: Bubble; upgrades: number; from: number; to: number };
type Done = { bubbles: Map<number, Bought>; tags: number };

/** "Shaquracy: 2 upgrades, level 300 to 302". */
const boughtText = ({ bubble, upgrades, from, to }: Bought): string =>
  `${bubbleLabel(bubble)}: ${times(upgrades, "upgrade")}, level ${from} to ${to}`;

const createBuyer = (
  deps: BubblesDeps,
  shop: LiquidShop,
  leaveOut: (bubble: Bubble, why: string) => void,
  done: Done
) => {
  const { game, memory, now } = deps;
  const bubbles = createBubbles(deps);
  /** As the shop last said it; null once an upgrade was sent. */
  let tags: TagsHeld | null = null;
  let plansOnOne = { bubble: -1, count: 0 };
  /** Clicks on UPGRADE that bought nothing, by Bubble. */
  const forNothing = new Map<number, number>();

  /** The game shows other numbers than were planned by. */
  const planAgain = ({ flatIndex }: Bubble): void => {
    plansOnOne =
      plansOnOne.bubble === flatIndex
        ? { bubble: flatIndex, count: plansOnOne.count + 1 }
        : { bubble: flatIndex, count: 1 };
    if (plansOnOne.count > MOST_PLANS_ON_ONE) {
      throw new CannotTell("its numbers go on changing");
    }
  };

  /** Its panel, when it is as planned with this many tags held; else null, and
   *  a new plan is needed. */
  const offerOf = async (
    bubble: Bubble,
    known: number,
    alchemy: AlchemyData,
    held: number
  ): Promise<{ offer: Offer; cost: Cost } | null> => {
    await toBrewing(deps);
    await bubbles.open(bubble);
    const offer = await readOffer(deps, bubbles, bubble);
    const { level, prices } = offer;
    if (level < known) {
      throw new CannotTell(
        `its level reads ${level}, less than the ${known} it had`
      );
    }
    memory.sawLevel(bubble.flatIndex, level, now());
    const less = holdsLess(bubble, prices, alchemy);
    if (less !== null) {
      memory.spent(less, now());
    }
    if (level > known || less !== null) {
      planAgain(bubble);
      return null;
    }
    const cost = costOf(bubble, level, alchemy, held);
    if (!isAsWorkedOut(prices, cost)) {
      const shown = pricesText(prices, cost);
      const worked = costText(cost);
      memory.priceOff({
        bubble: bubble.flatIndex,
        shown,
        worked,
        at: now(),
      });
      leaveOut(
        bubble,
        `the game asks ${shown}, and ${worked} was worked out. Nothing is bought there`
      );
      return null;
    }
    return { offer, cost };
  };

  /** The level once it rose, or as it stays. */
  const levelAfter = async (bubble: Bubble, level: number): Promise<number> => {
    const seen = await steady(
      deps,
      () => lookAt(deps, bubbles, bubble),
      (look) => look.level > level
    );
    return seen.level;
  };

  const press = async (
    bubble: Bubble,
    level: number,
    cost: Cost,
    hasTags: boolean
  ): Promise<void> => {
    const boughtToday = tags?.boughtToday ?? null;
    memory.sends(bubble.flatIndex, now());
    tags = null;
    await game.click(upgradePoint(bubble), SHORT_CLICK);
    let to = await levelAfter(bubble, level);
    if (to === level) {
      // A second click could buy at the full price if the first one still
      // comes. The game takes input in its order: once another tab shows, the
      // first one has come or is lost.
      await openTab(deps, "liquid");
      await toBrewing(deps);
      await bubbles.open(bubble);
      to = await levelAfter(bubble, level);
    }
    memory.sawLevel(bubble.flatIndex, to, now());
    plansOnOne = { bubble: -1, count: 0 };
    if (to < level) {
      throw new Error(
        `${bubbleLabel(bubble)} reads level ${to} after an upgrade at ${level}`
      );
    }
    if (to === level) {
      const count = (forNothing.get(bubble.flatIndex) ?? 0) + 1;
      forNothing.set(bubble.flatIndex, count);
      if (count === MOST_FOR_NOTHING) {
        throw new CannotTell(`nothing was bought after ${count} clicks`);
      }
      return;
    }
    forNothing.delete(bubble.flatIndex);
    memory.spent(
      {
        particles: 0,
        liquids: cost.liquids,
        material: cost.material && {
          item: bubble.material!.item,
          amount: cost.material.most,
        },
      },
      now()
    );
    const before = done.bubbles.get(bubble.flatIndex);
    done.bubbles.set(bubble.flatIndex, {
      bubble,
      upgrades: 1 + (before?.upgrades ?? 0),
      from: before?.from ?? level,
      to,
    });
    if (hasTags) {
      tags = await shop.look({ held: 0, boughtToday });
      if (tags.held > 0) {
        // Something here is not as it seems.
        throw new Error(
          `${bubbleLabel(bubble)} rose to ${to} and ${times(tags.held, "Bargain Tag")} stayed`
        );
      }
    }
  };

  /** One upgrade, or up to the point where a new plan is needed. */
  return async ({ upgrade, alchemy }: Purchase): Promise<void> => {
    const { bubble } = upgrade;
    // The plan may count on Particle upgrades of today that are not made yet.
    const known = flatLevels(alchemy.bubbleLevels)[bubble.flatIndex];
    if (!known) {
      throw new CannotTell("the Save does not say its level");
    }
    const needsTags = upgrade.noTags === null;
    let held = alchemy.discounts.tags ?? 0;
    if (needsTags) {
      tags ??= await shop.look({
        held: alchemy.discounts.tags,
        boughtToday: alchemy.tagsBoughtToday,
      });
      const less = liquidsLess(
        TAG_LIQUIDS.map((liquid, i) => [liquid, tags!.have[i]!]),
        alchemy.liquids
      );
      if (less.length > 0) {
        memory.spent({ ...NOTHING_LESS, liquids: less }, now());
      }
      if (
        less.length > 0 ||
        tags.held !== alchemy.discounts.tags ||
        tags.boughtToday !== alchemy.tagsBoughtToday
      ) {
        planAgain(bubble);
        return;
      }
      ({ held } = tags);
    }
    // Before any tag is bought: the discounts are the ones worked out.
    let ready = await offerOf(bubble, known, alchemy, held);
    if (ready === null) {
      return;
    }
    if (needsTags && held < FULL_SET_OF_TAGS) {
      tags = await shop.fill(
        { held, boughtToday: alchemy.tagsBoughtToday },
        upgrade.tagsPrice,
        (count) => {
          done.tags += count;
        }
      );
      ({ held } = tags);
      ready = await offerOf(bubble, known, alchemy, held);
      if (ready === null) {
        return;
      }
    }
    const { offer, cost } = ready;
    const isDear =
      cost.material !== null &&
      (cost.material.most >= PARTICLE_COST ||
        amountShown(offer.prices[0]!.need) >= PARTICLE_COST);
    if (isDear) {
      leaveOut(bubble, "it costs 100M or more. Nothing is bought there");
      return;
    }
    if (offer.button === "short" || offer.prices.some(({ short }) => short)) {
      leaveOut(bubble, "the game says it cannot be paid");
      return;
    }
    await press(bubble, offer.level, cost, needsTags);
  };
};

const buyThem = async (
  deps: BubblesDeps,
  wishes: AlchemyWishes,
  first: Next,
  done: Done
): Promise<End> => {
  const { log } = deps;
  await toBrewing(deps);
  /** Not touched again in this Run. */
  const leftOut = new Set<number>();
  const leaveOut = (bubble: Bubble, why: string): void => {
    leftOut.add(bubble.flatIndex);
    log("warn", `leave ${bubbleLabel(bubble)} out: ${why}`);
  };
  const buy = createBuyer(deps, createLiquidShop(deps), leaveOut, done);
  /** Bubbles in a row where it could not be told what the screen shows. */
  let inDoubt = 0;
  let next = first;
  while (next.kind === "buy") {
    try {
      await buy(next);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      leaveOut(next.upgrade.bubble, error.message);
      inDoubt++;
      if (inDoubt === MOST_IN_DOUBT) {
        throw new Error(
          `${times(inDoubt, "Bubble")} in a row could not be told`,
          { cause: error }
        );
      }
    }
    next = await planNext(deps, wishes, leftOut);
  }
  return next;
};

/** Buys the normal upgrades that may be bought now. Without any it says why
 *  and sends no input. */
export const runBubbles = async (
  given: BubblesDeps,
  settings: AlchemySettings
): Promise<void> => {
  const deps = { ...given, game: watchFrozen(given.game) };
  const { log, memory } = deps;
  memory.newStart();
  if ((await saveToBuyBy(deps)) === null) {
    return;
  }
  const wishes = wishesOf(settings);
  const first = await planNext(deps, wishes, new Set());
  if (first.kind === "end") {
    log(
      first.isKnown ? "info" : "warn",
      `no normal upgrade is bought: ${first.why}`
    );
    return;
  }
  const done: Done = { bubbles: new Map(), tags: 0 };
  let end = "it did not finish";
  try {
    await inAlchemy(deps, async (inside) => {
      end = (await buyThem(inside, wishes, first, done)).why;
    });
  } finally {
    // Also of a Run that was stopped or failed: they are bought.
    const all = [...done.bubbles.values()];
    const count = all.reduce((sum, { upgrades }) => sum + upgrades, 0);
    log(
      "info",
      `bought ${times(count, "normal upgrade")} and ${times(done.tags, "Bargain Tag")}${all.length > 0 ? ` (${all.map(boughtText).join("; ")})` : ""}: ${end}`
    );
  }
};
