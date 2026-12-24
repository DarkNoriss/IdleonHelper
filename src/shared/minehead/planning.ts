/**
 * What a worker can be asked about Minehead (ADR 0014, 0074), as plain data,
 * for the Script's worker and the page's alike. None of it may run on a thread
 * that has to answer.
 */
import { type BuyPlan, type BuyPlanInput, planBuys } from "./buy-plan";
import type { GameKit, MineheadGame } from "./game";
import { type ChanceToWin, chanceToWin, choosePlayRule } from "./play-rule";
import type { PlayRule } from "./simulator";

export type PlayRuleRequest = {
  job: "playRule";
  kit: GameKit;
  /** HP in base damages. */
  game: MineheadGame;
};

export type ChanceRequest = {
  job: "chance";
  kit: GameKit;
  /** The Opponent's, in base damages. */
  hp: number;
};

export type BuysRequest = { job: "buys"; input: BuyPlanInput };

export type MineheadRequest = PlayRuleRequest | ChanceRequest | BuysRequest;

export type MineheadAnswer<Request extends MineheadRequest> =
  Request extends PlayRuleRequest
    ? PlayRule
    : Request extends ChanceRequest
      ? ChanceToWin
      : BuyPlan | null;

export const answerMinehead = <Request extends MineheadRequest>(
  request: Request
): MineheadAnswer<Request> => answerOf(request) as MineheadAnswer<Request>;

const answerOf = (
  request: MineheadRequest
): PlayRule | ChanceToWin | BuyPlan | null => {
  switch (request.job) {
    case "playRule":
      return choosePlayRule(request.kit, request.game);
    case "chance":
      return chanceToWin(request.kit, request.hp);
    case "buys":
      return planBuys(request.input);
  }
};
