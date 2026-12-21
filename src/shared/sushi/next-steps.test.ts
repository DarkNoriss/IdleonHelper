import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiSettings } from "@/types/scripts";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import {
  fillHoldWait,
  HOLD_WAKE_CAP_SHARE,
  mustHaveRows,
  NEXT_CYCLE_MAX_MINUTES,
  type NextStep,
  type NextSteps,
  nextSteps,
  nextUpgrade,
  seenByRun,
  stepLine,
} from "./next-steps";
import { COOK_RATE_BUDGET, FIRE, fuelCost } from "./optimizer";

type Sushi = (number | string)[][];

/** The Sample Save's station with its `Sushi` document changed. */
const station = (edit: (sushi: Sushi) => void = () => {}) => {
  const sushi = JSON.parse(sampleSave.data.Sushi) as Sushi;
  edit(sushi);
  return parseSushiStation({
    ...sampleSave,
    data: { ...sampleSave.data, Sushi: JSON.stringify(sushi) },
  })!;
};

/** The Sample Save's station with each character's Research level set. */
const research = (levels: number[]) => ({
  ...station(),
  researchByCharacter: levels,
});

/** Every owned Slot holds a Top Tier sushi but r0c0, a Tier 10. */
const full = (sushi: Sushi) => {
  sushi[0] = (sushi[0] as number[]).map((t, at) =>
    Number(sushi[1]![at]) < 0 ? t : at === 0 ? 9 : 63
  );
};

const runs = new Map<string, NextSteps>();

/** Auto's next steps on the Sample Save; unedited runs are shared (each plans a Burst). */
const run = (settings: SushiSettings = {}, edit?: (sushi: Sushi) => void) => {
  if (edit !== undefined) {
    return nextSteps({ station: station(edit), settings });
  }
  const key = JSON.stringify(settings);
  const hit = runs.get(key) ?? nextSteps({ station: station(), settings });
  runs.set(key, hit);
  return hit;
};

/** Heat of the East Wind not owned (`Sushi[2][29]`): no Fill hold, the Cook tier is c*. */
const noWind = (sushi: Sushi) => {
  sushi[2]![29] = 0;
};

const step = (steps: readonly NextStep[], kind: NextStep["kind"]) =>
  steps.find((s) => s.kind === kind);

const kinds = (steps: readonly NextStep[]) => steps.map((s) => s.kind);

// The Sample Save (see docs/game-data/sushi-station.md): max Cook tier 36,
// fuel 9.37e10 over a cap of 4.11e10, the fuel bar on Tier 4 (Sushi[4][4] = 3), 61 empty
// Slots, every Fire green, Combo Meter not owned, bucks 4.9e35, Heat of the
// East Wind owned: the Cook tier is 32 (c* - 4) and its fuel fills the Board,
// so the Fill hold's Burst plays on the full Board, Salt first.

describe("nextSteps on the Sample Save", () => {
  it("lists Auto's steps in Cycle order: buy, Slots, Fires, Cook tier, Cook, Burst, Shakers, park, sleep (without the Wind)", () => {
    const order: NextStep["kind"][] = [
      "buy",
      "slots",
      "fires",
      "cook-tier",
      "cook",
      "burst",
      "shakers",
      "park",
      "saffron",
      "knowledge",
      "sleep",
    ];
    const got = kinds(run({}, noWind).steps);
    expect(got.at(0)).toBe("buy");
    expect(got.at(-1)).toBe("sleep");
    expect(got).toEqual(order.filter((k) => got.includes(k)));
    for (const k of ["cook-tier", "cook", "burst", "park"] as const) {
      expect(got).toContain(k);
    }
  });

  it("with the Wind the Cooks fill the Board, so Salt goes right before the held Burst", () => {
    const got = kinds(run().steps);
    expect(got.indexOf("shakers")).toBe(got.indexOf("burst") - 1);
    expect(got.indexOf("cook")).toBeLessThan(got.indexOf("shakers"));
  });

  it("with the Wind the held Burst is followed by the Consolidation, then the park (#275, ADR 0019)", () => {
    const steps = run().steps;
    const got = kinds(steps);
    expect(got.indexOf("consolidation")).toBe(got.indexOf("burst") + 1);
    expect(got.indexOf("park")).toBe(got.indexOf("consolidation") + 1);
    const c = step(steps, "consolidation")!;
    expect(c.decision).toMatch(
      /^(no Consolidation|Consolidation: \d+ Merges? of Stranded sushi)$/
    );
    expect(c.reason).toMatch(
      /^after the held Burst every pair of Stranded sushi \(above the Tier limit \d+, below Tier 64\) Merges, lowest Tier first, /
    );
  });

  it("on the Sample Save the Consolidation Merges the Stranded pairs the held Burst leaves, and their Slots wait for the next Cycle's Cooks", () => {
    // The limited mode (#267): Cook tier 32, and the Fill hold wakes for the
    // fuel of every empty Slot rather than staying for it.
    const { steps } = run({ limitGameWindow: true });
    const c = step(steps, "consolidation")!;
    // The held Burst is played Combo first (ADR 0039); on the Sample Save it
    // leaves 11 pairs of Stranded sushi (3 with Priority Auto's objective).
    expect(c.decision).toBe("Consolidation: 11 Merges of Stranded sushi");
    expect(c.reason).toEndWith(": 11 Slots freed, Tier limit 54 -> 57");
    expect(step(steps, "sleep")!.reason).toContain(
      "fuel for the 12 empty Slots (12 Cooks of Tier 32)"
    );
  });

  it("without the Wind no Consolidation", () => {
    expect(kinds(run({}, noWind).steps)).not.toContain("consolidation");
  });

  it("gives every step a reason and a log line `<decision> — <reason>`", () => {
    for (const s of run().steps) {
      expect(s.reason.length).toBeGreaterThan(0);
      expect(stepLine(s)).toBe(`${s.decision} — ${s.reason}`);
    }
  });

  it("buys Combo Meter first: the first open Must-have", () => {
    const buy = step(run().steps, "buy")!;
    expect(buy.decision).toContain("Combo Meter Lv 1");
    expect(buy.reason).toContain("Must-have Combo Meter");
    expect(buy.youDoThis).toBe(false);
    expect(buy.sources).toEqual(["save"]);
  });

  it("without the Wind turns the fuel bar from Tier 4 to the picked Tier 36, then Cooks 6 (9.37e10 fuel at 1.53e10 a Cook)", () => {
    const { steps } = run({}, noWind);
    expect(step(steps, "cook-tier")!.decision).toBe(
      "set the Cook tier to Tier 36"
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 36 into 6 empty Slots"
    );
  });

  it("with 'Let the script pick the Cook tier' off, Cooks the player's Tier 4 and greys the pick as 'you do this'", () => {
    const { steps } = run({ letScriptPickCookTier: false });
    expect(step(steps, "cook-tier")!.youDoThis).toBe(true);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 4 into 61 empty Slots"
    );
  });

  it("with 'Let Auto buy upgrades' off, greys the buy step as 'you do this'", () => {
    expect(
      step(run({ letAutoBuyUpgrades: false }).steps, "buy")!.youDoThis
    ).toBe(true);
  });

  it("waits for fuel when it is under the Cook's cost, and sleeps until it is there", () => {
    const { steps, nextCycleMinutes } = run(
      { letAutoBuyUpgrades: false },
      (sushi) => {
        noWind(sushi);
        sushi[4]![0] = 1.5e10; // 3.9e8 short of a Tier 36 Cook
      }
    );
    const cook = step(steps, "cook")!;
    expect(cook.decision).toBe("wait for fuel, then Cook Tier 36");
    expect(cook.reason).toContain("fuel is the Bottleneck");
    // 3.9e8 short at about 1.5e11 fuel an hour: a few seconds, so the floor.
    expect(nextCycleMinutes).toBe(1);
  });

  it("sleeps 60 min at most", () => {
    const { nextCycleMinutes, steps } = run(
      { letAutoBuyUpgrades: false },
      (sushi) => {
        // Every Slot full and the fuel spent: nothing to wait for but the cap.
        sushi[4]![0] = 0;
        sushi[0] = sushi[0]!.map((t, i) =>
          Number(sushi[1]![i]) >= 0 && Number(t) < 0 ? 2 : t
        );
      }
    );
    expect(nextCycleMinutes).toBeLessThanOrEqual(NEXT_CYCLE_MAX_MINUTES);
    // Under a minute it is said to the second (#267: no floor while the
    // Fill hold stays for the fuel).
    expect(step(steps, "sleep")!.decision).toMatch(/^sleep \d+ (s|min)$/);
  });

  it("refuses Combo record without Combo Meter", () => {
    const burst = step(run({ priority: "combo-record" }).steps, "burst")!;
    expect(burst.decision).toBe("no Burst: Combo record refused");
    expect(burst.reason).toContain("Combo Meter is not owned");
  });

  it("only shops before Tier Vision is owned", () => {
    const { steps } = run({}, (sushi) => {
      sushi[2]![43] = 0;
    });
    expect(kinds(steps)).toEqual(["buy", "sleep"]);
    expect(step(steps, "buy")!.decision).toContain("Sushi Tier Vision");
  });

  it("sets the Fires by the Fire rule (orange outside the green set while fuel is next) and greys it with 'Let Auto set Fires' off", () => {
    const on = run();
    const fires = step(on.steps, "fires")!;
    expect(fires.decision).toMatch(/^set \d+ Fires?$/);
    expect(on.parked.fires).toContain(FIRE.charcoal);
    expect(on.parked.fires).toContain(FIRE.barium);
    expect(
      step(run({ letAutoSetFires: false }).steps, "fires")!.youDoThis
    ).toBe(true);
  });

  it("greys the Shakers with 'Let Auto use Shakers' off", () => {
    const off = run({ letAutoUseShakers: false }).steps;
    expect(step(off, "shakers")!.youDoThis).toBe(true);
    expect(step(off, "saffron")!.youDoThis).toBe(true);
  });

  it("holds Salt and Pepper while the Board ends with empty Slots, and lists Saffron after the park", () => {
    const steps = run({}, noWind).steps;
    const shakers = step(steps, "shakers")!;
    expect(shakers.decision).toBe("no Salt or Pepper this Cycle");
    expect(shakers.reason).toMatch(
      /^Salt waits for a full Board: \d+ Slots empty; Pepper waits for a full Board: \d+ Slots empty$/
    );
    expect(stepLine(step(steps, "saffron")!)).toBe(
      "use Saffron — Saffron (12 left) on the parked Board: it pays hours of bucks at the parked Board's rate"
    );
    expect(kinds(steps).indexOf("saffron")).toBe(
      kinds(steps).indexOf("park") + 1
    );
  });

  it("on a full Board uses Salt, then Pepper (Overtuned Fuel owned, so no fuel wait)", () => {
    const steps = run({}, (sushi) => {
      noWind(sushi);
      full(sushi);
    }).steps;
    const shakers = step(steps, "shakers")!;
    expect(shakers.decision).toBe("use Salt, then Pepper");
    expect(shakers.reason).toStartWith(
      "Salt (11 left) on the full Board: 1 sushi at or below Tier 46 lift for sure"
    );
    expect(shakers.reason).toContain(
      // Tier 10 is Perfecto on the Sample Save: no roll.
      "Pepper (11 left) on the full Board: 99 rolls for a Perfecto on Tier 64"
    );
  });

  it("opens the Knowledge tab after the park when a level is pending, naming the Tiers and levels", () => {
    expect(step(run().steps, "knowledge")).toBeUndefined();
    // Tiers 61 and 62 are at Lv 0 on the Sample Save: Lv 0 costs 3 EXP, Lv 1 costs 5.
    const steps = run({}, (sushi) => {
      sushi[6]![60] = 8;
      sushi[6]![61] = 3;
    }).steps;
    expect(kinds(steps).slice(-2)).toEqual(["knowledge", "sleep"]);
    const knowledge = step(steps, "knowledge")!;
    expect(stepLine(knowledge)).toBe(
      "Open the Knowledge tab: 3 levels pending on Tiers 61, 62 — banked Knowledge EXP becomes levels only while the BONUS tab is open: Tier 61 +2, Tier 62 +1"
    );
    expect(knowledge.youDoThis).toBe(false);
  });

  it("counts the EXP of Auto's own Creations since the Save toward a pending level", () => {
    const knowledgeExp = Array.from({ length: 64 }, (_, t) =>
      t === 62 ? 3 : 0
    );
    const steps = nextSteps({ station: station(), knowledgeExp }).steps;
    expect(step(steps, "knowledge")!.decision).toBe(
      "Open the Knowledge tab: 1 level pending on Tier 63"
    );
  });

  it("parks: the parked layout outlines the Slots that change", () => {
    const result = run();
    const park = step(result.steps, "park")!;
    expect(park.decision).toMatch(/^park: \d+ Slots change$/);
    // The outline counts every Slot the Cycle changes, the Burst's included.
    expect(result.changed.length).toBeGreaterThanOrEqual(
      Number(/\d+/.exec(park.decision)![0])
    );
    expect(result.now.positions).toHaveLength(120);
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
  it("holds the Burst while fuel leaves Slots empty: 6 Cooks fill 45 of 100 Slots", () => {
    const steps = run({}, comboMeter(692)).steps;
    const burst = step(steps, "burst")!;
    expect(burst.decision).toMatch(
      /^Record hold: 45 of 100 Slots, planned \d+ vs best 692$/
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 36 into 6 empty Slots"
    );
  });

  it("takes Auto's own record over the Save's", () => {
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
      "Salt (11 left) on the full Board right before the record Burst:"
    );
    expect(shakers.reason).toMatch(
      /; Pepper \(\d+ left\) on the full Board right before the record Burst: /
    );
    expect(kinds(steps).indexOf("shakers")).toBe(
      kinds(steps).indexOf("burst") - 1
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
      "Auto Cooks 4 Tiers lower, as low as stays within the Cook rate budget of 120 Cooks an hour (106 at Tier 32)"
    );
    expect(tier.reason).toEndWith("; the fuel bar shows Tier 4");
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 61 empty Slots"
    );
  });

  it("says the fuel bar Auto last saw, not the Save's, when it is given (#264)", () => {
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

  it("the fuel fills the Board: the Burst plays on the full Board Combo score first (ADR 0039), Salt right before it", () => {
    const steps = run(LIMITED).steps;
    const burst = step(steps, "burst")!;
    expect(burst.decision).toMatch(/^Burst on the full Board: \d+ Merges/);
    expect(burst.reason).toStartWith(
      "Fill hold — with Heat of the East Wind owned, a Burst on a full Board has no empty Slot to cut a Wind chain"
    );
    expect(burst.reason).toContain(
      "61 Cooks fill the Board, then Priority Auto, held Burst: the highest Combo score first, then the Merges worth the most Progress, Knowledge counted"
    );
    expect(step(steps, "shakers")!.reason).toStartWith(
      "Salt (11 left) on the full Board right before the held Burst:"
    );
  });

  it("names the Arrangement Auto Swaps the full Board into before the held Burst (#272, ADR 0018)", () => {
    // Which Arrangement wins is the pick's own test (arrange.test.ts); the
    // Advisor names it, with its forecast against as it is and its Swaps.
    const burst = step(run().steps, "burst")!;
    expect(burst.reason).toMatch(
      /; arranged first — (descending|sawtooth): forecast Burst \+\S+ Progress, \d+ Merges, against \+\S+ Progress, \d+ Merges as it is; \d+ Swaps$/
    );
  });

  it("fuel for 10 Cooks: the Fill hold holds the Burst, and the next Cycle comes at 90% of the cap", () => {
    // Fires left green and no Shake N' Bake fuel: the Save's fuel generation alone.
    const { steps, nextCycleMinutes } = run(
      {
        ...LIMITED,
        letAutoBuyUpgrades: false,
        letAutoSetFires: false,
        letAutoUseShakers: false,
      },
      (sushi) => {
        sushi[4]![0] = 10.5 * fuelCost(32);
      }
    );
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 10 empty Slots"
    );
    const burst = step(steps, "burst")!;
    expect(burst.decision).toBe("Fill hold: 49 of 100 Slots");
    expect(burst.reason).toContain("Heat of the East Wind");
    expect(burst.reason).toEndWith(
      "; the fuel fills 10 Slots this Cycle, so no Burst until the Board is full"
    );
    // 51 Slots left take more fuel than the cap holds: the cap's share wakes it.
    // 0.9 x 4.11e10 less the half Cook left, at the Save's 1.45e11 an hour.
    expect(stepLine(step(steps, "sleep")!)).toBe(
      "sleep 16 min — the next useful action: fuel at 90% of the cap in 15 min, before it covers the 51 empty Slots: the Fill hold Cooks as the fuel comes, so none of it is wasted at the cap"
    );
    expect(nextCycleMinutes).toBe(16);
  });

  it("with Combo Meter the Fill hold still holds, the planned Combo against the record as information", () => {
    const burst = step(
      run({ ...LIMITED, letAutoBuyUpgrades: false }, (sushi) => {
        sushi[2]![39] = 1;
        sushi[4]![8] = 1_000_000_000;
        sushi[4]![0] = 10.5 * fuelCost(32);
      }).steps,
      "burst"
    )!;
    expect(burst.decision).toMatch(
      /^Fill hold: 49 of 100 Slots, planned \d+ vs best 1000000000$/
    );
  });

  it("Push tier Bursts every Cycle as before, at the Wind's Cook tier", () => {
    const steps = run({ ...LIMITED, priority: "push-tier" }).steps;
    expect(step(steps, "burst")!.decision).toMatch(/^Burst of \d+ Merges/);
    expect(step(steps, "cook")!.decision).toBe(
      "Cook Tier 32 into 61 empty Slots"
    );
  });
});

describe("nextSteps: no Cook rate budget (#267)", () => {
  it("fuel for 10 Cooks, the next Cook's fuel every few seconds: the Cycle stays for the fuel and Cooks all 61 Slots, then Bursts on the full Board", () => {
    const { steps } = run(
      {
        letAutoBuyUpgrades: false,
        letAutoSetFires: false,
        letAutoUseShakers: false,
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
      "the fuel for each more Cook comes in 10 s, so the Cycle stays in the station and Cooks as it comes"
    );
  });
});

describe("fillHoldWait (ADR 0015)", () => {
  const base = { cookTier: 32, cost: 100, gen: 600, cap: 1000 };

  it("wakes when the fuel covers every empty Slot, if that comes before 90% of the cap", () => {
    // 3 Slots: 300 fuel, 200 short at 600 an hour = 20 min.
    expect(fillHoldWait({ ...base, emptySlots: 3, fuel: 100 })).toEqual({
      minutes: 20,
      why: "fuel for the 3 empty Slots (3 Cooks of Tier 32) in 20 min: the Fill hold Bursts on the full Board",
    });
  });

  it("wakes at 90% of the cap when every empty Slot takes more", () => {
    // 20 Slots: 2000 fuel, past the cap; 900 is 800 short = 80 min.
    const wait = fillHoldWait({ ...base, emptySlots: 20, fuel: 100 });
    expect(HOLD_WAKE_CAP_SHARE).toBe(0.9);
    expect(wait.minutes).toBeCloseTo(80, 6);
    expect(wait.why).toBe(
      "fuel at 90% of the cap in 1.3 h, before it covers the 20 empty Slots: the Fill hold Cooks as the fuel comes, so none of it is wasted at the cap"
    );
  });

  it("is the earlier of the two", () => {
    // 9.5 Slots' fuel (950) is past 900: the cap's share comes first.
    expect(
      fillHoldWait({ ...base, emptySlots: 9, cost: 105, fuel: 0 }).why
    ).toStartWith("fuel at 90% of the cap");
    expect(
      fillHoldWait({ ...base, emptySlots: 8, cost: 105, fuel: 0 }).why
    ).toStartWith("fuel for the 8 empty Slots");
  });
});

describe("seenByRun: what the last Auto Cycle saw on screen (#264)", () => {
  const MIN = 60_000;
  /** A Cycle that ended at `end` with the fuel bar on `cookTier` and a best Combo. */
  const cycle = (
    end: number,
    cookTier: number | null,
    bestComboAfter = 0
  ): CycleSummary => ({
    ...({} as CycleSummary),
    start: end - MIN,
    end,
    bestComboAfter,
    cookTier,
  });
  const history = (...summaries: CycleSummary[]) => ({
    now: 100 * MIN,
    summaries,
  });

  it("the best Combo is the highest a Cycle made, at once: the record only rises", () => {
    // The Sample Save has no best Combo (0).
    const seen = seenByRun(
      station(),
      history(cycle(10 * MIN, 32, 13_123), cycle(20 * MIN, 32, 900)),
      30 * MIN
    );
    expect(seen.bestCombo).toBe(13_123);
    expect(
      seenByRun(
        station((sushi) => {
          sushi[4]![8] = 20_000;
        }),
        history(cycle(10 * MIN, 32, 13_123)),
        30 * MIN
      ).bestCombo
    ).toBe(20_000);
  });

  it("the last Cycle's fuel bar wins over a Save received before it ended or within a cloud-write interval after", () => {
    // The Sample Save's bar shows Tier 4.
    const h = history(cycle(10 * MIN, 30), cycle(20 * MIN, 32));
    expect(seenByRun(station(), h, 5 * MIN).cookTierOnBar).toBe(32);
    expect(seenByRun(station(), h, 24 * MIN).cookTierOnBar).toBe(32);
  });

  it("a Save received more than a cloud-write interval after the Cycle wins: the player may have moved the bar", () => {
    const h = history(cycle(20 * MIN, 32));
    expect(seenByRun(station(), h, 26 * MIN).cookTierOnBar).toBe(4);
  });

  it("no Cycle with a fuel bar (older summaries, or none): the Save's", () => {
    expect(seenByRun(station(), undefined, 5 * MIN)).toEqual({
      bestCombo: 0,
      cookTierOnBar: 4,
    });
    expect(
      seenByRun(station(), history(cycle(20 * MIN, null)), 5 * MIN)
        .cookTierOnBar
    ).toBe(4);
  });
});
