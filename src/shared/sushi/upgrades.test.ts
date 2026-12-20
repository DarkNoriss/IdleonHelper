import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import {
  computeUniqueSushi,
  SUSHI_UPGRADE,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { boardFromSave, parseBoard } from "./board";
import { COOK_RATE_BUDGET } from "./optimizer";
import { comboMulti } from "./rules";
import { upgradeTerms } from "./upgrade-terms";
import {
  candidateFor,
  decideUpgrade,
  idAt,
  MIN_PICK_GAIN,
  MUST_HAVE_IDS,
  planShopping,
  positionOf,
  researchGateFromBanner,
  researchGateFromSave,
  saffronBucks,
  SHOP_ROWS,
  type Shop,
  shopMetrics,
  shopFromSave,
  stationWithBoard,
  upgradeCandidates,
} from "./upgrades";

const ID = {
  hourlyWageMeter: 41,
  superiorSushiSkillz: 6,
  comboMeter: 39,
  customerSurchargeIV: 33,
  heatOfTheEastWind: 29,
  fuelCapacityI: 1,
  fastburnFuelI: 8,
} as const;

/** The Sample Save's shop with levels (by id), bucks and Research changed. */
const sample = (
  change: {
    levels?: Record<number, number>;
    bucks?: number;
    research?: number;
    /** The limited mode's Cook rate budget (#267), ADR 0015's 120. */
    limited?: boolean;
  } = {}
): Shop => {
  const station = parseSushiStation(sampleSave)!;
  const shop = shopFromSave(
    change.limited === true
      ? { ...station, cookRateBudget: COOK_RATE_BUDGET }
      : station
  );
  const levels = [...shop.levels];
  for (const [id, level] of Object.entries(change.levels ?? {})) {
    levels[Number(id)] = level;
  }
  return {
    ...shop,
    levels,
    bucks: change.bucks ?? shop.bucks,
    gate:
      change.research === undefined ? shop.gate : { level: change.research },
  };
};

describe("Research gate", () => {
  it("from the Save: the highest character's level, with that character named (the Save names no active one)", () => {
    // Characters 0-9 have Research 60 but character 2 has 67; character 10 has 0.
    expect(researchGateFromSave(parseSushiStation(sampleSave)!)).toEqual({
      level: 67,
      character: 2,
    });
  });

  it("from the first banner: every row above is open, so one under that row's requirement", () => {
    // #209: the first banner (RESEARCH LV 68) sat on row 41 with Research 67.
    expect(researchGateFromBanner(41)).toEqual({ level: 67 });
    expect(researchGateFromBanner(46).level).toBe(Number.POSITIVE_INFINITY);
  });

  it("a row above the gate is no candidate: Potassium Firelighter (row 41, Research 68) at 67", () => {
    const rows = upgradeCandidates(sample()).map((c) => c.position);
    expect(rows).not.toContain(41);
    expect(rows).toContain(40);
  });
});

describe("Must-have upgrades", () => {
  it("on the Sample Save, Combo Meter (row 12, not owned) is bought before anything else", () => {
    const d = decideUpgrade(sample());
    expect(d.kind).toBe("buy");
    if (d.kind === "buy") {
      expect(d.pick.id).toBe(ID.comboMeter);
      expect(d.pick.position).toBe(12);
      expect(d.pick.mustHave).toBe(true);
      expect(d.reason).toStartWith("Must-have Combo Meter");
    }
  });

  it("an open Must-have that does not fit is saved for: nothing else is bought, though Hourly Wage Meter would fit", () => {
    const shop = sample({ levels: { [ID.hourlyWageMeter]: 0 }, bucks: 100 });
    expect(
      candidateFor(shop, positionOf(ID.hourlyWageMeter))!.cost
    ).toBeLessThan(100);
    const d = decideUpgrade(shop);
    expect(d.kind).toBe("save");
    if (d.kind === "save") {
      expect(d.pick.id).toBe(ID.comboMeter);
      expect(d.short).toBeGreaterThan(0);
    }
  });

  it("a Research-locked Must-have blocks nothing", () => {
    // Combo Meter needs Research 33.
    const d = decideUpgrade(
      sample({
        levels: { [ID.hourlyWageMeter]: 0 },
        bucks: 100,
        research: 32,
      })
    );
    expect(d.kind).toBe("buy");
    if (d.kind === "buy") {
      expect(d.pick.id).toBe(ID.hourlyWageMeter);
    }
  });

  it("an owned Must-have is not saved for: Tier Vision's further levels are an ordinary row", () => {
    const owned = sample({ levels: { [ID.comboMeter]: 1 } });
    const d = decideUpgrade(owned);
    expect(d.kind).toBe("buy");
    if (d.kind === "buy") {
      expect(d.pick.mustHave).toBe(false);
    }
  });
});

describe("gatekeepers", () => {
  it("a row behind level-0 rows is one candidate: those rows to level 1, then the row, costs summed, scored by the row's own gain", () => {
    // Rows 35 (Fastburn Fuel V) and 36 (Sasaphrax Saffron) at 0 gate row 37 (Customer Surcharge IV).
    const gated = sample({
      levels: { [idAt(35)]: 0, [idAt(36)]: 0, [ID.customerSurchargeIV]: 0 },
    });
    const c = candidateFor(gated, 37)!;
    expect(c.buys.map((b) => b.position)).toEqual([35, 36, 37]);
    expect(c.cost).toBeCloseTo(
      c.buys.reduce((s, b) => s + b.cost, 0),
      -10
    );
    // Its gain is Customer Surcharge IV's alone: what it adds with 35 and 36 already owned.
    const open = sample({ levels: { [ID.customerSurchargeIV]: 0 } });
    expect(c.gain).toBeCloseTo(candidateFor(open, 37)!.gain, 12);
    // Row 36 is a candidate of its own behind row 35.
    expect(candidateFor(gated, 36)!.buys.map((b) => b.position)).toEqual([
      35, 36,
    ]);
  });
});

/**
 * Combo Meter owned, bucks for one Superior Sushi Skillz level, and no Heat
 * of the East Wind (Research 49 keeps its Must-have locked): Auto cooks `c*`,
 * so a higher max Cook tier changes the Tier cooked.
 */
const ready = () =>
  sample({
    levels: { [ID.comboMeter]: 1, [ID.heatOfTheEastWind]: 0 },
    bucks: 3.1e20,
    research: 49,
  });

describe("greedy pick and reserve", () => {
  it("buys the affordable row with the best gain per cost", () => {
    const shop = ready();
    const d = decideUpgrade(shop);
    expect(d.kind).toBe("buy");
    if (d.kind !== "buy") {
      return;
    }
    // Superior Sushi Skillz 36 raises the Cook tier: 3.08e20 bucks.
    expect(d.pick.id).toBe(ID.superiorSushiSkillz);
    const affordable = upgradeCandidates(shop).filter(
      (c) => c.cost <= shop.bucks
    );
    expect(Math.max(...affordable.map((c) => c.score))).toBe(d.pick.score);
  });

  it("never spends below the reserve: one hour of income holds the same pick back", () => {
    const d = decideUpgrade(ready(), { reserveHours: 1 });
    expect(d.kind).toBe("wait");
    if (d.kind === "wait") {
      expect(d.next?.id).toBe(ID.superiorSushiSkillz);
      expect(d.reason).toContain("reserve");
    }
  });

  it("a shopping plan spends at most the bucks and ends on what stops it", () => {
    const shop = ready();
    const { picks, end } = planShopping(shop);
    expect(picks.map((p) => p.id)).toEqual([ID.superiorSushiSkillz]);
    expect(end.kind).toBe("wait");
  });

  it("a row refused this visit is not picked again", () => {
    const d = decideUpgrade(ready(), {
      exclude: new Set([positionOf(ID.superiorSushiSkillz)]),
    });
    expect(d.kind === "buy" ? d.pick.id : null).not.toBe(
      ID.superiorSushiSkillz
    );
  });
});

/** Fuel Capacity I-V (ids 1-5) at 0: a cap that holds one Cook a Cycle. */
const capBound = () =>
  sample({
    levels: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, [ID.comboMeter]: 1 },
    bucks: 1e40,
  });

describe("Progress from the Cooks Auto really makes (ADR 0015, #263)", () => {
  it("limited mode: with the Wind and the Cook rate budget setting the Tier cooked (Tier 32, c* - 4), Superior Sushi Skillz adds no Progress: the Tier cooked does not change", () => {
    const shop = sample({
      levels: { [ID.comboMeter]: 1 },
      bucks: 3.1e20,
      limited: true,
    });
    const c = candidateFor(shop, positionOf(ID.superiorSushiSkillz))!;
    expect(c.gain).toBe(0);
    expect(decideUpgrade(shop).kind).toBe("wait");
  });

  it("with no Cook rate budget (the default, #267) the depth below c* is the study's 6 Tiers on the Sample Save, so Superior Sushi Skillz raises the Tier cooked: one Tier up is 2 / 1.83 the Progress per fuel", () => {
    const shop = sample({ levels: { [ID.comboMeter]: 1 }, bucks: 3.1e20 });
    const c = candidateFor(shop, positionOf(ID.superiorSushiSkillz))!;
    expect(c.gain).toBeCloseTo(Math.log(2 / 1.83), 2);
  });

  it("without the Wind it raises the Tier cooked: one Tier up is 2 / 1.83 the Progress per fuel", () => {
    const c = candidateFor(ready(), positionOf(ID.superiorSushiSkillz))!;
    expect(c.parts.map((p) => p.label)).toEqual(["Progress/hr"]);
    expect(c.gain).toBeCloseTo(Math.log(2 / 1.83), 2);
  });

  it("while the cap sets the Cooks an hour, Fastburn Fuel adds no Progress (its fuel goes over the cap) and Fuel Capacity does", () => {
    const shop = capBound();
    const progress = (id: number) =>
      candidateFor(shop, positionOf(id))!.parts.find(
        (p) => p.label === "Progress/hr"
      )?.gain ?? 0;
    expect(progress(ID.fastburnFuelI)).toBe(0);
    expect(progress(ID.fuelCapacityI)).toBeGreaterThan(0);
    const { picks } = planShopping(shop);
    expect(picks.map((p) => p.id)).not.toContain(ID.fastburnFuelI);
  });

  it("a gain the reason text would show as 0.000% is not bought: the bucks are kept", () => {
    const shop = sample({
      levels: { [ID.comboMeter]: 1 },
      bucks: 3.1e20,
      limited: true,
    });
    // Superior Sushi Skillz is the one row that fits; give it a tiny gain.
    const tiny = (gain: number) => ({
      label: "tiny",
      gain: (before: readonly number[], after: readonly number[]) =>
        after[ID.superiorSushiSkillz] !== before[ID.superiorSushiSkillz]
          ? gain
          : 0,
    });
    expect(MIN_PICK_GAIN).toBe(5e-6);
    expect(decideUpgrade(shop, { extraTerms: [tiny(1e-6)] }).kind).toBe("wait");
    const d = decideUpgrade(shop, { extraTerms: [tiny(1e-4)] });
    expect(d.kind === "buy" ? d.pick.id : null).toBe(ID.superiorSushiSkillz);
  });
});

describe("bucks per hour and Saffron (#244 live)", () => {
  /** The Sample Save with its best Combo set. */
  const withBest = (best: number) => {
    const station = parseSushiStation(sampleSave)!;
    const raw = structuredClone(station.rawSushiData) as unknown[][];
    raw[4]![8] = best;
    return { ...station, rawSushiData: raw };
  };

  it("carries the best Combo's bucks multi once Combo Meter is owned: the game showed 1.33e34/hr where the Save's Board alone made 1.83e33, best Combo 692 (8.11x)", () => {
    const station = withBest(692);
    const levels = [...station.upgradeLevels];
    levels[ID.comboMeter] = 0;
    const without = shopMetrics(station).bucksPerHour(levels);
    levels[ID.comboMeter] = 1;
    const withMeter = shopMetrics(station).bucksPerHour(levels);
    expect(withMeter / without).toBeCloseTo(comboMulti(692), 9);
    expect(comboMulti(692)).toBeCloseTo(8.11, 2);
  });

  it("a best Combo Auto made counts at once (#264): the higher of it and the Save's sets the multi", () => {
    const station = withBest(692);
    const levels = [...station.upgradeLevels];
    levels[ID.comboMeter] = 1;
    const saved = shopMetrics(station).bucksPerHour(levels);
    expect(
      shopMetrics(station, 13_123).bucksPerHour(levels) / saved
    ).toBeCloseTo(comboMulti(13_123) / comboMulti(692), 9);
    // A lower one than the Save's changes nothing.
    expect(shopMetrics(station, 100).bucksPerHour(levels)).toBe(saved);
    expect(comboMulti(13_123)).toBeCloseTo(44.08, 2);
  });

  it("one Saffron use pays round(1 + Sasaphrax Saffron's Q) hours of that: 15 h at level 14 (live: about 2e35 at 1.33e34/hr)", () => {
    const station = withBest(692);
    const levels = [...station.upgradeLevels];
    levels[ID.comboMeter] = 1;
    levels[22] = 14;
    expect(
      saffronBucks(station, levels) / shopMetrics(station).bucksPerHour(levels)
    ).toBeCloseTo(Math.round(1 + upgradeQTY(22, levels)), 9);
    expect(Math.round(1 + upgradeQTY(22, levels))).toBe(15);
  });
});

describe("Potassium Firelighter on its own gain (ADR 0022)", () => {
  it("is bought on gain per cost for its Sparks, not only as the way to No Tax on Tips", () => {
    const shop = sample({
      levels: { [ID.comboMeter]: 1 },
      research: 68,
      bucks: 1e30,
    });
    const potassium = positionOf(SUSHI_UPGRADE.potassiumFirelighter);
    const exclude = new Set(
      Array.from({ length: SHOP_ROWS }, (_, p) => p).filter(
        (p) => p !== potassium
      )
    );
    const d = decideUpgrade(shop, {
      exclude,
      extraTerms: upgradeTerms(shop.station),
    });
    expect(d.kind).toBe("buy");
    if (d.kind !== "buy") {
      return;
    }
    expect(d.pick.buys.map((b) => b.id)).toEqual([
      SUSHI_UPGRADE.potassiumFirelighter,
    ]);
    expect(d.pick.gain).toBeGreaterThan(MIN_PICK_GAIN);
    expect(d.reason).toContain("Sparks");
  });

  it("is not a Must-have", () => {
    expect(MUST_HAVE_IDS).not.toContain(SUSHI_UPGRADE.potassiumFirelighter);
  });
});

describe("the read Board over a trailing Save (#277)", () => {
  /** The Sample Save with its Board's Tiers (0-based, -1 none) and Fires replaced. */
  const withBoard = (tiers: Record<number, number>, fires?: number[]) => {
    const station = parseSushiStation(sampleSave)!;
    const raw = structuredClone(station.rawSushiData) as number[][];
    raw[0] = raw[0]!.map((t, i) => (i in tiers ? tiers[i]! : t));
    if (fires !== undefined) {
      raw[3] = fires;
    }
    return { ...station, rawSushiData: raw };
  };
  const levelsOf = (station: { upgradeLevels: readonly number[] }) => [
    ...station.upgradeLevels,
  ];

  it("a Save whose Board trails the screen: the bucks per hour are the read Board's, not the Save's (pass 6: 3.2e34/h shown, 1.42e35/hr in the game)", () => {
    const save = withBoard({ 0: -1, 1: -1, 2: -1 });
    // The screen after a Burst the Save has not caught up with: Slots 0-2
    // hold Tier 60, 57 and 60, and every Fire is Charcoal (0).
    const screen = withBoard({ 0: 59, 1: 56, 2: 59 }, Array(15).fill(0));
    const read = boardFromSave({
      tiers: screen.rawSushiData[0] as number[],
      plates: screen.rawSushiData[1] as number[],
      fires: screen.rawSushiData[3] as number[],
    });
    const levels = levelsOf(save);
    const fromScreen = shopMetrics(screen).bucksPerHour(levels);
    expect(fromScreen).not.toBeCloseTo(
      shopMetrics(save).bucksPerHour(levels),
      0
    );
    expect(
      shopMetrics(stationWithBoard(save, read)).bucksPerHour(levels)
    ).toBeCloseTo(fromScreen, 6);
  });

  it("an Unreadable Slot keeps the Save's Tier, and one the Save has empty earns nothing", () => {
    const save = withBoard({ 1: -1 });
    const read = parseBoard(
      ["? ? 60h"],
      (save.rawSushiData[3] as number[]).slice()
    );
    const levels = levelsOf(save);
    // Slot 0 keeps the Save's Tier 60, Slot 1 (empty in the Save) nothing,
    // Slot 2 is read; positions past them are locked on this screen.
    const expected = withBoard(
      Object.fromEntries(
        Array.from({ length: 120 }, (_, i) => [i, i === 0 || i === 2 ? 59 : -1])
      )
    );
    const raw = expected.rawSushiData as number[][];
    raw[1] = raw[1]!.map((_, i) => (i === 2 ? 1 : i < 2 ? 0 : -1));
    expect(
      shopMetrics(stationWithBoard(save, read)).bucksPerHour(levels)
    ).toBeCloseTo(shopMetrics(expected).bucksPerHour(levels), 6);
  });

  it("a Tier on the read Board past the Save's unique sushi counts as made: 60 unique in the Save, a Tier 62 on screen makes 62", () => {
    const save = withBoard({});
    expect(computeUniqueSushi(save.rawSushiData)).toBe(60);
    const read = boardFromSave({
      tiers: (save.rawSushiData[0] as number[]).map((t, i) =>
        i === 0 ? 61 : t
      ),
      plates: save.rawSushiData[1] as number[],
      fires: save.rawSushiData[3] as number[],
    });
    const laid = stationWithBoard(save, read);
    expect(computeUniqueSushi(laid.rawSushiData)).toBe(62);
    // The Save itself is not changed.
    expect(computeUniqueSushi(save.rawSushiData)).toBe(60);
  });
});
