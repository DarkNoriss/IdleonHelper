// The Fill hold's claim on the real rules and planner (#261, ADR 0015; the
// shape of research #260's `sim.ts`): on the Sample Save's Board, cooking
// the Board full at `c* - 4` and then Bursting gets more Wind lifts per Cook
// than the same Cooks merged as they arrive, because a full Board has no
// empty Slot to cut a Wind chain.

import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import {
  type Board,
  contextFromSave,
  type SushiContext,
  withSushi,
} from "./board";
import { cookedFull } from "./hold";
import { saveBoard } from "./next-steps";
import {
  autoCookTier,
  COOK_RATE_BUDGET,
  emptySlots,
  fuelCost,
  objectiveFor,
  type StationModel,
  stationModelFromSave,
} from "./optimizer";
import { type Budget, plan } from "./planner";

/** The study's beam (width 16): the ranking held at the live width of 64. */
const BUDGET: Budget = { depth: 8, width: 16 };
/** Plans in one Burst round at most; a guard. */
const MAX_PLANS = 60;

const sample = () => {
  // The limited mode's Cook rate budget (#267): the ADR 0015 figures (c* - 4).
  const station = {
    ...parseSushiStation(sampleSave)!,
    cookRateBudget: COOK_RATE_BUDGET,
  };
  const board = saveBoard(station);
  const discovery = (JSON.parse(sampleSave.data.Sushi) as number[][])[5]!;
  const model = stationModelFromSave(station);
  const context = contextFromSave(
    { upgrades: station.upgradeLevels, discovery },
    board
  );
  return { board, model, context };
};

type Played = { board: Board; context: SushiContext; lifts: number };

/** Bursts with Priority Auto's objective until a plan makes no step. */
const burst = (
  board: Board,
  context: SushiContext,
  model: StationModel,
  cookTier: number,
  fuel: number
): Played => {
  let lifts = 0;
  for (let n = 0; n < MAX_PLANS; n++) {
    const result = plan(
      board,
      context,
      objectiveFor("auto", { board, model, cookTier, fuel }),
      BUDGET
    );
    if (result.kind !== "plan" || result.steps.length === 0) {
      break;
    }
    for (const s of result.steps) {
      lifts += s.lifts.length;
    }
    const last = result.steps.at(-1)!;
    board = last.prediction;
    context = last.context;
  }
  return { board, context, lifts };
};

const firstEmpty = (board: Board): number =>
  board.positions.findIndex((p) => p.kind === "slot" && p.sushi === null);

describe("the Fill hold on the Sample Save (Wind owned, 61 of 100 Slots empty)", () => {
  const { board, model, context } = sample();
  const pick = autoCookTier(model, board);
  const tier = pick.tier;
  const cooks = emptySlots(board);

  /**
   * The two ways to spend the same Cooks, about 3 s of planning together.
   * The tests below each play a part and go on where the one before stopped,
   * so none holds the whole cost; one that runs alone plays its own way there.
   */
  const play = (() => {
    let heldLifts: number | null = null;
    let at: Played = { board, context, lifts: 0 };
    let made = 0;
    return {
      /** Held: every empty Slot cooked, then the Bursts on the full Board. */
      held: (): number => {
        heldLifts ??= burst(
          cookedFull(board, tier),
          context,
          model,
          tier,
          0
        ).lifts;
        return heldLifts;
      },
      /** Merged as they arrive: one Cook, then the Bursts, with the fuel for
       *  the Cooks still to come; up to `upTo` Cooks in all. */
      arrived: (upTo: number): { made: number; lifts: number } => {
        while (made < Math.min(upTo, cooks)) {
          const slot = firstEmpty(at.board);
          if (slot < 0) {
            break;
          }
          made++;
          const cooked = withSushi(at.board, new Map([[slot, tier]]));
          const next = burst(
            cooked,
            at.context,
            model,
            tier,
            (cooks - made) * fuelCost(tier)
          );
          at = { ...next, lifts: at.lifts + next.lifts };
        }
        return { made, lifts: at.lifts };
      },
    };
  })();

  it("the Cook Script cooks at c* - 4, and a Board cooked full and then Burst lifts with the Wind", () => {
    expect(pick.offset).toBe(4);
    expect(cooks).toBe(61);
    expect(play.held()).toBeGreaterThan(0);
  }, 60_000);

  it("the same Cooks merged as they arrive: the first half of them", () => {
    expect(play.arrived(30).made).toBe(30);
  }, 60_000);

  it("a Board cooked full at c* - 4 and then Burst gets more Wind lifts per Cook than the same Cooks merged as they arrive", () => {
    const heldPerCook = play.held() / cooks;
    const { made, lifts } = play.arrived(cooks);
    const arrivedPerCook = lifts / made;

    expect(made).toBe(cooks);
    // 12.7 against 2.0 lifts per Cook when this was written.
    expect(heldPerCook).toBeGreaterThan(arrivedPerCook);
  }, 60_000);
});
