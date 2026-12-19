import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiSettings } from "@/types/scripts";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import {
  mustHaveRows,
  NEXT_CYCLE_MAX_MINUTES,
  type NextStep,
  type NextSteps,
  nextSteps,
  nextUpgrade,
  stepLine,
} from "./next-steps";
import { FIRE } from "./optimizer";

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

const step = (steps: readonly NextStep[], kind: NextStep["kind"]) =>
  steps.find((s) => s.kind === kind);

const kinds = (steps: readonly NextStep[]) => steps.map((s) => s.kind);

// The Sample Save (see docs/game-data/sushi-station.md): max Cook tier 36,
// fuel 9.37e10 over a cap of 4.11e10, the fuel bar on Tier 4 (Sushi[4][4] = 3), 61 empty
// Slots, every Fire green, Combo Meter not owned, bucks 4.9e35.

describe("nextSteps on the Sample Save", () => {
  it("lists Auto's steps in Cycle order: buy, Slots, Fires, Cook tier, Cook, Burst, Shakers, park, sleep", () => {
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
    const got = kinds(run().steps);
    expect(got.at(0)).toBe("buy");
    expect(got.at(-1)).toBe("sleep");
    expect(got).toEqual(order.filter((k) => got.includes(k)));
    for (const k of ["cook-tier", "cook", "burst", "park"] as const) {
      expect(got).toContain(k);
    }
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

  it("turns the fuel bar from Tier 4 to the picked Tier 36, then Cooks 6 (9.37e10 fuel at 1.53e10 a Cook)", () => {
    const { steps } = run();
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
    expect(step(steps, "sleep")!.decision).toContain("min");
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
    const steps = run().steps;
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
    const steps = run({}, full).steps;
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
    const next = nextUpgrade(unseared(), { reserveHours: 0 })!;
    expect(next.pick.name).toBe("Seared Knowledge");
    expect(next.pick.gain).toBeGreaterThan(0);
    expect(next.reason).toContain("Knowledge");
    expect(
      step(nextSteps({ station: unseared() }).steps, "buy")?.decision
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

/** Combo Meter owned and the best Combo `record` (`Sushi[4][8]`). */
const comboMeter =
  (record: number, more: (sushi: Sushi) => void = () => {}) =>
  (sushi: Sushi) => {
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
      /^Hold for a Combo record: 45 of 100 Slots, planned \d+ vs best 692$/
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
    // Pepper stays after the Bursts: the Board the record Burst leaves has Slots free.
    expect(shakers.decision).toBe("use Salt");
    expect(shakers.reason).toStartWith(
      "Salt (11 left) on the full Board right before the record Burst:"
    );
    expect(shakers.reason).toMatch(
      /Pepper waits for a full Board: \d+ Slots? empty$/
    );
    expect(kinds(steps).indexOf("shakers")).toBe(
      kinds(steps).indexOf("burst") - 1
    );
  });
});
