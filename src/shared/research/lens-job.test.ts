import { describe, expect, test } from "bun:test";
import type { Lens } from "@/types/research";
import { agrees, jobTo, planLensJob, type LensJob } from "./lens-job";
import { lensSum } from "./rules";
import { KNOWN, RESEARCH, SCREEN_RATE } from "./testing/known-account";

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
  const left = (layout: Lens[]): LensJob =>
    planLensJob({
      account: KNOWN,
      lenses: RESEARCH.lenses,
      multiplier: MULTIPLIER,
      layout,
    });

  test("is the one-use plan's when none is left over", () => {
    const planned = planLensJob({
      account: KNOWN,
      lenses: RESEARCH.lenses,
      multiplier: MULTIPLIER,
      layout: null,
    });
    expect(planned.rateAfter).toBeGreaterThanOrEqual(planned.rateNow!);
  });

  test("left over is dropped when it no longer fits the account", () => {
    const unfound = KNOWN.observations.findIndex(({ found }) => !found);
    const { layout } = left(place(0, unfound));
    expect(layout.some(({ observation }) => observation === unfound)).toBe(
      false
    );
  });

  test("left over goes on while nothing earns more, and else is dropped", () => {
    const monocle = RESEARCH.lenses.findIndex(
      ({ kind }) => kind === "opticalMonocle"
    );
    const asGood = place(monocle, 0);
    expect(left(asGood).steps).toMatchObject([
      { kind: "opticalMonocle", to: 0 },
    ]);
    const worse = place(slotOf("magnifyingGlass", 13), 0);
    const { rateNow, rateAfter } = left(worse);
    expect(rateAfter).toBeGreaterThanOrEqual(rateNow!);
  });
});

test("a value read agrees within 0.01% and half of its last digit", () => {
  expect(agrees(10_000_000, 10_001_000)).toBe(true);
  expect(agrees(10_000_000, 10_001_200)).toBe(false);
  expect(agrees(0, 0.5)).toBe(true);
  expect(agrees(1, 0)).toBe(false);
});
