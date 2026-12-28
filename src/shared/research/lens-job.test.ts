import { describe, expect, test } from "bun:test";
import type { Lens } from "@/types/research";
import {
  agrees,
  jobTo,
  planLensJob,
  provingLines,
  type LensJob,
} from "./lens-job";
import { assumedMultiplier } from "./lens-plan";
import { expPerHour, lensSum } from "./rules";
import {
  KNOWN,
  MULTIPLIER as OUTSIDE,
  RESEARCH,
  SCREEN_RATE,
  withFewFound,
} from "./testing/known-account";
import { planWeekLenses } from "./week-plan";

const MULTIPLIER = SCREEN_RATE / lensSum(KNOWN).value;

const place = (
  slot: number,
  observation: number | null,
  lenses: readonly Lens[] = RESEARCH.lenses
): Lens[] =>
  lenses.map((lens, i) => (i === slot ? { ...lens, observation } : lens));

const job = (
  layout: readonly Lens[],
  lenses: readonly Lens[] = RESEARCH.lenses
): LensJob =>
  jobTo(layout, {
    account: { ...KNOWN, counted: undefined, lenses },
    lenses: [...lenses],
    multiplier: MULTIPLIER,
  });

const slotOf = (kind: string, observation: number): number =>
  RESEARCH.lenses.findIndex(
    (lens) => lens.kind === kind && lens.observation === observation
  );

describe("what the Research screen should say", () => {
  test("the rate now is the one it was measured from", () => {
    expect(job(RESEARCH.lenses).rateNow).toBe(SCREEN_RATE);
  });

  // Read in #365: a Glass off Observation 13 cost 7.8412%, on the clipboard.
  test("a Glass off Observation 13 leaves the rate seen on Frame 20", () => {
    const off = place(slotOf("magnifyingGlass", 13), null);
    expect(job(off).rateAfter).toBe(12_262_061);
  });

  test("the panel of a Glass's target tells whether it arrived", () => {
    const [step] = job(place(slotOf("magnifyingGlass", 13), 0)).steps;
    // Seen on Frame 40: 8,474 EXP per hour on Observation 0.
    expect(step!.arrives).toEqual({
      line: "research",
      observation: 0,
      before: 0,
      after: 8474,
      gone: 0,
    });
  });

  test("the panel a Glass leaves tells whether it is still there", () => {
    const [step] = job(place(slotOf("magnifyingGlass", 13), 0)).steps;
    expect(step!.leaves).toMatchObject({ line: "research", observation: 13 });
    expect(step!.leaves!.after).toBeLessThan(step!.leaves!.before);
  });

  test("a Monocle is told by the Insight line, a Kaleidoscope by the rate", () => {
    const monocle = RESEARCH.lenses.find(
      ({ kind }) => kind === "opticalMonocle"
    )!;
    const kaleidoscope = RESEARCH.lenses.find(
      ({ kind }) => kind === "kaleidoscope"
    )!;
    const [first] = job(place(RESEARCH.lenses.indexOf(monocle), 0)).steps;
    expect(first!.arrives).toMatchObject({ line: "insight", observation: 0 });
    const at = RESEARCH.lenses.indexOf(kaleidoscope);
    // Beside the Glasses of Observation 13.
    const [second] = job(place(at, 12)).steps;
    expect(second!.arrives).toMatchObject({ line: "total", observation: null });
    expect(second!.arrives!.before).toBe(SCREEN_RATE);
    // Where it strengthens nothing, the rate is that of a lost drop (#757).
    const [idle] = job(place(at, 0)).steps;
    expect(idle!.arrives).toBeNull();
  });

  test("a step whose lines are over 1e9 has no check", () => {
    const [step] = jobTo(place(slotOf("magnifyingGlass", 13), 0), {
      account: KNOWN,
      lenses: RESEARCH.lenses,
      multiplier: MULTIPLIER * 1e9,
    }).steps;
    expect(step!.arrives).toBeNull();
  });
});

describe("the layout", () => {
  const FEW = withFewFound(KNOWN);
  const lenses: Lens[] = FEW.lenses.map((lens) => ({ x: 0, y: 0, ...lens }));
  const request = {
    account: FEW,
    lenses,
    multiplier: expPerHour(FEW, OUTSIDE).value / lensSum(FEW).value,
    layout: null,
  };

  test("is the best one over 7 days, and has no move left once it lies", () => {
    const planned = planLensJob(request);
    expect(planned.layout).toEqual(
      planWeekLenses({
        account: FEW,
        multiplier: assumedMultiplier(FEW, request.multiplier),
      }).lenses
    );
    expect(planned.steps.length).toBeGreaterThan(0);
    const after = planned.layout.map((lens) => ({ x: 0, y: 0, ...lens }));
    expect(planLensJob({ ...request, lenses: after }).steps).toEqual([]);
  });

  test("given is placed whatever it earns, and refused when it cannot lie", () => {
    const glass = lenses.findIndex(({ kind }) => kind === "magnifyingGlass");
    const worse = place(glass, 6, lenses);
    const { steps, rateNow, rateAfter } = planLensJob({
      ...request,
      layout: worse,
    });
    expect(steps.at(-1)).toMatchObject({ kind: "magnifyingGlass", to: 6 });
    expect(rateAfter).toBeLessThan(rateNow!);
    const unfound = place(0, 20, lenses);
    expect(() => planLensJob({ ...request, layout: unfound })).toThrow(
      "do not fit"
    );
  });
});

test("a value read agrees within 0.01% and half of its last digit", () => {
  expect(agrees(10_000_000, 10_001_000)).toBe(true);
  expect(agrees(10_000_000, 10_001_200)).toBe(false);
  expect(agrees(0, 0.5)).toBe(true);
  expect(agrees(1, 0)).toBe(false);
});

describe("the Lenses that lie on no Observation, after a plan that failed", () => {
  const glass = (observation: number | null, x = 0, y = 0): Lens => ({
    kind: "magnifyingGlass",
    observation,
    x,
    y,
  });
  const after = (lenses: Lens[]) =>
    planLensJob({
      account: withFewFound(KNOWN),
      lenses,
      multiplier: null,
      layout: null,
      onlyLoose: true,
    });

  test("one outside the Lens panel moves no other Lens", () => {
    const { steps, outOfReach } = after([
      glass(0),
      glass(null, 300, 200),
      glass(3),
    ]);
    expect(steps).toEqual([]);
    expect(outOfReach).toEqual([1]);
  });

  test("beside one, another on the panel is placed, and it alone", () => {
    const loose = glass(null, 800, 300);
    const { steps, layout } = after([
      glass(0),
      glass(null, 300, 200),
      glass(3),
      loose,
    ]);
    expect(steps.map(({ slot }) => slot)).toEqual([3]);
    // It gets the place it has with no Lens outside.
    const alone = after([glass(0), glass(3), loose]);
    expect(steps[0]!.to).toEqual(alone.steps[0]!.to);
    expect(layout[1]).toEqual({ kind: "magnifyingGlass", observation: null });
  });
});

describe("the lines that prove a layout", () => {
  const account = { ...KNOWN, counted: undefined };

  test("tell each Lens: one of them reads something else without it", () => {
    const basis = { account, multiplier: MULTIPLIER };
    const { lines, unproven } = provingLines(basis, RESEARCH.lenses);
    expect(unproven).toEqual([]);
    for (const slot of RESEARCH.lenses.keys()) {
      const without = new Map(
        provingLines(basis, place(slot, null)).lines.map(
          ({ line, observation, value }) => [`${line} ${observation}`, value]
        )
      );
      expect([
        slot,
        lines.some(
          ({ line, observation, value }) =>
            !agrees(without.get(`${line} ${observation}`) ?? 0, value)
        ),
      ]).toEqual([slot, true]);
    }
  });

  test("are not there for a Lens that changes nothing, or with no multiplier", () => {
    const slot = slotOf("kaleidoscope", 14);
    // Observation 0 has no Lens beside it.
    const { unproven } = provingLines(
      { account, multiplier: MULTIPLIER },
      place(slot, 0)
    );
    expect(unproven).toEqual([slot]);
    expect(
      provingLines({ account, multiplier: null }, RESEARCH.lenses)
    ).toEqual({ lines: [], unproven: [...RESEARCH.lenses.keys()] });
  });
});
