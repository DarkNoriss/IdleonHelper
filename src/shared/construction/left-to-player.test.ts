import { describe, expect, it } from "bun:test";
import { jellyfishPickWaits, moreSlots } from "./left-to-player";
import { sampleConstruction, withCogs } from "./testing/sample";

const list = (length: number, values: Record<number, unknown>) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

const eventShop = (letters: string) => ({
  OptLacc: JSON.stringify(list(600, { 311: letters })),
});
const gemShop = (levels: Record<number, number>) => ({
  GemItemsPurchased: JSON.stringify(list(200, levels)),
});

describe("what would add a Trimmed slot", () => {
  it("is the Minehead bonus on the account, the jewel being unknown", () => {
    expect(moreSlots(sampleConstruction(eventShop("n"))).trimmedSlots).toEqual({
      has: { atLeast: 4, exact: false },
      missing: ["minehead"],
      unknown: ["sapphireRhinestone"],
    });
  });

  it("names a source the Save cannot tell as unknown, not as missing", () => {
    expect(moreSlots(sampleConstruction()).trimmedSlots).toMatchObject({
      missing: ["minehead"],
      unknown: ["eventShop", "sapphireRhinestone"],
    });
  });

  it("is nothing once only the jewel's lab line is unknown", () => {
    const save = sampleConstruction(eventShop("n"));
    save.bonuses.mineheadBeaten = 19;
    expect(moreSlots(save).trimmedSlots).toBeNull();
  });
});

describe("what would add a Build slot", () => {
  it("is nothing with all 8", () => {
    expect(
      moreSlots(sampleConstruction(gemShop({ 117: 4 }))).buildSlots
    ).toBeNull();
  });

  it("is the gem shop or the merit below that", () => {
    expect(
      moreSlots(sampleConstruction(gemShop({ 117: 1 }))).buildSlots
    ).toEqual({ has: { atLeast: 5, exact: true }, gemShop: 1, merit: 4 });
  });

  it("leaves the gem shop unknown when the Save lacks it", () => {
    expect(moreSlots(sampleConstruction()).buildSlots).toMatchObject({
      has: { exact: false },
      gemShop: null,
    });
  });
});

describe("what would add a Spare place", () => {
  it("is nothing with all 120, which a Cog on the last one proves", () => {
    expect(moreSlots(sampleConstruction()).sparePlaces).toBeNull();
  });

  it("is each source with what the account has of it", () => {
    const save = withCogs(
      {},
      {
        BribeStatus: JSON.stringify(list(41, {})),
        CauldronInfo: JSON.stringify([{}, {}, {}, {}, { 31: 0 }]),
      }
    );
    expect(moreSlots(save).sparePlaces).toEqual({
      has: { atLeast: 23, exact: true },
      gemShop: 0,
      bribe: false,
      vial: 0,
    });
  });
});

describe("a pick of the Yellow Jellyfish", () => {
  const waits = (progress: unknown, picks: number[], unlocked = 1) =>
    jellyfishPickWaits(
      sampleConstruction({
        Menagerie: JSON.stringify([
          list(30, { 11: picks[0], 12: picks[1], 15: progress }),
          list(30, {}),
          list(30, { 12: unlocked }),
          list(30, {}),
        ]),
      })
    );

  it("waits once the total is past the price of the next", () => {
    expect(waits(99_999, [0, 0])).toBe(false);
    expect(waits(100_001, [0, 0])).toBe(true);
    // One made: 7.85 times as much. Two made: 7.7 x 7.7 = 59.29 times.
    expect(waits(784_999, [1, 0])).toBe(false);
    expect(waits(785_001, [1, 0])).toBe(true);
    expect(waits(5_928_000, [1, 1])).toBe(false);
    expect(waits(5_930_000, [1, 1])).toBe(true);
  });

  it("does not wait without the unlock, and is unknown when unreadable", () => {
    expect(waits(1e30, [0, 0], 0)).toBe(false);
    expect(waits("x", [0, 0])).toBeNull();
    expect(
      jellyfishPickWaits(sampleConstruction({ Menagerie: "" }))
    ).toBeNull();
  });
});
