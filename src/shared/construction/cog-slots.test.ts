import { describe, expect, it } from "bun:test";
import {
  cogSlotPrice,
  flagSlots,
  hoursToOpen,
  lockedCogSlots,
  openingHours,
} from "./cog-slots";
import { constructionCogs, layCogs } from "./rules";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";

/** `FlagU` with only the named slots locked, by what is filled. */
const locked = (filled: Record<number, unknown>, data = {}) =>
  sampleConstruction({
    FlagU: JSON.stringify(
      Array.from({ length: 252 }, (_, slot) => filled[slot] ?? -11)
    ),
    FlagP: "[-1,-1,-1,-1]",
    ...data,
  });

const NO_SIDE_COLUMNS = {
  Research: JSON.stringify([Array.from({ length: 240 }, () => 0)]),
};

describe("the price of a Cog slot", () => {
  it("is the same in all four quarters of the Cog board", () => {
    expect([0, 11, 84, 95].map(cogSlotPrice)).toEqual([
      2.5e8, 2.5e8, 2.5e8, 2.5e8,
    ]);
    expect([13, 22, 73, 82].map(cogSlotPrice)).toEqual([1e6, 1e6, 1e6, 1e6]);
    expect([25, 34, 61, 70].map(cogSlotPrice)).toEqual([
      312_500, 312_500, 312_500, 312_500,
    ]);
    expect([5, 6, 36, 47].map(cogSlotPrice)).toEqual([
      31_250, 31_250, 2.5e6, 2.5e6,
    ]);
  });

  it("grows about four times a place in the Side columns", () => {
    expect([96, 97, 98, 99].map(cogSlotPrice)).toEqual([
      5e6, 2e8, 1.6e9, 9.6e9,
    ]);
    // the 20th to the 24th, from the research of #469
    expect(
      [115, 119].map((slot) => cogSlotPrice(slot).toExponential(1))
    ).toEqual(["2.6e+20", "8.1e+22"]);
  });
});

describe("the locked Cog slots", () => {
  it("of the Sample Save are the last five Side column places", () => {
    const slots = lockedCogSlots(sampleConstruction());
    expect(slots.map(({ slot }) => slot)).toEqual([115, 116, 117, 118, 119]);
    expect(slots[0]).toMatchObject({ place: 247, takesFlag: true });
    expect(slots[4]).toMatchObject({ filled: 0 });
  });

  it("take their Flags' whole rate, so the 20th opens as the research says", () => {
    const save = sampleConstruction(GEM_SHOP);
    const slots = lockedCogSlots(save);
    const { flagRate } = layCogs(constructionCogs(save));
    const hours = openingHours(slots, flagRate);
    // About 16 months at today's rate for the 20th, 583 years for all five.
    expect(hours.get(115)! / 24 / 30).toBeGreaterThan(14);
    expect(hours.get(115)! / 24 / 30).toBeLessThan(18);
    expect(hours.get(119)! / 24 / 365).toBeGreaterThan(570);
    expect(hours.get(119)! / 24 / 365).toBeLessThan(590);
    expect(hoursToOpen(slots[0]!, flagRate(115))).toBeCloseTo(
      hours.get(115)!,
      6
    );
  });

  it("are listed with a price also while the Side columns are locked", () => {
    const slots = lockedCogSlots(locked({ 0: 10, 96: 0 }, NO_SIDE_COLUMNS));
    expect(slots).toEqual([
      { slot: 96, place: 228, price: 5e6, filled: 0, takesFlag: false },
      { slot: 0, place: 0, price: 2.5e8, filled: 10, takesFlag: true },
    ]);
    expect([...openingHours(slots, () => 1).keys()]).toEqual([0]);
  });
});

describe("the time to open", () => {
  const [slot] = lockedCogSlots(locked({ 5: 1250 }));

  it("follows any rate", () => {
    expect(hoursToOpen(slot!, 1000)).toBe(30);
    expect(hoursToOpen(slot!, 500)).toBe(60);
    expect(hoursToOpen(slot!, 0)).toBe(Infinity);
  });

  it("is nothing for a full one, which only waits for the Cog tab", () => {
    expect(hoursToOpen({ ...slot!, filled: 40_000 }, 0)).toBe(0);
  });

  it("counts Flags that move on when their Cog slot is full", () => {
    // Prices 25, 25, 100, 225, 625, 1500: four Flags, one unit an hour.
    const slots = lockedCogSlots(
      locked({ 28: 0, 31: 0, 39: 0, 27: 0, 17: 0, 16: 0 })
    );
    expect([...openingHours(slots, () => 1).values()]).toEqual([
      25, 25, 100, 225, 650, 1525,
    ]);
    expect([...openingHours(slots, () => 0).values()]).toEqual(
      Array.from({ length: 6 }, () => Infinity)
    );
  });
});

describe("where the Flags belong", () => {
  it("is on the four cheapest locked places", () => {
    expect(flagSlots(sampleConstruction())).toEqual([115, 116, 117, 118]);
    expect(flagSlots(locked({ 0: 0, 5: 0, 12: 0, 13: 0, 96: 0 }))).toEqual([
      5, 13, 96, 12,
    ]);
  });

  it("is never in a locked Side column", () => {
    const slots = { 0: 0, 5: 0, 96: 0 };
    expect(flagSlots(locked(slots, NO_SIDE_COLUMNS))).toEqual([5, 0]);
    expect(flagSlots(locked(slots, { Research: "" }))).toEqual([5, 0]);
  });

  it("leaves a Flag where it stands among places of one price", () => {
    const save = locked(
      { 28: 0, 29: 0, 30: 0, 31: 0, 64: 0, 67: 20 },
      { FlagP: "[64,31,-1,-1]" }
    );
    expect(flagSlots(save)).toEqual([67, 31, 64, 28]);
  });

  it("is nowhere with every Cog slot open", () => {
    expect(flagSlots(locked({}))).toEqual([]);
  });
});
