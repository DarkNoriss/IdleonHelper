/**
 * What a worker can be asked about Minehead (ADR 0014, 0074), as plain data,
 * for the Script's worker and the page's alike. None of it may run on a thread
 * that has to answer.
 */
import {
  type BuyPlan,
  type BuyPlanInput,
  createBuyPlanner,
  planBuys,
} from "./buy-plan";
import { buyAhead, type LaterBuy } from "./buys-ahead";
import {
  type MineheadDoublerRanking,
  rankMineheadDoublers,
} from "./doubler-ranking";
import type { GameKit, MineheadGame } from "./game";
import { type HandTable, handTable } from "./hand-table";
import { type ChanceToWin, chanceToWin, choosePlayRule } from "./play-rule";
import type { PlayRule } from "./simulator";
import { createStrengthMeter } from "./strength";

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

/** What comes after: from `afterBuys` of a plan, the next levels. */
export type LaterRequest = {
  job: "later";
  input: BuyPlanInput;
  buys: number;
};

/** The table for playing by hand. */
export type HandRequest = {
  job: "hand";
  kit: GameKit;
  /** The Opponent's, in base damages. */
  hp: number;
};

/** Strength in base damages, against the Depth Charges of the kit. */
export type StrengthRequest = { job: "strength"; kit: GameKit };

export type DoublersRequest = { job: "doublers"; input: BuyPlanInput };

/** What each job is asked with, and what it answers. */
type Jobs = {
  playRule: [PlayRuleRequest, PlayRule];
  chance: [ChanceRequest, ChanceToWin];
  buys: [BuysRequest, BuyPlan | null];
  later: [LaterRequest, LaterBuy[] | null];
  hand: [HandRequest, HandTable];
  strength: [StrengthRequest, number];
  doublers: [DoublersRequest, MineheadDoublerRanking | null];
};

export type MineheadRequest = Jobs[keyof Jobs][0];

export type MineheadAnswer<Request extends MineheadRequest> =
  Jobs[Request["job"]][1];

export const answerMinehead = <Request extends MineheadRequest>(
  request: Request
): MineheadAnswer<Request> => answerOf(request) as MineheadAnswer<Request>;

const answerOf = (request: MineheadRequest): Jobs[keyof Jobs][1] => {
  switch (request.job) {
    case "playRule":
      return choosePlayRule(request.kit, request.game);
    case "chance":
      return chanceToWin(request.kit, request.hp);
    case "buys":
      return planBuys(request.input);
    case "later": {
      const planner = createBuyPlanner(request.input);
      return (
        planner && buyAhead(planner, planner.start, { buys: request.buys }).buys
      );
    }
    case "hand":
      return handTable(request.kit, request.hp);
    case "strength":
      return createStrengthMeter()(request.kit).strength;
    case "doublers":
      return rankMineheadDoublers(request.input);
  }
};
