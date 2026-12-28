// The alert, the page and the jobs plan the same for one Save (ADR 0113).
import { describe, expect, it } from "bun:test";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../parsers/research";
import { parseWhereabouts } from "../../parsers/whereabouts";
import type { RawJson } from "../../types/raw-json";
import { planAskOf, savedResearch } from "./due-now";
import { planLensJob } from "./lens-job";
import { lensMoves } from "./lens-plan";
import { lookAt } from "./look";
import { planJob } from "./plan";
import { planShapeJob } from "./shape-job";
import { MULTIPLIER } from "./testing/known-account";

const NOW = 1_800_000_000_000;
type Research = number[][];

/** 11 Observations found, so that a plan is quick. */
const of = (change: (research: Research) => void = () => {}) => {
  const research = JSON.parse(sampleSave.data.Research) as Research;
  research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
  change(research);
  const raw = {
    ...sampleSave,
    data: { ...sampleSave.data, Research: JSON.stringify(research) },
  } as unknown as RawJson;
  const parsed = parseResearch(raw)!;
  const whereabouts = parseWhereabouts(raw);
  const save = savedResearch(parsed, whereabouts, NOW);
  return {
    account: save.saved!.account,
    lenses: parsed.lenses,
    shapes: save.shapePlaces,
    page: planJob(planAskOf(save, null)!),
    alert: lookAt(save, whereabouts, { hidden: null, trip: null }, NOW).layout,
  };
};

describe.each([
  ["as it is", of()],
  [
    "with a Lens outside the Lens panel",
    of((research) => research[5]!.splice(16, 3, 300, 200, -1)),
  ],
] as const)("a Save %s", (_, { account, lenses, shapes, page, alert }) => {
  // What a Run reads on screen, and what one measured, steer no plan.
  it.each([null, 100, 779.67])(
    "has one Lens layout on the page and in the job (multiplier %p)",
    (multiplier) => {
      const job = planLensJob({ account, lenses, multiplier, layout: null });
      expect(page.lenses.moves).toBeGreaterThan(0);
      expect(lensMoves(job.layout, page.lenses.lenses)).toBe(0);
    }
  );

  it.each([
    [null, null],
    [779.67, null],
    [779.67, MULTIPLIER],
  ] as const)(
    "has one plan of the Grid shapes (multiplier %p, measured %p)",
    (multiplier, known) => {
      const job = planShapeJob({
        job: "shapes",
        account,
        shapes,
        offeredAgain: [],
        multiplier,
        known,
        mayMeasure: false,
        layout: null,
      });
      expect(job.places.map(({ x, y }) => [x, y])).toEqual(
        page.shapes.shapes.map(({ x, y }) => [x, y])
      );
    }
  );

  it("raises the alert for what the first job does", () => {
    expect(alert!.order.length).toBeGreaterThan(0);
    const [first] = alert!.order;
    expect(
      first === "lenses" ? page.lenses.moves : page.shapes.moves.length
    ).toBeGreaterThan(0);
  });
});
