import { describe, expect, it } from "bun:test";
import type { GridShape } from "@/types/research";
import { expPerHour, lensSum, type ResearchAccount } from "./rules";
import {
  layoutFault,
  ownedShapes,
  planShapeJob,
  type ShapeJobRequest,
  withOwners as owning,
} from "./shape-job";
import { samePlace } from "./shape-moves";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
  SCREEN_RATE,
  withFewFound,
  withOwners,
} from "./testing/known-account";

const FROM = RESEARCH.shapes.slice(0, 4);
const MICROSQUARE = 2;

const ask = (change: Partial<ShapeJobRequest> = {}) =>
  planShapeJob({
    job: "shapes",
    account: KNOWN,
    shapes: FROM,
    offeredAgain: [],
    multiplier: SCREEN_RATE / lensSum(KNOWN).value,
    known: MULTIPLIER,
    mayMeasure: true,
    layout: null,
    ...change,
  });
const rateOf = (owners: readonly (number | null)[]): number =>
  Math.round(
    expPerHour({ ...KNOWN, squares: owning(KNOWN.squares, owners) }, MULTIPLIER)
      .value
  );
const moved = (places: Record<number, Partial<GridShape>>) =>
  FROM.map((place, i) => ({ ...place, ...places[i] }));

describe("measuring the Additive part", () => {
  it("takes the shape whose squares no other touches away and back", () => {
    const job = ask({ known: null });
    expect(job.kind).toBe("measure");
    expect(job.moves.map(({ shape, kind }) => [shape, kind])).toEqual([
      [MICROSQUARE, "aside"],
      [MICROSQUARE, "place"],
    ]);
    expect(job.places).toEqual(FROM);
    const [away, back] = job.moves;
    // Both rates are those seen on screen (#365).
    expect(away!.states.map(({ owners }) => rateOf(owners))).toEqual([
      8_922_115,
    ]);
    expect(back!.states.map(({ owners }) => rateOf(owners))).toEqual([
      SCREEN_RATE,
    ]);
    expect(job.planned).toEqual([0]);
  });

  it("is left out when it is known, not asked for, or no shape tells it", () => {
    // A given layout is played as it is, so no plan is searched for.
    const layout = { places: FROM, given: true };
    expect(ask({ layout, known: null }).kind).toBe("measure");
    expect(ask({ layout }).kind).toBe("place");
    expect(ask({ layout, known: null, mayMeasure: false }).kind).toBe("place");
    const none: ResearchAccount = {
      ...KNOWN,
      squares: KNOWN.squares.map((square) => ({ ...square, shape: null })),
    };
    expect(ask({ known: null, account: none, shapes: [] })).toEqual({
      kind: "place",
      moves: [],
      places: [],
      planned: [],
    });
  });
});

describe("placing the Grid shapes", () => {
  it("plays the plan for the Lenses as they lie", () => {
    const job = ask();
    expect(job.moves.map(({ shape, kind }) => [shape, kind])).toEqual([
      [1, "place"],
    ]);
    expect(job.planned).toEqual([0]);
  });

  it("plays a given layout whatever it earns", () => {
    const places = moved({ 2: { x: 500, y: 300 } });
    const job = ask({ layout: { places, given: true } });
    expect(job.places).toEqual(places);
    expect(rateOf(job.moves.at(-1)!.states[0]!.owners)).toBeLessThan(
      SCREEN_RATE
    );
  });

  it("finishes what an earlier Run left", () => {
    const { places } = ask();
    expect(ask({ layout: { places, given: false } }).places).toEqual(places);
  });

  it("leaves what an earlier Run left when more can be had", () => {
    const worse = moved({ 2: { x: 500, y: 300 } });
    // Both layouts are planned, so on an account that is quick to plan.
    const account = withFewFound(KNOWN);
    const job = ask({
      account,
      multiplier:
        expPerHour(account, MULTIPLIER).value / lensSum(account).value,
      layout: { places: worse, given: false },
    });
    expect(job.kind).toBe("place");
    expect(samePlace(job.places[2]!, FROM[2]!)).toBe(true);
  });

  it("names every state a press before a drag can lead to", () => {
    // Square 89 is the circle's to take: it has no shape, and the hexagon
    // lies on it too. A pass where the circle lies takes it before it leaves.
    const account = withOwners(KNOWN, { 89: null });
    const [move] = ask({
      account,
      offeredAgain: [],
      layout: { places: moved({ 1: { x: 184, y: 164 } }), given: true },
    }).moves;
    expect(move!.states.length).toBeGreaterThan(1);
    expect(move!.states.every(({ after }) => after.includes(0))).toBe(true);
  });
});

describe("a layout from the dev command server", () => {
  it("is refused with the reason", () => {
    expect(layoutFault(FROM, 4)).toBeNull();
    const at = (x: unknown, y: unknown) => [...FROM.slice(0, 3), { x, y }];
    for (const [places, why] of [
      ["no list", "each of the 4 Grid shapes"],
      [FROM.slice(0, 3), "each of the 4 Grid shapes"],
      [at(1.5, 40), "Grid shape 4 is not two whole numbers"],
      [at(undefined, 40), "Grid shape 4 is not two whole numbers"],
      [at(600, 40), "Grid shape 4 cannot lie at 600, 40"],
      [at(40, 350), "Grid shape 4 cannot lie at 40, 350"],
      [at(FROM[0]!.x, FROM[0]!.y), "at one place"],
    ] as const) {
      expect(layoutFault(places, 4)).toContain(why);
    }
  });
});

it("counts a Grid shape that a square shows, whatever gave it", () => {
  // Level 68 gives three; the fourth comes from a bonus that is not known.
  expect(ownedShapes({ ...KNOWN, bonuses: {} })).toBe(4);
});
