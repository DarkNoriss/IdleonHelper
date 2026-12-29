import { describe, expect, it } from "bun:test";
import { type NextStep, nextSteps, stepLine } from "./next-steps";
import {
  kinds,
  noWind,
  run,
  type Sushi,
  station,
  step,
} from "./testing/sample-next-steps";

/** Every owned Slot holds a Top Tier sushi but r0c0, a Tier 10. */
const full = (sushi: Sushi) => {
  sushi[0] = (sushi[0] as number[]).map((t, at) =>
    Number(sushi[1]![at]) < 0 ? t : at === 0 ? 9 : 63
  );
};

// The Sample Save (see docs/game-data/sushi-station.md): max Cook tier 36,
// fuel 9.37e10 over a cap of 4.11e10, the fuel bar on Tier 4 (Sushi[4][4] = 3), 61 empty
// Slots, every Fire green, Combo Meter not owned, bucks 4.9e35, Heat of the
// East Wind owned: the Cook tier is 32 (c* - 4) and its fuel fills the Board,
// so the Fill hold's Burst plays on the full Board, Salt first.

describe("nextSteps on the Sample Save", () => {
  it("lists the steps in order: buy, Slots, Fires, Cook tier, Cook, Shakers, Burst, organize (without the Wind)", () => {
    const order: NextStep["kind"][] = [
      "buy",
      "slots",
      "fires",
      "cook-tier",
      "cook",
      "shakers",
      "burst",
      "park",
      "saffron",
      "knowledge",
    ];
    const got = kinds(run({}, noWind).steps);
    expect(got.at(0)).toBe("buy");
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

  it("on the Sample Save the Consolidation Merges the Stranded pairs the held Burst leaves", () => {
    // The limited mode (#267): Cook tier 32, and the Fill hold wakes for the
    // fuel of every empty Slot rather than staying for it.
    const { steps } = run({ limitGameWindow: true });
    const c = step(steps, "consolidation")!;
    // The held Burst is played Combo first (ADR 0039); on the Sample Save it
    // leaves 11 pairs of Stranded sushi (3 with Priority Auto's objective).
    expect(c.decision).toBe("Consolidation: 11 Merges of Stranded sushi");
    expect(c.reason).toEndWith(": 11 Slots freed, Tier limit 54 -> 57");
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
    // The Upgrade Script does it.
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

  it("waits for fuel when it is under the Cook's cost", () => {
    const { steps } = run({}, (sushi) => {
      noWind(sushi);
      sushi[4]![0] = 1.5e10; // 3.9e8 short of a Tier 36 Cook
    });
    const cook = step(steps, "cook")!;
    expect(cook.decision).toBe("wait for fuel, then Cook Tier 36");
    expect(cook.reason).toContain("fuel is the Bottleneck");
  });

  it("only shops before Tier Vision is owned", () => {
    const { steps } = run({}, (sushi) => {
      sushi[2]![43] = 0;
    });
    expect(kinds(steps)).toEqual(["buy"]);
    expect(step(steps, "buy")!.decision).toContain("Sushi Tier Vision");
  });

  it("holds Salt and Pepper while the fuel cannot fill the Board, and lists Saffron after the park", () => {
    const steps = run({}, noWind).steps;
    const shakers = step(steps, "shakers")!;
    expect(shakers.decision).toBe("no Salt or Pepper now");
    expect(shakers.reason).toMatch(
      /^Salt waits for a full Board: the fuel is there for 6 of the 61 Cooks of Tier 36 that fill it; Pepper waits for a full Board: the fuel is there for 6 of /
    );
    expect(stepLine(step(steps, "saffron")!)).toBe(
      "use Saffron — Saffron (12 left): it pays hours of bucks at the Board's rate, the most while the Board is organized"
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
    expect(kinds(steps).slice(-1)).toEqual(["knowledge"]);
    const knowledge = step(steps, "knowledge")!;
    expect(stepLine(knowledge)).toBe(
      "Open the Knowledge tab: 3 levels pending on Tiers 61, 62 — banked Knowledge EXP becomes levels only while the BONUS tab is open: Tier 61 +2, Tier 62 +1"
    );
    expect(knowledge.youDoThis).toBe(false);
  });

  it("counts the EXP of Cook's own Creations since the Save toward a pending level", () => {
    const knowledgeExp = Array.from({ length: 64 }, (_, t) =>
      t === 62 ? 3 : 0
    );
    const steps = nextSteps({ station: station(), knowledgeExp }).steps;
    expect(step(steps, "knowledge")!.decision).toBe(
      "Open the Knowledge tab: 1 level pending on Tier 63"
    );
  });

  it("organizes: the parked layout outlines the Slots that change", () => {
    const result = run();
    const park = step(result.steps, "park")!;
    expect(park.decision).toMatch(/^organize: \d+ Slots change$/);
    // The outline counts every Slot the Cycle changes, the Burst's included.
    expect(result.changed.length).toBeGreaterThanOrEqual(
      Number(/\d+/.exec(park.decision)![0])
    );
    expect(result.now.positions).toHaveLength(120);
  });
});
