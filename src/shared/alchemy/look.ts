/**
 * What there is to do in each part of an Alchemy Cycle, by a Save and what was
 * read in the game since. It plans a whole day, so it belongs in a worker (ADR
 * 0014).
 */
import type { AlchemyData, AlchemyPost } from "@/types/alchemy";
import { whyNoUpgrade } from "./buy-words";
import { whyNoBar } from "./cauldron-words";
import { whyNoLevel } from "./coin-words";
import { type AlchemyWishes, NOTHING_SEEN, planAlchemyDay } from "./day-plan";
import type { AlchemyPart, Look, PartState } from "./due";
import { OVERFLOW_BECAUSE, STORED_BECAUSE, TOO_COARSE } from "./liquid-words";
import { unusedText } from "./particle-words";
import { POSTS_BECAUSE } from "./post-words";
import { planPrismaBubbles } from "./prisma-order";
import { whyNoPrisma } from "./prisma-words";
import { shownStep } from "./shown-amount";
import { hoursToNextTier } from "./sigils";
import { areVialsUnknown, whyNoVial } from "./vial-words";

const HOUR_MS = 60 * 60_000;

export type LookFacts = {
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  prismaOrder: readonly number[];
  particleUpgradesADay: number | null;
  /** As the game shows it, null when it was not read. */
  sigilsCharge: boolean | null;
  /** Whether the full Sigils were raised, and the Save may not show it. */
  areSigilsRaised: boolean;
  /** Bubbles that get no upgrade before a new start. */
  leftOut: ReadonlySet<number>;
  /** Why the coins of the day cannot be told, or what they are. */
  coins: { atFirstLook: number; spent: number } | string;
  /** When the game data of the Save came. */
  builtAt: number;
  now: number;
};

/** When a Sigil has the charge for its next tier, with who is on it and the
 *  least one of them charges. */
const sigilDueAt = ({
  alchemy: { sigils, sigilRate, workers },
  sigilsCharge,
  areSigilsRaised,
  builtAt,
  now,
}: LookFacts): number | null => {
  const isOn = (post: AlchemyPost | null, place: number): boolean =>
    post !== null &&
    post !== "none" &&
    post.at === "sigil" &&
    post.sigil === place;
  const times = sigils.flatMap((sigil, place) => {
    const hours = hoursToNextTier(place, sigil, {
      rate: sigilRate.atLeast,
      characters: workers
        .filter(({ post }) => isOn(post, place))
        .map(({ character }) => character),
    });
    if (typeof hours !== "number" || !Number.isFinite(hours)) {
      return [];
    }
    const at = builtAt + hours * HOUR_MS;
    return (hours > 0 && sigilsCharge === false) ||
      // The tab was open since: a later Save shows what rose.
      (areSigilsRaised && at <= now)
      ? []
      : [at];
  });
  return times.length === 0 ? null : Math.min(...times);
};

const todo = (why = "there is something to do"): PartState => ({
  state: "todo",
  why,
});
const none = (why: string, isKnown = true): PartState => ({
  state: isKnown ? "nothing" : "unknown",
  why,
});

export const lookAtAlchemy = (facts: LookFacts): Look => {
  const { alchemy, wishes, prismaOrder, leftOut, coins, now } = facts;
  const day = planAlchemyDay(
    alchemy,
    { ...wishes, skipped: new Set([...wishes.skipped, ...leftOut]) },
    {
      ...NOTHING_SEEN,
      particleUpgradesADay: facts.particleUpgradesADay,
      sigilsCharge: facts.sigilsCharge,
      coinsAtFirstLook: typeof coins === "string" ? null : coins.atFirstLook,
      coinsSpentToday: typeof coins === "string" ? 0 : coins.spent,
      // The least ones: the real caps show in the game.
      caps: alchemy.liquids.map((one) =>
        one === null || one === "locked" ? null : one.cap.atLeast
      ),
    }
  );
  const left = alchemy.particleUpgradesLeft;
  const payable = day.particles?.upgrades.length ?? 0;
  const sigilAt = sigilDueAt(facts);

  const particles = (): PartState => {
    if (alchemy.boron === null) {
      return none("the Save does not say whether they are unlocked", false);
    }
    if (alchemy.boron < 1) {
      return {
        state: "locked",
        why: "Particle upgrades come with the atom Boron",
      };
    }
    if (left === null || day.particles === null) {
      return none("the Save does not say how many are left today", false);
    }
    if (payable > 0) {
      return todo();
    }
    const { unused } = day.particles;
    return left === 0
      ? none("none are left today")
      : unused
        ? none(unusedText(unused), unused.because !== "unknown")
        : none("nothing is planned");
  };
  const sigils = (): PartState =>
    sigilAt !== null && sigilAt <= now
      ? todo("a Sigil has the charge for its next tier")
      : facts.sigilsCharge === null && alchemy.sigilsCharge === null
        ? todo("only the fourth tab shows whether Sigils charge")
        : none("no Sigil has the charge for its next tier yet");
  const characters = (): PartState => {
    const { moves, because, state } = day.posts;
    return moves.length > 0
      ? todo()
      : none(
          because === null ? "nothing is planned" : POSTS_BECAUSE[because],
          state !== "unknown"
        );
  };
  const prisma = (): PartState => {
    const plan = planPrismaBubbles(alchemy, prismaOrder);
    const why = whyNoPrisma(plan, alchemy.prismaFragments, prismaOrder);
    return why === null
      ? todo()
      : none(why, plan !== null && plan.unread === null);
  };
  const cauldrons = (): PartState =>
    day.cauldrons.some(({ state }) => state === "todo")
      ? todo()
      : none(
          whyNoBar(day.cauldrons),
          day.cauldrons.every(({ state }) => state !== "unknown")
        );
  const bubbles = (): PartState => {
    if (day.normal.upgrades.length > 0) {
      return todo();
    }
    const { why, isKnown } = whyNoUpgrade(day.normal);
    return day.normal.stopped === "noLiquid3"
      ? { state: "locked", why }
      : none(why, isKnown);
  };

  // Every click has to show in what is held. Opening Alchemy is not worth it
  // for liquids that would all be left out.
  const areTooCoarse = day.overflow.spends.every(({ liquid }) => {
    const one = alchemy.liquids[liquid];
    return one && one !== "locked" && shownStep(one.amount ?? 0) > 0;
  });

  const parts: Record<AlchemyPart, PartState> = {
    sigils: sigils(),
    coins:
      typeof coins === "string"
        ? none(coins, false)
        : day.payToWin.buys.length > 0
          ? todo()
          : none(
              whyNoLevel(day.payToWin, wishes.coinShare),
              day.payToWin.state !== "unknown"
            ),
    characters: characters(),
    prisma: prisma(),
    particles: particles(),
    cauldrons: cauldrons(),
    stored:
      day.stored.because === null
        ? todo()
        : none(
            STORED_BECAUSE[day.stored.because],
            day.stored.state !== "unknown"
          ),
    vials:
      day.vials.levels.length > 0
        ? todo()
        : day.vials.state === "notUnlocked"
          ? { state: "locked", why: whyNoVial(day.vials) }
          : none(whyNoVial(day.vials), !areVialsUnknown(day.vials)),
    bubbles: bubbles(),
    overflow:
      day.overflow.because === null
        ? areTooCoarse
          ? none(TOO_COARSE)
          : todo()
        : none(
            OVERFLOW_BECAUSE[day.overflow.because],
            day.overflow.state !== "unknown"
          ),
  };
  return { parts, particles: { left: left ?? 0, payable }, sigilAt };
};
