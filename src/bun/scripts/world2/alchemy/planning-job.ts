// What the Alchemy Script asks its planning worker (ADR 0014).

import type { BuyPlan } from "../../../../shared/alchemy/bubble-buys";
import type { BubbleWishes } from "../../../../shared/alchemy/bubble-order";
import {
  type CauldronPlan,
  planCauldrons,
} from "../../../../shared/alchemy/cauldron-jobs";
import {
  type AlchemyWishes,
  type DayPlan,
  NOTHING_SEEN,
  planAlchemyDay,
} from "../../../../shared/alchemy/day-plan";
import type { Look } from "../../../../shared/alchemy/due";
import { type LookFacts, lookAtAlchemy } from "../../../../shared/alchemy/look";
import {
  type ParticlePlan,
  type ParticleStock,
  planParticleUpgrades,
} from "../../../../shared/alchemy/particle-upgrades";
import {
  type PayToWinPlan,
  type PayToWinUpgrade,
  withPaidLevel,
} from "../../../../shared/alchemy/pay-to-win";
import type { PostsPlan } from "../../../../shared/alchemy/posts";
import {
  type PrismaPlan,
  planNamedPrisma,
  planPrismaBubbles,
} from "../../../../shared/alchemy/prisma-order";
import type { VialPlan } from "../../../../shared/alchemy/vial-jobs";
import type {
  AlchemyData,
  PayToWin,
  SavedCauldron,
} from "../../../../types/alchemy";

export type ParticlesRequest = {
  ask: "particles";
  stock: ParticleStock;
  wishes: BubbleWishes;
};
/** The day's normal upgrades, as the page plans them: what the other jobs take
 *  before them is left. */
export type BubblesRequest = {
  ask: "bubbles";
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  particleUpgradesADay: number | null;
  /** Left out of the normal upgrades only. */
  leftOut: ReadonlySet<number>;
};

/** Who has to move, by the day the page plans: a liquid that Particle upgrades
 *  lack gets one more. */
export type PostsRequest = {
  ask: "posts";
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  particleUpgradesADay: number | null;
  /** As the game shows it, null when it was not read. */
  sigilsCharge: boolean | null;
  /** Characters that keep their place. */
  stays?: readonly number[];
};

/** What goes into Cap and Rate, by what all the other jobs of the day leave. */
export type LiquidsRequest = {
  ask: "liquids";
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  particleUpgradesADay: number | null;
  /** Of each liquid; null is not known. */
  caps: readonly (number | null)[];
};
export type LiquidsPlan = Pick<DayPlan, "stored" | "overflow">;

/** The Vial levels, by what the Particle upgrades and stored progress leave. */
export type VialsRequest = {
  ask: "vials";
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  particleUpgradesADay: number | null;
  leftOut: ReadonlySet<number>;
};

/** What the next bar of each cauldron goes into. */
export type CauldronsRequest = {
  ask: "cauldrons";
  cauldrons: readonly SavedCauldron[];
  payToWin: PayToWin;
};

/** The Pay 2 Win levels, by what the day's share of the coins leaves. */
export type CoinsRequest = {
  ask: "coins";
  alchemy: AlchemyData;
  wishes: AlchemyWishes;
  coinsAtFirstLook: number;
  coinsSpentToday: number;
  leftOut: readonly PayToWinUpgrade[];
};

/** The Prisma bubbles that the page named. */
export type PrismaRequest = {
  ask: "prisma";
  alchemy: AlchemyData;
  order: readonly number[];
  named: readonly number[];
};
export type PrismaAnswer = {
  named: ReturnType<typeof planNamedPrisma>;
  /** What the order says by now, for the reason when none is made. */
  byOrder: PrismaPlan | null;
};

/** What there is to do in each part, for Alchemy Auto (#709). */
export type LookRequest = LookFacts & { ask: "look" };

export type AlchemyRequest =
  | LookRequest
  | ParticlesRequest
  | BubblesRequest
  | PostsRequest
  | LiquidsRequest
  | PrismaRequest
  | VialsRequest
  | CauldronsRequest
  | CoinsRequest;
type Answers = {
  look: Look;
  /** null when it is not known how many are left. */
  particles: ParticlePlan | null;
  bubbles: BuyPlan;
  posts: PostsPlan;
  liquids: LiquidsPlan;
  prisma: PrismaAnswer;
  vials: VialPlan;
  cauldrons: CauldronPlan[];
  coins: PayToWinPlan;
};
export type AnswerTo<Request extends AlchemyRequest> = Answers[Request["ask"]];
export type AlchemyAnswer = AnswerTo<AlchemyRequest>;

const answer = (request: AlchemyRequest): AlchemyAnswer => {
  if (request.ask === "look") {
    return lookAtAlchemy(request);
  }
  if (request.ask === "particles") {
    const { goals, skipped } = request.wishes;
    return planParticleUpgrades(request.stock, { goals, skipped });
  }
  if (request.ask === "prisma") {
    const { alchemy, order, named } = request;
    return {
      named: planNamedPrisma(alchemy, order, named),
      byOrder: planPrismaBubbles(alchemy, order),
    };
  }
  if (request.ask === "cauldrons") {
    return planCauldrons(request.cauldrons, request.payToWin);
  }
  if (request.ask === "coins") {
    const { coinsAtFirstLook, coinsSpentToday, leftOut } = request;
    return planAlchemyDay(
      {
        ...request.alchemy,
        payToWin: leftOut.reduce(
          (levels, upgrade) => withPaidLevel(levels, upgrade, "highest"),
          request.alchemy.payToWin
        ),
      },
      request.wishes,
      { ...NOTHING_SEEN, coinsAtFirstLook, coinsSpentToday }
    ).payToWin;
  }
  const { alchemy, wishes, particleUpgradesADay } = request;
  if (request.ask === "posts") {
    return planAlchemyDay(alchemy, wishes, {
      ...NOTHING_SEEN,
      particleUpgradesADay,
      sigilsCharge: request.sigilsCharge,
      stays: request.stays,
    }).posts;
  }
  if (request.ask === "vials") {
    return planAlchemyDay(
      alchemy,
      {
        ...wishes,
        skippedVials: new Set([...wishes.skippedVials, ...request.leftOut]),
      },
      { ...NOTHING_SEEN, particleUpgradesADay }
    ).vials;
  }
  if (request.ask === "liquids") {
    const { stored, overflow } = planAlchemyDay(alchemy, wishes, {
      ...NOTHING_SEEN,
      particleUpgradesADay,
      caps: request.caps,
    });
    return { stored, overflow };
  }
  return planAlchemyDay(alchemy, wishes, {
    ...NOTHING_SEEN,
    particleUpgradesADay,
    notNormal: request.leftOut,
  }).normal;
};

export const answerAlchemy = <Request extends AlchemyRequest>(
  request: Request
): AnswerTo<Request> => answer(request) as AnswerTo<Request>;
