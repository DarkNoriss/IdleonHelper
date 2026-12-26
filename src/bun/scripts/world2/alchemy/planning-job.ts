// What the Alchemy Script asks its planning worker (ADR 0014).

import type { BuyPlan } from "../../../../shared/alchemy/bubble-buys";
import type { BubbleWishes } from "../../../../shared/alchemy/bubble-order";
import {
  type AlchemyWishes,
  NOTHING_SEEN,
  planAlchemyDay,
} from "../../../../shared/alchemy/day-plan";
import {
  type ParticlePlan,
  type ParticleStock,
  planParticleUpgrades,
} from "../../../../shared/alchemy/particle-upgrades";
import type { PostsPlan } from "../../../../shared/alchemy/posts";
import type { AlchemyData } from "../../../../types/alchemy";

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

export type AlchemyRequest = ParticlesRequest | BubblesRequest | PostsRequest;
type Answers = {
  /** null when it is not known how many are left. */
  particles: ParticlePlan | null;
  bubbles: BuyPlan;
  posts: PostsPlan;
};
export type AnswerTo<Request extends AlchemyRequest> = Answers[Request["ask"]];
export type AlchemyAnswer = AnswerTo<AlchemyRequest>;

const answer = (request: AlchemyRequest): AlchemyAnswer => {
  if (request.ask === "particles") {
    const { goals, skipped } = request.wishes;
    return planParticleUpgrades(request.stock, { goals, skipped });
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
  return planAlchemyDay(alchemy, wishes, {
    ...NOTHING_SEEN,
    particleUpgradesADay,
    notNormal: request.leftOut,
  }).normal;
};

export const answerAlchemy = <Request extends AlchemyRequest>(
  request: Request
): AnswerTo<Request> => answer(request) as AnswerTo<Request>;
