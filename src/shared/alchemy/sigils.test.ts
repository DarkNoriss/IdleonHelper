import { describe, expect, it } from "bun:test";
import type { SavedSigil } from "@/types/alchemy";
import {
  hoursToNextTier,
  missingCharge,
  PEA_POD,
  PECULIAR_VIAL,
  SIGILS,
  sigilValue,
} from "./sigils";

// The tables are those of docs/game-data/alchemy.md, the rest is made up.

const BIG_MUSCLE = 0;

const saved = (changes: Partial<SavedSigil> = {}): SavedSigil => ({
  charge: 40,
  tier: 0,
  opened: [true, true, true, true, true],
  ...changes,
});

describe("the Sigils", () => {
  it("are 24, each with a charge and a value for five tiers", () => {
    expect(SIGILS).toHaveLength(24);
    for (const { charges, values } of SIGILS) {
      expect(charges).toHaveLength(5);
      expect(values).toHaveLength(5);
    }
  });

  it("stand in the game's order", () => {
    expect(SIGILS[PEA_POD]).toEqual({
      name: "Pea Pod",
      charges: [2100, 15_000, 420_000, 3_500_000, 2_500_000_000],
      values: [25, 50, 100, 450, 600],
    });
    expect(SIGILS[PECULIAR_VIAL]!.name).toBe("Peculiar Vial");
    expect(SIGILS[23]!.name).toBe("Cool Coin");
  });

  it("give nothing before they are found, then what the tier says", () => {
    expect([-1, 0, 4].map((tier) => sigilValue(PEA_POD, tier))).toEqual([
      0, 25, 600,
    ]);
  });
});

describe("the charge a Sigil misses", () => {
  const missing = (changes: Partial<SavedSigil>) =>
    missingCharge(BIG_MUSCLE, saved(changes));

  it("is what the next tier needs in all, less what it has", () => {
    expect(missing({ charge: 1.5, tier: -1 })).toBe(0.5);
    expect(missing({})).toBe(60);
    expect(missing({ tier: 1 })).toBe(49_960);
  });

  it("is 0 when it is full and waits for the fourth tab", () => {
    expect(missing({ charge: 101 })).toBe(0);
  });

  it("is none at the highest tier, or with the next one not opened", () => {
    expect(missing({ tier: 4 })).toBe("none");
    expect(missing({ tier: 1, opened: [true, true, false, true, true] })).toBe(
      "none"
    );
  });

  it("is unknown when the Save does not say", () => {
    expect(missing({ charge: null })).toBeNull();
    expect(missing({ tier: null })).toBeNull();
    expect(
      missing({ tier: 1, opened: [true, true, null, true, true] })
    ).toBeNull();
  });
});

describe("the hours to the next tier", () => {
  const hours = (characters: number[], changes: Partial<SavedSigil> = {}) =>
    hoursToNextTier(BIG_MUSCLE, saved(changes), { rate: 5, characters });

  it("fall with each character on it", () => {
    expect(hours([0])).toBe(12);
    expect(hours([0, 3, 7])).toBe(4);
  });

  it("count the first eleven characters only", () => {
    expect(hours([10])).toBe(12);
    expect(hours([10, 11])).toBe(12);
    expect(hours([11])).toBe(Number.POSITIVE_INFINITY);
    expect(hours([])).toBe(Number.POSITIVE_INFINITY);
  });

  it("are not counted where no charge is missing or known", () => {
    expect(hours([], { charge: 101 })).toBe(0);
    expect(hours([0], { tier: 4 })).toBe("none");
    expect(hours([0], { charge: null })).toBeNull();
  });
});
