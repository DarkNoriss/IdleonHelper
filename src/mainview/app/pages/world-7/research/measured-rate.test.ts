import { describe, expect, it } from "bun:test";
import { insightPerHour, type SavedAccount } from "@/shared/research/rules";
import {
  KNOWN,
  rate,
  SCREEN_RATE,
} from "@/shared/research/testing/known-account";
import { NO_RATE, type RateWatch, watchRate } from "./measured-rate";

const INSIGHT = insightPerHour(KNOWN).value;

/** The known account `minutes` on, having earned its rate on screen. */
const after = (
  minutes: number,
  edit: Partial<SavedAccount["account"]> = {},
  earnedMinutes = minutes
): SavedAccount => ({
  character: 2,
  clock: 1_000_000 + minutes * 60,
  account: {
    ...KNOWN,
    // Without the Insight rate's bonuses the time is the clock's.
    bonuses: {},
    exp: KNOWN.exp + (rate(KNOWN) * earnedMinutes) / 60,
    observations: KNOWN.observations.map((observation, o) => ({
      ...observation,
      insightExp:
        observation.insightExp + ((INSIGHT[o] ?? 0) * earnedMinutes) / 60,
    })),
    ...edit,
  },
});

const watch = (...saves: SavedAccount[]): RateWatch =>
  saves.reduce(watchRate, NO_RATE);

describe("EXP per hour from the Saves that come in", () => {
  it("is measured from the second Save of one layout on, over the whole time", () => {
    expect(watch(after(0)).measured).toBeNull();
    const { measured, changedSince } = watch(after(0), after(4), after(8));
    expect(measured!.perHour / SCREEN_RATE).toBeCloseTo(1, 6);
    expect(measured!.seconds).toBe(480);
    expect(measured!.at).toBe(1_000_480_000);
    expect(changedSince).toBe(false);
  });

  it("does not mind the same Save twice", () => {
    const once = watch(after(0), after(4));
    expect(watchRate(once, after(4))).toEqual(once);
  });

  it("keeps the last rate over a changed layout, and says that it changed", () => {
    const lenses = KNOWN.lenses.slice(1);
    const moved = watch(after(0), after(4), after(8, { lenses }));
    expect(moved.measured!.seconds).toBe(240);
    expect(moved.changedSince).toBe(true);
    const again = watchRate(moved, after(12, { lenses }));
    expect(again.measured!.seconds).toBe(240);
    expect(again.changedSince).toBe(false);
    expect(again.measured!.at).toBe(1_000_720_000);
  });

  it("measures nothing over a time in which the game may have been closed", () => {
    expect(watch(after(0), after(60, {}, 5)).measured).toBeNull();
    // Ten minutes of which two were paid: the Insight EXP tells.
    expect(watch(after(0), after(10, {}, 2)).measured).toBeNull();
  });

  it("mends a rate that a short closed time made too low", () => {
    // Three of four minutes paid, too little for the Insight EXP to tell.
    const low = watch(after(0), after(4, {}, 3));
    expect(low.measured!.perHour / SCREEN_RATE).toBeCloseTo(0.75, 6);
    const mended = watchRate(low, after(8, {}, 7));
    expect(mended.measured!.perHour / SCREEN_RATE).toBeCloseTo(1, 6);
  });

  it("keeps a good rate over a short closed time", () => {
    const good = watch(after(0), after(4), after(8));
    const closed = watchRate(good, after(12, {}, 11));
    expect(closed.measured).toEqual(good.measured);
    const open = watchRate(closed, after(16, {}, 15));
    expect(open.measured!.perHour / SCREEN_RATE).toBeCloseTo(1, 6);
  });

  it("forgets the rate for another character, an older Save or one without a clock", () => {
    const known = [after(0), after(4)];
    for (const other of [
      { ...after(8), character: 3 },
      after(2),
      { ...after(8), clock: null },
    ]) {
      expect(watch(...known, other).measured).toBeNull();
    }
  });
});
