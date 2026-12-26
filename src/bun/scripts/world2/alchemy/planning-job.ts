// What the Alchemy Script asks its planning worker (ADR 0014).

import type { BubbleWishes } from "../../../../shared/alchemy/bubble-order";
import {
  type ParticlePlan,
  type ParticleStock,
  planParticleUpgrades,
} from "../../../../shared/alchemy/particle-upgrades";

export type AlchemyRequest = {
  ask: "particles";
  stock: ParticleStock;
  wishes: BubbleWishes;
};
/** null when it is not known how many are left. */
export type AlchemyAnswer = ParticlePlan | null;

export const answerAlchemy = ({
  stock,
  wishes: { goals, skipped },
}: AlchemyRequest): AlchemyAnswer =>
  planParticleUpgrades(stock, { goals, skipped });
