// the Cook Script's next steps on the Sample Save under each setting, the next upgrade
// and the Must-have list. Split from next-steps.test.ts (ADR 0043).
import { describe, expect, it } from "bun:test";
import type { CycleSummary } from "./cycle-summary";
import { mustHaveRows, nextSteps, nextUpgrade } from "./next-steps";
import { COOK_RATE_BUDGET, FIRE, fuelCost } from "./optimizer";
import { run, station, step } from "./testing/sample-next-steps";

/** The Sample Save's station with each character's Research level set. */
const research = (levels: number[]) => ({
  ...station(),
  researchByCharacter: levels,
});

// The Sample Save (see docs/game-data/sushi-station.md): max Cook tier 36,
// fuel 9.37e10 over a cap of 4.11e10, the fuel bar on Tier 4 (Sushi[4][4] = 3), 61 empty
// Slots, every Fire green, Combo Meter not owned, bucks 4.9e35, Heat of the
// East Wind owned: the Cook tier is 32 (c* - 4) and its fuel fills the Board,
// so the Fill hold's Burst plays on the full Board, Salt first.

describe("nextSteps on the Sample Save: the settings", () => {
  it("with 'Let the script pick the Cook tier' off, Cooks the player's Tier 4 and greys the pick as 'you do this'", () => {
    const { steps } = run({ letScriptPickCookTier: false });
    expect(step(steps, "cook-tier")!.youDoThis).toBe(true);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 4 into 61 empty Slots"
    );
  });

  it("refuses Combo record without Combo Meter", () => {
    const burst = step(run({ priority: "combo-record" }).steps, "burst")!;
    expect(burst.decision).toBe("no Burst: Combo record refused");
    expect(burst.reason).toContain("Combo Meter is not owned");
  });

  it("sets the Fires by the Fire rule (orange outside the green set while fuel is next) and greys it with 'Let the script set Fires' off", () => {
    const on = run();
    const fires = step(on.steps, "fires")!;
    expect(fires.decision).toMatch(/^set \d+ Fires?$/);
    expect(on.parked.fires).toContain(FIRE.charcoal);
    expect(on.parked.fires).toContain(FIRE.barium);
    expect(
      step(run({ letAutoSetFires: false }).steps, "fires")!.youDoThis
    ).toBe(true);
  });

  it("does not grey the Shakers: the Spice Script uses them (ADR 0120)", () => {
    const { steps } = run();
    for (const kind of ["shakers", "saffron"] as const) {
      expect(step(steps, kind)!.youDoThis).toBe(false);
    }
  });
});

/** Combo Meter owned, Seared Knowledge not, and bucks for nothing but it (7.4e4). */
const unseared = () =>
  station((sushi) => {
    sushi[2]![39] = 1;
    sushi[2]![13] = 0;
    sushi[4]![3] = 1e5;
  });

describe("nextUpgrade and the Must-have list", () => {
  it("is the first unowned unlocked Must-have, affordable now on the Sample Save", () => {
    const next = nextUpgrade(station(), { reserveHours: 0 })!;
    expect(next.pick.name).toBe("Combo Meter");
    expect(next.affordableInHours).toBe(0);
  });

  it("with too few bucks gives the affordable-in time after the reserve", () => {
    const next = nextUpgrade(
      station((sushi) => {
        sushi[4]![3] = 0;
      }),
      { reserveHours: 0 }
    )!;
    expect(next.pick.name).toBe("Combo Meter");
    expect(next.affordableInHours).toBeGreaterThan(0);
    const reserved = nextUpgrade(
      station((sushi) => {
        sushi[4]![3] = 0;
      }),
      { reserveHours: 2 }
    )!;
    // Two hours of income kept back come on top of the price.
    expect(reserved.affordableInHours).toBeCloseTo(
      next.affordableInHours + 2,
      6
    );
  });

  it("counts the Knowledge rate: Seared Knowledge, which adds no bucks or Progress, is the next upgrade", () => {
    // The limited mode (#267): with no budget Superior Sushi Skillz raises
    // the Tier cooked and comes first.
    const limited = { ...unseared(), cookRateBudget: COOK_RATE_BUDGET };
    const next = nextUpgrade(limited, { reserveHours: 0 })!;
    expect(next.pick.name).toBe("Seared Knowledge");
    expect(next.pick.gain).toBeGreaterThan(0);
    expect(next.reason).toContain("Knowledge");
    expect(
      step(
        nextSteps({
          station: unseared(),
          settings: { limitGameWindow: true },
        }).steps,
        "buy"
      )?.decision
    ).toBe("buy Seared Knowledge Lv 1");
  });

  it("counts the Knowledge rate from Cycle summaries when there are a day of them", () => {
    const now = 1_800_000_000_000;
    const hour = 3_600_000;
    const summary = (end: number) => ({
      ...({} as CycleSummary),
      start: end - 0.1 * hour,
      end,
      bottleneck: "fuel" as const,
      creations: [{ tier: 28, count: 50 }],
    });
    const cycles = {
      now,
      summaries: Array.from({ length: 26 }, (_, h) =>
        summary(now - (25 - h) * hour)
      ),
    };
    const fromCooks = nextUpgrade(unseared(), { reserveHours: 0 })!;
    const fromCycles = nextUpgrade(unseared(), { reserveHours: 0, cycles })!;
    expect(fromCycles.pick.name).toBe("Seared Knowledge");
    expect(fromCycles.pick.gain).toBeGreaterThan(0);
    expect(fromCycles.pick.gain).not.toBe(fromCooks.pick.gain);
  });

  it("lists the five Must-haves owned / unlocked / locked", () => {
    const rows = mustHaveRows(station());
    expect(rows.map((r) => [r.name, r.state])).toEqual([
      ["Sushi Tier Vision", "owned"],
      ["Combo Meter", "unlocked"],
      ["Movement Mittens", "owned"],
      ["Barium Firelighter", "owned"],
      ["Heat of the East Wind", "owned"],
    ]);
  });

  it("names the character to switch to when only another one has the Research", () => {
    // Combo Meter (position 12) needs Research 33; give it to character 3 alone.
    const combo = mustHaveRows(research([10, 10, 10, 40, 10])).find(
      (r) => r.name === "Combo Meter"
    )!;
    expect(combo.state).toBe("unlocked");
    expect(combo.research).toBe(33);
    expect(combo.switchTo).toBe(3);
    const every = mustHaveRows(research([40, 40])).find(
      (r) => r.name === "Combo Meter"
    )!;
    expect(every.switchTo).toBeUndefined();
    const none = mustHaveRows(research([1, 1])).find(
      (r) => r.name === "Combo Meter"
    )!;
    expect(none.state).toBe("locked");
  });
});

describe("nextSteps: no Cook rate budget (#267)", () => {
  it("Push tier, with no Fill hold: Cook stays for the fuel too (ADR 0119)", () => {
    const { steps } = run(
      { letAutoSetFires: false, priority: "push-tier" },
      (sushi) => {
        sushi[4]![0] = 0;
      }
    );
    expect(step(steps, "cook")!.reason).toContain(
      "so Cook stays in the station and Cooks as it comes"
    );
  });

  it("fuel for 10 Cooks, the next Cook's fuel every few seconds: Cook stays for the fuel and Cooks all 61 Slots, then Bursts on the full Board", () => {
    const { steps } = run(
      {
        letAutoSetFires: false,
      },
      (sushi) => {
        sushi[4]![0] = 10.5 * fuelCost(30);
      }
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 30 into 61 empty Slots"
    );
    const burst = step(steps, "burst")!;
    expect(burst.decision).toMatch(/^Burst on the full Board: \d+ Merges/);
    // Tier 30 costs 4.08e8 and the Save makes 1.45e11 an hour: 10 s a Cook.
    expect(step(steps, "cook")!.reason).toContain(
      "the fuel for each more Cook comes in 10 s, so Cook stays in the station and Cooks as it comes"
    );
  });
});
