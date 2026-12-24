import { describe, expect, it } from "bun:test";
import type { RawJson } from "@/types/raw-json";
import sampleSave from "../../docs/game-data/sample-save.json";
import { parseDaily } from "./daily";

/** The Sample Save has its last Spare place taken, 16 free and 18 Ulti Cogs
 *  waiting, and a Super Bit and Cog Lover for 5 Jewel Cogs a day. It leaves
 *  `OptLacc` out, so what was taken today is made up here. */
const optLacc = (values: Record<number, unknown>): unknown[] =>
  Array.from({ length: 701 }, (_, i) => values[i] ?? 0);

const daily = (data: Record<string, unknown> = {}) =>
  parseDaily({
    ...sampleSave,
    data: {
      ...sampleSave.data,
      OptLacc: optLacc({ 195: 560, 311: "n", 414: 2 }),
      ...data,
    },
  } as unknown as RawJson);

const jewelCogs = (data?: Record<string, unknown>) =>
  daily(data).allowances.find(({ allowance }) => allowance === "jewelCogs");

/** A Sample Save list with places changed. */
const changed = (
  key: "CogO" | "Tower",
  change: (value: unknown, index: number) => unknown
) =>
  JSON.stringify((JSON.parse(sampleSave.data[key]) as unknown[]).map(change));

const spare = (index: number) => index >= 108 && index < 228;
/** The Spare places all taken but the first `free`. */
const withFree = (free: number) =>
  changed("CogO", (cog, i) =>
    spare(i) ? (i < 108 + free ? "Blank" : "Cog0A00") : cog
  );
const ultiProgress = (progress: unknown) =>
  changed("Tower", (value, i) => (i === 65 ? progress : value));

const RESET = {
  TimeAway: JSON.stringify({ GlobalTime: 1_800_000_000, ShopRestock: 7200 }),
};
const LOST_AT = 1_800_007_200_000;

describe("the Daily allowances of a Save", () => {
  it("are the gem-boss kills and the Jewel Cogs, with what a daily Script needs", () => {
    expect(daily(RESET).allowances).toEqual([
      {
        allowance: "gemBossKills",
        left: 10,
        blockedBy: null,
        lostAt: LOST_AT,
        page: "general/boss-farmer",
        script: { id: "general.gemBossFarmer.run", mode: null },
      },
      {
        allowance: "jewelCogs",
        left: 3,
        blockedBy: null,
        lostAt: LOST_AT,
        page: "world3/construction",
        script: null,
      },
    ]);
  });

  it("say what blocks the Jewel Cogs", () => {
    expect(jewelCogs({ CogO: withFree(0) })?.blockedBy).toBe(
      "noFreeSparePlace"
    );
    expect(jewelCogs({ Tower: ultiProgress(31_249_999) })?.blockedBy).toBe(
      "tooFewWaiting"
    );
    expect(
      jewelCogs({ Tower: ultiProgress(31_250_000) })?.blockedBy
    ).toBeNull();
  });

  it("have none left once all are taken, or without the Super Bit", () => {
    const taken = (n: number) => ({ OptLacc: optLacc({ 311: "n", 414: n }) });
    expect(jewelCogs(taken(5))?.left).toBe(0);
    expect(jewelCogs(taken(6))?.left).toBe(0);
    const Gaming = Object.assign([...sampleSave.data.Gaming], { 12: "ab" });
    expect(jewelCogs({ Gaming })?.left).toBe(0);
  });

  it("leave out an allowance with a number that cannot be read", () => {
    const names = (data: Record<string, unknown>) =>
      daily(data).allowances.map(({ allowance }) => allowance);
    expect(names({ OptLacc: [] })).toEqual([]);
    expect(names({ OptLacc: optLacc({ 195: "x", 414: "x" }) })).toEqual([]);
    expect(names({ Gaming: "" })).toEqual(["gemBossKills"]);
    expect(names({ Spelunk: "" })).toEqual(["gemBossKills"]);
    expect(names({ Tower: "" })).toEqual(["gemBossKills"]);
    expect(names({ CogO: "" })).toEqual(["gemBossKills"]);
  });

  it("do not know when they are lost without both of the game's clocks", () => {
    for (const TimeAway of ["", '{"GlobalTime":1}', '{"ShopRestock":1}']) {
      expect(
        daily({ TimeAway }).allowances.map(({ lostAt }) => lostAt)
      ).toEqual([null, null]);
    }
  });
});

describe("free Spare places that the Save proves only in part", () => {
  /** Vial 31 is owned and what it gives is not known; nothing lies past place
   *  60, so where the usable places end is open. */
  const partly = (from: number) =>
    changed("CogO", (cog, i) =>
      spare(i) ? (i < 108 + from ? "Cog0A00" : "Blank") : cog
    );

  it("do not count as none, nor as free", () => {
    expect(jewelCogs({ CogO: partly(60) })?.blockedBy).toBe("unknown");
    expect(daily({ CogO: partly(60) }).smallCogs).toBeNull();
  });

  it("are free for sure inside the places the account has at least", () => {
    expect(jewelCogs({ CogO: partly(10) })?.blockedBy).toBeNull();
  });

  it("are not known where a place cannot be read", () => {
    const CogO = changed("CogO", (cog, i) =>
      spare(i) ? (i === 108 ? null : "Cog0A00") : cog
    );
    expect(jewelCogs({ CogO })?.blockedBy).toBe("unknown");
  });
});

describe("room for the next Small cogs", () => {
  it("is short when fewer Spare places are free than come at the reset", () => {
    expect(daily().smallCogs).toBeNull();
    expect(daily({ CogO: withFree(2) }).smallCogs).toBeNull();
    expect(daily({ ...RESET, CogO: withFree(1) }).smallCogs).toEqual({
      coming: 2,
      room: 1,
      lostAt: LOST_AT,
    });
    expect(daily({ CogO: withFree(0) }).smallCogs).toMatchObject({ room: 0 });
  });

  it("is not short when none come or their number cannot be read", () => {
    const CogO = withFree(0);
    const locked = JSON.stringify([Array.from({ length: 240 }, () => 0)]);
    expect(daily({ CogO, Research: locked }).smallCogs).toBeNull();
    expect(daily({ CogO, Research: "" }).smallCogs).toBeNull();
    expect(daily({ CogO, OptLacc: [] }).smallCogs).toBeNull();
  });
});
