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
  it("a full Board of Tier 40s and no sushi of the Cook band: no Merge, no Consolidation, and it says why", () => {
    const { steps } = run({}, (sushi) => {
      sushi[0] = (sushi[0] as number[]).map((t, at) =>
        Number(sushi[1]![at]) < 0 ? t : 39
      );
    });
    const burst = step(steps, "burst")!;
    expect(burst.decision).toBe("Burst on the full Board: 0 Merges");
    expect(burst.reason).toContain(
      "is there as fodder: no Merge is made, and any pair is kept"
    );
    expect(step(steps, "consolidation")).toBeUndefined();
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

  it("fuel for 10 Cooks: the Burst is played on the Board as it is (ADR 0119)", () => {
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
    expect(burst.decision).toMatch(
      /^Burst on the Board with 51 empty Slots: \d+ Merges$/
    );
    expect(burst.reason).toContain("Heat of the East Wind");
  });

  it("Push tier Bursts every Cycle as before, at the Wind's Cook tier", () => {
    const steps = run({ ...LIMITED, priority: "push-tier" }).steps;
    expect(step(steps, "burst")!.decision).toMatch(/^Burst of \d+ Merges/);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 61 empty Slots"
    );
  });
});
