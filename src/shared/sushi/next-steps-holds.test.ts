// the Cook Script's next steps on the Sample Save: the Record hold and the Fill hold.
// Split from next-steps.test.ts (ADR 0043).
import { describe, expect, it } from "bun:test";
import type { SushiSettings } from "@/types/scripts";
import { nextSteps } from "./next-steps";
import { fuelCost } from "./optimizer";
import {
  kinds,
  noWind,
  run,
  type Sushi,
  station,
  step,
} from "./testing/sample-next-steps";

// The Sample Save (see docs/game-data/sushi-station.md): max Cook tier 36,
// fuel 9.37e10 over a cap of 4.11e10, the fuel bar on Tier 4 (Sushi[4][4] = 3), 61 empty
// Slots, every Fire green, Combo Meter not owned, bucks 4.9e35, Heat of the
// East Wind owned: the Cook tier is 32 (c* - 4) and its fuel fills the Board,
// so the Fill hold's Burst plays on the full Board, Salt first.

/** Combo Meter owned, the Wind not (the Record hold), and the best Combo `record` (`Sushi[4][8]`). */
const comboMeter =
  (record: number, more: (sushi: Sushi) => void = () => {}) =>
  (sushi: Sushi) => {
    noWind(sushi);
    sushi[2]![39] = 1;
    sushi[4]![8] = record;
    more(sushi);
  };

/** Every owned Slot but the first three holds a Tier 36 (the Cook tier): 3 empty, 6 Cooks of fuel. */
const nearlyFull = (sushi: Sushi) => {
  let left = 3;
  sushi[0] = (sushi[0] as number[]).map((t, at) => {
    if (Number(sushi[1]![at]) < 0) {
      return t;
    }
    return left-- > 0 ? -1 : 35;
  });
};

describe("nextSteps: the Record hold (#252)", () => {
  it("no record Burst while fuel leaves Slots empty (6 Cooks fill 45 of 100): the Merges are made on the Board as it is", () => {
    const steps = run({}, comboMeter(692)).steps;
    const burst = step(steps, "burst")!;
    expect(burst.decision).toMatch(/^Burst of \d+ Merges$/);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 36 into 6 empty Slots"
    );
  });

  it("takes Cook's own record over the Save's", () => {
    const burst = step(
      nextSteps({
        station: station(comboMeter(692)),
        bestCombo: 1_000_000,
      }).steps,
      "burst"
    )!;
    expect(burst.decision).toStartWith("Burst of ");
    expect(burst.reason).toContain("Combo");
  });

  it("Bursts for the record once the Cooks fill the Board, Salt first", () => {
    const steps = run({}, comboMeter(692, nearlyFull)).steps;
    const burst = step(steps, "burst")!;
    expect(burst.decision).toBe("Burst for a Combo record");
    expect(burst.reason).toMatch(
      /^the Board cooked full with Tier 36 plans a Burst of Combo \d+, past the best 692/
    );
    const shakers = step(steps, "shakers")!;
    // Pepper goes on the same full Board (#244): the Board the record Burst
    // leaves has Slots free, so after the Bursts it would never go.
    expect(shakers.decision).toBe("use Salt, then Pepper");
    expect(shakers.reason).toStartWith(
      "Salt (11 left) on the Board once 3 Cooks of Tier 36 fill it:"
    );
    expect(shakers.reason).toMatch(
      /; Pepper \(\d+ left\) on the Board once 3 Cooks of Tier 36 fill it: /
    );
    expect(kinds(steps).indexOf("shakers")).toBe(
      kinds(steps).indexOf("burst") - 1
    );
  });
});

describe("nextSteps: no fodder for the Wind (ADR 0121)", () => {
  /** Every owned Slot holds the sushi `tierAt` names, 1-based, by its place. */
  const fullOf = (tierAt: (n: number) => number) => (sushi: Sushi) => {
    let n = 0;
    sushi[0] = (sushi[0] as number[]).map((t, at) =>
      Number(sushi[1]![at]) < 0 ? t : tierAt(n++) - 1
    );
  };

  it("a full Board of pairs and no fodder: one Merge frees the Slot the Cook step waits for", () => {
    const { steps } = run(
      {},
      fullOf(() => 40)
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook nothing until a Merge frees a Slot"
    );
    expect(step(steps, "burst")!.decision).toBe(
      "Burst on the full Board: 1 Merge"
    );
  });

  it("a full Board with pairs above the Tier limit and no fodder: those Merge first", () => {
    const { steps } = run(
      {},
      fullOf((n) => (n < 4 ? 63 : 40))
    );
    const at = kinds(steps);
    expect(at.indexOf("consolidation")).toBe(at.indexOf("burst") - 1);
    expect(step(steps, "consolidation")!.decision).toBe(
      "Consolidation: 2 Merges of Stranded sushi"
    );
  });

  it("a full Board with no pair to Merge: neither step promises one", () => {
    // More Slots than Tiers: the rest hold the Top Tier, which never Merges.
    const { steps } = run(
      {},
      fullOf((n) => (n < 25 ? 63 - n : 64))
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook nothing: the Board is full, with no pair to Merge"
    );
    expect(step(steps, "burst")!.decision).toBe(
      "Burst on the full Board: 0 Merges"
    );
  });
});

describe("nextSteps: the Fill hold and the Wind's Cook tier in the limited mode (#261, ADR 0015, #267)", () => {
  /** The limited mode: the Cook rate budget of 120 Cooks an hour. */
  const LIMITED: SushiSettings = { limitGameWindow: true };

  it("turns the fuel bar from Tier 4 to Cook tier 32 (c* - 4), with the Cook rate budget as the reason, and Cooks all 61 empty Slots", () => {
    const { steps } = run(LIMITED);
    const tier = step(steps, "cook-tier")!;
    expect(tier.decision).toBe(
      "set the fuel bar to Cook tier 32 (c* - 4): 106 Cooks an hour within the budget of 120"
    );
    expect(tier.reason).toContain(
      "Tier 36 is the highest at or below the max Cook tier (Tier 36)"
    );
    expect(tier.reason).toContain("Heat of the East Wind");
    expect(tier.reason).toContain(
      "the Cook tier is 4 Tiers lower, as low as stays within the Cook rate budget of 120 Cooks an hour (106 at Tier 32)"
    );
    expect(tier.reason).toEndWith("; the fuel bar shows Tier 4");
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 61 empty Slots"
    );
  });

  it("says the fuel bar Cook last saw, not the Save's, when it is given (#264)", () => {
    const { steps } = nextSteps({
      station: station(),
      cookTierOnBar: 32,
      settings: LIMITED,
    });
    const tier = step(steps, "cook-tier")!;
    expect(tier.decision).toBe(
      "Cook tier 32 (c* - 4): 106 Cooks an hour within the budget of 120"
    );
    expect(tier.reason).not.toContain("the fuel bar shows");
  });

  it("shows the Cook tier with the Wind even when the fuel bar is on it already", () => {
    const tier = step(
      run(LIMITED, (sushi) => {
        sushi[4]![4] = 31;
      }).steps,
      "cook-tier"
    )!;
    expect(tier.decision).toBe(
      "Cook tier 32 (c* - 4): 106 Cooks an hour within the budget of 120"
    );
    expect(tier.youDoThis).toBe(false);
  });

  it("the fuel fills the Board: the Burst plays on the full Board the highest pair first (ADR 0121), Salt right before it", () => {
    const steps = run(LIMITED).steps;
    const burst = step(steps, "burst")!;
    expect(burst.decision).toMatch(/^Burst on the full Board: \d+ Merges/);
    expect(burst.reason).toStartWith(
      "Fill hold — with Heat of the East Wind owned, a Burst on a full Board has no empty Slot to cut a Wind chain"
    );
    expect(burst.reason).toContain(
      "61 Cooks fill the Board, then with Heat of the East Wind the highest pair Merges first, while there is fodder"
    );
    expect(step(steps, "shakers")!.reason).toStartWith(
      "Salt (11 left) on the Board once 61 Cooks of Tier 32 fill it:"
    );
  });

  it("says that the Board is sorted by Tier going down before the held Burst (#272, ADR 0119)", () => {
    const burst = step(run().steps, "burst")!;
    expect(burst.reason).toMatch(
      /; sorted first — descending: forecast Burst \+\S+ Progress, \d+ Merges, against \+\S+ Progress, \d+ Merges as it is; \d+ Swaps$/
    );
  });

  it("fuel for 10 Cooks of 61: no Burst yet, the pairs are kept (ADR 0121)", () => {
    // Fires left green and no Shake N' Bake fuel: the Save's fuel generation alone.
    const { steps } = run(
      {
        ...LIMITED,
        letAutoSetFires: false,
      },
      (sushi) => {
        sushi[4]![0] = 10.5 * fuelCost(32);
      }
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 10 empty Slots"
    );
    const burst = step(steps, "burst")!;
    expect(burst.decision).toBe("no Burst yet: keep the pairs for more Cooks");
    expect(burst.reason).toMatch(
      /Heat of the East Wind .*; the Board has \d+ empty Slots, and a Burst on it now is worth \d+ % of one on the full Board, under 75 %$/
    );
  });

  it("a Cook tier set by hand that costs more than the fuel cap: the Burst starts, as no Cook comes to wait for (ADR 0121)", () => {
    const { steps } = run(
      { ...LIMITED, letScriptPickCookTier: false },
      (sushi) => {
        sushi[4]![4] = 45;
      }
    );
    expect(step(steps, "burst")!.decision).toMatch(
      /^Burst on the Board with 61 empty Slots: \d+ Merges?/
    );
  });

  it("Push tier has no Fill hold, and Bursts on the Board its Cooks fill, at the Wind's Cook tier", () => {
    const steps = run({ ...LIMITED, priority: "push-tier" }).steps;
    expect(step(steps, "burst")!.decision).toMatch(/^Burst of \d+ Merges/);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 61 empty Slots"
    );
  });
});
