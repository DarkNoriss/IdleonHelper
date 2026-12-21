// A Priority objective named as data (#258) carries whether its Burst is held
// (ADR 0035): a held Burst's plan is not charged for the Charcoal it frees.

import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { defaultContext, parseBoard } from "./board";
import { FIRE, fuelWorth, type StationModel } from "./optimizer";
import { plan } from "./planner";
import { type ObjectiveSpec, objectiveOf } from "./planning";

const model: StationModel = {
  maxCookTier: 36,
  fuelCap: 1e12,
  fuelGenBase: 1e8,
  slotEffectBase: 1,
  fireEffectBase: 1,
  firesOwned: [FIRE.charcoal, FIRE.barium, FIRE.copper, FIRE.lithium],
};

// Column 0 orange: the lower 20 Merges onto the upper out of the Charcoal,
// and the Wind lifts the 19 beside it.
const fires = [FIRE.charcoal, ...Array<number>(14).fill(FIRE.none)];
const board = parseBoard(["20 19 .", "20 . ."], fires);
const context = defaultContext(40, { wind: true, comboMeter: false });

const spec = (held: boolean): ObjectiveSpec => ({
  kind: "priority",
  priority: "auto",
  board,
  model,
  cookTier: 10,
  fuel: 0,
  held,
  knowledge: {
    station: parseSushiStation(sampleSave)!,
    cycles: { now: 0, summaries: [] },
  },
  comboRecord: null,
});

describe("the Priority objective as data (ADR 0035)", () => {
  it("a held Burst's Merge is not charged the hour of Charcoal it frees; one that is not held is", () => {
    const held = plan(board, context, objectiveOf(spec(true)), {
      depth: 1,
      width: 8,
    });
    if (held.kind !== "plan") {
      throw new Error("no plan");
    }
    const [merge] = held.steps;
    expect(merge).toMatchObject({ kind: "merge", from: 15, to: 0 });
    const node = {
      board: merge!.prediction,
      context: merge!.context,
      steps: held.steps,
      progressGained: held.progressGained,
      comboScore: held.comboScore,
      merges: 1,
    };
    const score = (h: boolean) => objectiveOf(spec(h)).score(node)[0]!;
    // The source's Tier 20 leaves the orange column, the Tier 21 made lands
    // in it: 19 Tiers of Charcoal, 1 % of the fuel generation each, an hour.
    const charge = 19 * (model.fuelGenBase / 100) * fuelWorth(10);
    expect(score(true) - score(false)).toBeCloseTo(charge, 6);
  });
});
