// The `particles` mode (#699): the day's Particle upgrades down the Bubble
// order. What goes where is `planParticleUpgrades`'s to say; it is asked again
// after each Bubble, with what was read there.
//
// Particles and liquid are gone for good, so nothing is bought before the
// panel, its level, the upgrades left and the price are read and are those
// that were worked out. What counts afterwards is what moved, not what was
// sent (docs/game-input.md).

import { bubbleLabel } from "../../../../shared/alchemy/bubble-labels";
import type { Bubble } from "../../../../shared/alchemy/bubbles";
import {
  type ParticlePlan,
  type ParticlePrice,
  particlePriceAt,
  particleStockOf,
} from "../../../../shared/alchemy/particle-upgrades";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  amountShown,
  shownAmount,
} from "../../../../shared/alchemy/shown-amount";
import type { AlchemyData } from "../../../../types/alchemy";
import type { SaveSnapshot } from "../../../save/save-holder";
import { watchFrozen } from "../../_shared/frozen-game";
import {
  type ButtonLook,
  PARTICLE_CLICK,
  type Price,
  readLevel,
  readPanelParts,
  readParticlePart,
} from "./alchemy-screen";
import type { AlchemyMemory, Spent } from "./memory";
import type { AlchemyAnswer, AlchemyRequest } from "./planning-job";
import {
  type Bubbles,
  CannotTell,
  createBubbles,
  inAlchemy,
  type ModeDeps,
  readBrewing,
  SHORT_CLICK,
  steady,
  toBrewing,
  Unread,
} from "./way-in";

export type ParticlesDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: AlchemyRequest) => Promise<AlchemyAnswer>;
};

/** The first upgrade of a Bubble goes alone, the others so many at a time. */
const BURST = 10;
const BETWEEN_CLICKS_MS = 50;
/** Times upgrades are sent in a row with nothing moved. */
const MOST_FOR_NOTHING = 3;
/** Times in a row a Bubble shows other numbers than were planned by, before
 *  it is left out. The first read of the game nearly always does it once. */
const MOST_PLANS_ON_ONE = 3;
/** Bubbles left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;
/** Longer than the 5 minutes a Save may lag. */
const NEWER_SAVE_MS = 6 * 60_000;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const WHY_UNUSED: Record<
  NonNullable<ParticlePlan["unused"]>["because"],
  string
> = {
  tooFewParticles: "too few particles",
  tooLittleLiquid: "too little liquid",
  noOpenBubble: "no Bubble of the order is dear enough",
  unknown: "the Save does not say enough to pay for one",
};

const unusedText = ({
  count,
  because,
  shortLiquids,
}: NonNullable<ParticlePlan["unused"]>): string =>
  `${times(count, "Particle upgrade")} ${count === 1 ? "stays" : "stay"} unused: ${WHY_UNUSED[because]}${
    because === "tooLittleLiquid"
      ? ` (${shortLiquids.map((one) => `liquid ${one + 1}`).join(", ")})`
      : ""
  }`;

// ── What to do next ─────────────────────────────────────────────────────────

/** A Save that may be bought by, waited for if need be. null, and said why,
 *  when none came. */
const saveToBuyBy = async ({
  log,
  memory,
  now,
  save,
}: ParticlesDeps): Promise<SaveSnapshot | null> => {
  if (save.latest() === null) {
    log("warn", "nothing done: no Save yet, sign in to sync one");
    return null;
  }
  let hasSaid = false;
  for (const end = now() + NEWER_SAVE_MS; ;) {
    const latest = save.latest();
    const tooOld =
      latest === null ? "app" : memory.tooOldFor(memory.builtAt(latest));
    if (latest !== null && tooOld === null) {
      return latest;
    }
    const start = `the ${tooOld} was started`;
    if (!hasSaid) {
      log("info", `wait for a Save from after ${start}`);
      hasSaid = true;
    }
    const left = end - now();
    if (
      left <= 0 ||
      (await save.waitForNewer(latest?.receivedAt ?? 0, {
        timeoutMs: left,
      })) === null
    ) {
      log("warn", `nothing done: no Save came from after ${start}`);
      return null;
    }
  }
};

type Purchase = {
  kind: "buy";
  bubble: Bubble;
  upgrades: number;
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

const planNext = async (
  deps: ParticlesDeps,
  { goals, skipped }: ReturnType<typeof wishesOf>,
  leftOut: ReadonlySet<number>
): Promise<Next> => {
  const { memory, plan, save } = deps;
  // The newest one. An older one than at the start never comes.
  const latest = save.latest();
  if (latest === null) {
    return ends("there is no Save any more", false);
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  if (alchemy === null) {
    return ends("the Save holds no Alchemy", false);
  }
  const { boron, particleUpgradesLeft: left } = alchemy;
  if (boron === null) {
    return ends("the Save does not say whether they are unlocked", false);
  }
  if (boron < 1) {
    return ends("they are not unlocked, they come with the atom Boron");
  }
  if (left === null) {
    return ends("the Save does not say how many are left today", false);
  }
  if (left === 0) {
    return ends("none are left today");
  }
  const planned = await plan({
    ask: "particles",
    stock: particleStockOf(alchemy),
    wishes: { goals, skipped: new Set([...skipped, ...leftOut]) },
  });
  const first = planned?.upgrades[0]?.bubble;
  if (planned === null || first === undefined) {
    return ends(
      planned?.unused ? unusedText(planned.unused) : "nothing is planned",
      planned?.unused?.because !== "unknown"
    );
  }
  return {
    kind: "buy",
    bubble: first,
    // All of the plan's for it: another order gives the same levels.
    upgrades: planned.upgrades.filter(
      ({ bubble }) => bubble.flatIndex === first.flatIndex
    ).length,
    alchemy,
  };
};

// ── The open Bubble ─────────────────────────────────────────────────────────

type Look = {
  level: number;
  left: number;
  button: ButtonLook;
};
type Offer = Look & { particles: Price; liquid: Price };

/** The panel of this Bubble, with nothing clicked. "none" when the game offers
 *  no Particle upgrade on it. */
const lookAt = async (
  deps: ParticlesDeps,
  bubbles: Bubbles,
  bubble: Bubble
): Promise<(Look & Partial<Offer>) | "none" | Unread> => {
  const { game } = deps;
  const screen = await readBrewing(deps, bubbles.pages());
  if (screen instanceof Unread) {
    return screen;
  }
  if (screen.open?.flatIndex !== bubble.flatIndex) {
    return new Unread("its panel");
  }
  const { particle: button } = await readPanelParts(game, bubble);
  if (button === null) {
    return new Unread("the Particle button");
  }
  if (button === "none") {
    return "none";
  }
  const level = await readLevel(game, bubble);
  if (level === null) {
    return new Unread("its level");
  }
  const { left, particles, liquid } = await readParticlePart(game);
  if (left === null) {
    return new Unread("the number of Particle upgrades left");
  }
  return {
    level,
    left,
    button,
    ...(particles && { particles }),
    ...(liquid && { liquid }),
  };
};

const readOffer = async (
  deps: ParticlesDeps,
  bubbles: Bubbles,
  bubble: Bubble
): Promise<Offer | "none"> =>
  steady<Offer | "none">(deps, async () => {
    const seen = await lookAt(deps, bubbles, bubble);
    if (seen === "none" || seen instanceof Unread) {
      return seen;
    }
    const { particles, liquid } = seen;
    return particles && liquid
      ? { ...seen, particles, liquid }
      : new Unread("the price");
  });

type Asked = { particles: string; liquid: string };

const askedText = ({ particles, liquid }: Asked): string =>
  `${particles} particles and ${liquid} liquid`;

const rangeShown = ({ least, most }: ParticlePrice["particles"]): string =>
  shownAmount(least) === shownAmount(most)
    ? shownAmount(most)
    : `${shownAmount(least)} to ${shownAmount(most)}`;

const workedOut = ({ particles, liquids }: ParticlePrice): Asked => ({
  particles: rangeShown(particles),
  liquid: shownAmount(liquids[0]!.amount),
});

/** Whether the game asks what was worked out, as it prints it. */
const isAsWorkedOut = (
  { particles, liquid }: Offer,
  { particles: { least, most }, liquids }: ParticlePrice
): boolean => {
  const asked = amountShown(particles.need);
  return (
    asked >= amountShown(shownAmount(least)) &&
    asked <= amountShown(shownAmount(most)) &&
    liquid.need === shownAmount(liquids[0]!.amount)
  );
};

/** What this many upgrades took from a level on: at the most, as each may have
 *  given a level more than the others. */
const spentOn = (
  bubble: Bubble,
  from: number,
  to: number,
  upgrades: number,
  alchemy: AlchemyData
): Spent => {
  let particles = 0;
  const liquids: { liquid: number; amount: number }[] = [];
  for (let i = 0; i < upgrades; i++) {
    const level = from + Math.floor(((to - from) * i) / upgrades);
    const price = particlePriceAt(bubble, level, alchemy.discounts);
    particles += price.particles.most;
    liquids.push(...price.liquids);
  }
  return { particles, liquids };
};

type Bought = { bubble: Bubble; upgrades: number; from: number; to: number };

/** Buys up to `wanted` upgrades on the open Bubble, whose offer was read and is
 *  right. Calls `onMoved` for each part of them as soon as it is read. */
const buy = async (
  deps: ParticlesDeps,
  bubbles: Bubbles,
  {
    bubble,
    alchemy,
    wanted,
  }: {
    bubble: Bubble;
    alchemy: AlchemyData;
    wanted: number;
  },
  offer: Offer,
  onMoved: (bought: Bought) => void
): Promise<void> => {
  const { game, log, memory, now, wait } = deps;
  let state: Look = offer;
  let rest = wanted;
  let forNothing = 0;
  while (rest > 0) {
    // Until one has landed as it should, no more than one goes out.
    const sent = rest === wanted ? 1 : Math.min(BURST, rest);
    const { level, left } = state;
    memory.sends(bubble.flatIndex, now());
    for (let i = 0; i < sent; i++) {
      if (i > 0) {
        await wait(BETWEEN_CLICKS_MS);
      }
      await game.click(PARTICLE_CLICK, SHORT_CLICK);
    }
    const seen = await steady<Look | "none">(
      deps,
      async () => {
        const look = await lookAt(deps, bubbles, bubble);
        return look === "none" || look instanceof Unread
          ? look
          : { level: look.level, left: look.left, button: look.button };
      },
      // Every upgrade gives a level or more.
      (look) =>
        look !== "none" &&
        look.left <= left - sent &&
        look.level >= level + left - look.left
    );
    if (seen === "none") {
      throw new CannotTell("its Particle button went away");
    }
    const moved = left - seen.left;
    memory.sawUpgradesLeft(seen.left, now());
    if (moved > 0) {
      memory.spent(
        spentOn(bubble, level, Math.max(level, seen.level), moved, alchemy),
        now()
      );
    }
    if (moved > 0 && seen.level < level + moved) {
      // They went somewhere else, so nothing here is as it seems.
      throw new Error(
        `${times(moved, "Particle upgrade")} went and ${bubbleLabel(bubble)} did not rise by it`
      );
    }
    memory.sawLevel(bubble.flatIndex, seen.level, now());
    if (moved > 0) {
      onMoved({ bubble, upgrades: moved, from: level, to: seen.level });
    }
    if (moved < 0 || moved > sent) {
      log(
        "info",
        moved < 0
          ? `there are more Particle upgrades left than before: plan again`
          : `${moved} Particle upgrades went, ${sent} were sent: plan again`
      );
      return;
    }
    if (seen.button === "short") {
      // The rest cannot be paid, by the game's own word.
      return;
    }
    forNothing = moved === 0 ? forNothing + 1 : 0;
    if (forNothing === MOST_FOR_NOTHING) {
      throw new CannotTell(
        `nothing moved after ${forNothing} times of sending upgrades`
      );
    }
    rest -= moved;
    state = seen;
  }
};

// ── The job ─────────────────────────────────────────────────────────────────

/** "Shaquracy: 12 upgrades, level 300 to 324". */
const boughtText = ({ bubble, upgrades, from, to }: Bought): string =>
  `${bubbleLabel(bubble)}: ${times(upgrades, "upgrade")}, level ${from} to ${to}`;

const useThem = async (
  deps: ParticlesDeps,
  wishes: ReturnType<typeof wishesOf>,
  first: Next,
  done: Map<number, Bought>
): Promise<End> => {
  const { log, memory, now } = deps;
  await toBrewing(deps);
  const bubbles = createBubbles(deps);
  /** Not touched again in this Run. */
  const leftOut = new Set<number>();
  const leaveOut = (bubble: Bubble, why: string): void => {
    leftOut.add(bubble.flatIndex);
    log("warn", `leave ${bubbleLabel(bubble)} out: ${why}`);
  };
  /** Bubbles in a row where it could not be told what the screen shows. */
  let inDoubt = 0;
  let plansOnOne = { bubble: -1, count: 0 };

  /** One Bubble, up to the point where a new plan is needed. */
  const upgrade = async ({
    bubble,
    upgrades,
    alchemy,
  }: Purchase): Promise<void> => {
    await bubbles.open(bubble);
    const offer = await readOffer(deps, bubbles, bubble);
    const known = particleStockOf(alchemy).levels[bubble.flatIndex]!;
    const off = (shown: string, price: ParticlePrice) => {
      const worked = askedText(workedOut(price));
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
    };
    if (offer === "none") {
      off(
        "no particles at all",
        particlePriceAt(bubble, known, alchemy.discounts)
      );
      return;
    }
    const { level, left, button, particles, liquid } = offer;
    if (level < known) {
      throw new CannotTell(
        `its level reads ${level}, less than the ${known} it had`
      );
    }
    memory.sawLevel(bubble.flatIndex, level, now());
    memory.sawUpgradesLeft(left, now());
    if (level > known || left !== alchemy.particleUpgradesLeft) {
      plansOnOne =
        plansOnOne.bubble === bubble.flatIndex
          ? { ...plansOnOne, count: plansOnOne.count + 1 }
          : { bubble: bubble.flatIndex, count: 1 };
      if (plansOnOne.count > MOST_PLANS_ON_ONE) {
        throw new CannotTell("its numbers go on changing");
      }
      return;
    }
    const price = particlePriceAt(bubble, level, alchemy.discounts);
    if (!isAsWorkedOut(offer, price)) {
      off(askedText({ particles: particles.need, liquid: liquid.need }), price);
      return;
    }
    if (button === "short" || particles.short || liquid.short) {
      leaveOut(bubble, "the game says it cannot be paid");
      // What is held is less than was thought.
      const { particles: held, liquids } = particleStockOf(alchemy);
      const [first] = price.liquids;
      memory.spent(
        {
          particles: Math.max(0, held! - amountShown(particles.have)),
          liquids: [
            {
              liquid: first!.liquid,
              amount: Math.max(
                0,
                liquids[first!.liquid]! - amountShown(liquid.have)
              ),
            },
          ],
        },
        now()
      );
      return;
    }
    await buy(
      deps,
      bubbles,
      { bubble, alchemy, wanted: upgrades },
      offer,
      (bought) => {
        const before = done.get(bubble.flatIndex);
        done.set(bubble.flatIndex, {
          ...bought,
          upgrades: bought.upgrades + (before?.upgrades ?? 0),
          from: before?.from ?? bought.from,
        });
      }
    );
  };

  let next = first;
  while (next.kind === "buy") {
    try {
      await upgrade(next);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      leaveOut(next.bubble, error.message);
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

/** Uses the Particle upgrades left today, as many as can be. Without any it
 *  says why and sends no input. */
export const runParticles = async (
  given: ParticlesDeps,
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
      `no Particle upgrade is used: ${first.why}`
    );
    return;
  }
  const done = new Map<number, Bought>();
  let end = "it did not finish";
  try {
    await inAlchemy(deps, async (inside) => {
      end = (await useThem(inside, wishes, first, done)).why;
    });
  } finally {
    // Also of a Run that was stopped or failed: they are bought.
    const all = [...done.values()];
    const used = all.reduce((sum, { upgrades }) => sum + upgrades, 0);
    log(
      "info",
      `used ${times(used, "Particle upgrade")}${all.length > 0 ? ` (${all.map(boughtText).join("; ")})` : ""}: ${end}`
    );
  }
};
