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

export type AlchemyRequest = ParticlesRequest | BubblesRequest;
/** For particles null when it is not known how many are left. */
export type AnswerTo<Request extends AlchemyRequest> =
  Request extends BubblesRequest ? BuyPlan : ParticlePlan | null;
export type AlchemyAnswer = AnswerTo<AlchemyRequest>;

const answer = (request: AlchemyRequest): AlchemyAnswer => {
  if (request.ask === "particles") {
    const { goals, skipped } = request.wishes;
    return planParticleUpgrades(request.stock, { goals, skipped });
  }
  const { alchemy, wishes, particleUpgradesADay, leftOut } = request;
  return planAlchemyDay(alchemy, wishes, {
    ...NOTHING_SEEN,
    particleUpgradesADay,
    notNormal: leftOut,
  }).normal;
};

export const answerAlchemy = <Request extends AlchemyRequest>(
  request: Request
): AnswerTo<Request> => answer(request) as AnswerTo<Request>;
