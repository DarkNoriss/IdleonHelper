import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { MineheadSave } from "@/types/minehead";
import { parseMinehead } from "./minehead";

const SAMPLE = readFileSync(
  path.resolve(import.meta.dir, "../../docs/game-data/sample-save.json"),
  "utf8"
);

type Data = Record<string, unknown>;

const sampleData = (): Data => (JSON.parse(SAMPLE) as { data: Data }).data;

/** The Sample Save with keys of `data` replaced. */
const parsed = (data: Data = {}): MineheadSave => {
  const minehead = parseMinehead({ data: { ...sampleData(), ...data } });
  if (minehead === null) {
    throw new Error("no Minehead in the Save");
  }
  return minehead;
};

/** `Research` of the Sample Save with one of its lists replaced or changed. */
const research = (list: number, change: (values: unknown[]) => unknown) => {
  const lists = JSON.parse(sampleData().Research as string) as unknown[][];
  return {
    Research: JSON.stringify(lists.with(list, change(lists[list]!) as never)),
  };
};

/** A list with `value` at `index` and nothing readable before it. */
const only = (index: number, value: unknown): unknown[] => [
  ...Array.from({ length: index }, () => null),
  value,
];

describe("Minehead of the Sample Save", () => {
  it("has the levels, Mine Currency, daily tries, Opponents and best Hit", () => {
    const minehead = parsed();
    expect(minehead).toMatchObject({
      open: true,
      opponentsBeaten: 12,
      mineCurrency: 6_089_279.057267161,
      bestHit: 100_504.95,
      triesLeft: 3,
      square147: 0,
      doubledUpgrades: [],
      jellyBosses: 10,
      summereadingLevel: 210,
    });
    expect(minehead.upgradeLevels).toEqual([
      96, 6, 5, 56, 66, 75, 2, 51, 2, 13, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0,
    ]);
  });

  it("does not know Emporium 45, and knows the other cuts of Depth Charges", () => {
    expect(parsed().depthChargeCuts).toEqual({
      superBit66: true,
      cloud41: true,
      emporium45: null,
      legendTalent40: 0,
    });
  });
});

describe("what the Save says", () => {
  it("reads the clocks of the daily reset", () => {
    expect(
      parsed({ TimeAway: '{"GlobalTime":1700000000.5,"ShopRestock":3600}' })
    ).toMatchObject({ gameClock: 1_700_000_000.5, secondsToReset: 3600 });
  });

  it("is not open while square 129 has no level", () => {
    expect(parsed(research(0, (levels) => levels.with(129, 0))).open).toBe(
      false
    );
  });

  it("names the doubled upgrades", () => {
    expect(
      parsed({ Spelunk: JSON.stringify(only(51, [4, 9])) }).doubledUpgrades
    ).toEqual([4, 9]);
  });

  it("tells each cut that the account has", () => {
    const cuts = parsed({
      Gaming: only(12, "_ab答"),
      WeeklyBoss: '{"d_41":-1}',
      Ninja: JSON.stringify(only(102, only(9, "_abS"))),
      Spelunk: JSON.stringify(only(18, only(40, 3))),
    }).depthChargeCuts;
    expect(cuts).toEqual({
      superBit66: true,
      cloud41: true,
      emporium45: true,
      legendTalent40: 3,
    });
  });

  it("tells each cut that the account lacks", () => {
    // Bonus 46 (T) and Super Bit 67 are others; cloud 41 is still in progress.
    const cuts = parsed({
      Gaming: only(12, "_ab筒"),
      WeeklyBoss: '{"d_41":46}',
      Ninja: JSON.stringify(only(102, only(9, "_absT"))),
    }).depthChargeCuts;
    expect(cuts).toMatchObject({
      superBit66: false,
      cloud41: false,
      emporium45: false,
    });
  });

  it("takes a cloud not begun, and letters still at 0, for not there", () => {
    const cuts = parsed({
      Gaming: only(12, 0),
      WeeklyBoss: '{"d_0":-1}',
      Ninja: JSON.stringify(only(102, only(9, 0))),
    }).depthChargeCuts;
    expect(cuts).toMatchObject({
      superBit66: false,
      cloud41: false,
      emporium45: false,
    });
  });
});

describe("what cannot be read is unknown", () => {
  it("has no Minehead without a readable Research", () => {
    expect(parseMinehead(null)).toBeNull();
    expect(parseMinehead({ data: {} })).toBeNull();
    expect(parseMinehead({ data: { Research: "[[" } })).toBeNull();
  });

  it("leaves every field unknown that the Save lacks", () => {
    expect(parseMinehead({ data: { Research: "[]" } })).toEqual({
      open: null,
      opponentsBeaten: null,
      mineCurrency: null,
      bestHit: null,
      triesLeft: null,
      square147: null,
      gameClock: null,
      secondsToReset: null,
      upgradeLevels: Array.from({ length: 29 }, () => null),
      doubledUpgrades: null,
      jellyBosses: null,
      summereadingLevel: null,
      damageArtifact: null,
      depthChargeCuts: {
        superBit66: null,
        cloud41: null,
        emporium45: null,
        legendTalent40: null,
      },
    });
  });

  it("keeps the other numbers when one cannot be read", () => {
    const minehead = parsed(research(7, (state) => state.with(8, "?")));
    expect(minehead.triesLeft).toBeNull();
    expect(minehead.opponentsBeaten).toBe(12);
    const { upgradeLevels } = parsed(
      research(8, (levels) => levels.with(6, null))
    );
    expect(upgradeLevels[6]).toBeNull();
    expect(upgradeLevels[7]).toBe(51);
  });

  it("does not know the shrine or the Jelly bosses when unreadable", () => {
    for (const Tower of ["", "[[", "[]", JSON.stringify(only(23, "?"))]) {
      expect(parsed({ Tower }).summereadingLevel).toBeNull();
    }
    expect(parsed({ Tower: JSON.stringify(only(23, 0)) })).toMatchObject({
      summereadingLevel: 0,
      jellyBosses: 10,
    });
    const minehead = parsed(research(7, (state) => state.with(9, null)));
    expect(minehead.jellyBosses).toBeNull();
    expect(minehead.summereadingLevel).toBe(210);
  });

  it("reads the tier of the Sailing artifact that raises base damage", () => {
    const Sailing = JSON.stringify([[], [], [], only(38, 5)]);
    expect(parsed({ Sailing }).damageArtifact).toBe(5);
    expect(parsed({ Sailing: "" }).damageArtifact).toBeNull();
  });

  it("does not know the doubled upgrades when one entry is unreadable", () => {
    expect(
      parsed({ Spelunk: JSON.stringify(only(51, [4, null])) }).doubledUpgrades
    ).toBeNull();
  });

  it("does not take a cloud with an unreadable value for unfinished", () => {
    expect(
      parsed({ WeeklyBoss: '{"d_41":"?"}' }).depthChargeCuts.cloud41
    ).toBeNull();
  });
});
