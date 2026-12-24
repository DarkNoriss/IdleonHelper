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

const RESEARCH = JSON.parse(sampleSave.data.Research) as unknown[][];
/** `Research` with numbers of one of its lists changed. */
const research = (list: number, values: Record<number, unknown>) => ({
  Research: JSON.stringify(
    RESEARCH.map((old, i) =>
      i === list ? Object.assign([...old], values) : old
    )
  ),
});
const minehead = (data?: Record<string, unknown>) =>
  daily(data).allowances.find(({ allowance }) => allowance === "minehead");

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

/** Nothing taken today, with the legend talent Cog Lover at a level. */
const cogLover = (level: number) => {
  const spelunk = JSON.parse(sampleSave.data.Spelunk) as unknown[][];
  spelunk[18]![18] = level;
  return { OptLacc: optLacc({ 311: "n" }), Spelunk: JSON.stringify(spelunk) };
};

const RESET = {
  TimeAway: JSON.stringify({ GlobalTime: 1_800_000_000, ShopRestock: 7200 }),
};
const LOST_AT = 1_800_007_200_000;

describe("the Daily allowances of a Save", () => {
  it("are the gem-boss kills, the Jewel Cogs and the daily tries, with what a daily Script needs", () => {
    expect(daily({ ...RESET, ...research(7, { 8: 3 }) }).allowances).toEqual([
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
        aDay: 5,
        blockedBy: null,
        lostAt: LOST_AT,
        page: "world3/construction",
        script: { id: "world3.construction.construction", mode: "collect" },
      },
      {
        allowance: "minehead",
        left: 3,
        blockedBy: null,
        lostAt: LOST_AT,
        page: "world7/minehead",
        script: { id: "world7.minehead.minehead", mode: "play" },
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

  it("carry the account's own number of Jewel Cogs a day", () => {
    expect(jewelCogs(cogLover(0))).toMatchObject({ left: 1, aDay: 1 });
    expect(jewelCogs(cogLover(1))).toMatchObject({ left: 3, aDay: 3 });
  });

  it("leave out an allowance with a number that cannot be read", () => {
    const names = (data: Record<string, unknown>) =>
      daily(data).allowances.map(({ allowance }) => allowance);
    expect(names({ OptLacc: [] })).toEqual(["minehead"]);
    expect(names({ OptLacc: optLacc({ 195: "x", 414: "x" }) })).toEqual([
      "minehead",
    ]);
    expect(names({ Gaming: "" })).toEqual(["gemBossKills", "minehead"]);
    expect(names({ Spelunk: "" })).toEqual(["gemBossKills", "minehead"]);
    expect(names({ Tower: "" })).toEqual(["gemBossKills", "minehead"]);
    expect(names({ CogO: "" })).toEqual(["gemBossKills", "minehead"]);
  });

  it("have no daily try left without Minehead, or with all Opponents beaten", () => {
    expect(minehead(research(7, { 4: 31, 8: 2 }))?.left).toBe(2);
    expect(minehead(research(7, { 4: 32, 8: 2 }))?.left).toBe(0);
    expect(minehead(research(0, { 129: 0 }))?.left).toBe(0);
    expect(minehead(research(7, { 8: 0 }))?.left).toBe(0);
  });

  it("leave out the daily tries when the Save does not tell them", () => {
    expect(minehead(research(7, { 8: "x" }))).toBeUndefined();
    expect(minehead(research(7, { 4: "x" }))).toBeUndefined();
    expect(minehead(research(0, { 129: "x" }))).toBeUndefined();
    expect(minehead({ Research: "" })).toBeUndefined();
  });

  it("do not know when they are lost without both of the game's clocks", () => {
    for (const TimeAway of ["", '{"GlobalTime":1}', '{"ShopRestock":1}']) {
      expect(
        daily({ TimeAway }).allowances.map(({ lostAt }) => lostAt)
      ).toEqual([null, null, null]);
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

describe("the Shaker uses that wait", () => {
  /** The Sample Save's `Sushi` with numbers of its lists changed. */
  const sushi = (changes: Record<number, Record<number, unknown>>) => ({
    Sushi: JSON.stringify(
      (JSON.parse(sampleSave.data.Sushi) as unknown[][]).map((list, i) =>
        Object.assign([...list], changes[i] ?? {})
      )
    ),
  });

  it("are the Save's own, for every Shaker that is bought", () => {
    expect(daily().shakers).toEqual([
      { kind: "salt", uses: 11 },
      { kind: "pepper", uses: 11 },
      { kind: "saffron", uses: 12 },
    ]);
    expect(daily(sushi({ 4: { 5: 2, 6: 0, 7: 0 } })).shakers).toEqual([
      { kind: "salt", uses: 2 },
      { kind: "pepper", uses: 0 },
      { kind: "saffron", uses: 0 },
    ]);
  });

  it("leave out a Shaker that is not bought", () => {
    expect(daily(sushi({ 2: { 18: 0, 19: 0 } })).shakers).toEqual([
      { kind: "salt", uses: 11 },
    ]);
  });

  it("are none when no use waits or no Shaker is bought", () => {
    expect(daily(sushi({ 4: { 5: 0, 6: 0, 7: 0 } })).shakers).toBeNull();
    expect(daily(sushi({ 2: { 17: 0, 18: 0, 19: 0 } })).shakers).toBeNull();
  });

  it("are none without a Sushi Station, or for a number that cannot be read", () => {
    expect(daily({ Sushi: "" }).shakers).toBeNull();
    expect(daily({ Sushi: undefined }).shakers).toBeNull();
    expect(daily(sushi({ 4: { 6: "x" } })).shakers).toBeNull();
    expect(daily(sushi({ 2: { 17: "x" } })).shakers).toBeNull();
    // A number of a Shaker that is not bought is not asked for.
    expect(daily(sushi({ 2: { 18: 0 }, 4: { 6: "x" } })).shakers).toHaveLength(
      2
    );
  });

  it("change no Daily allowance", () => {
    expect(daily(sushi({ 4: { 5: 0, 6: 0, 7: 0 } })).allowances).toEqual(
      daily().allowances
    );
  });
});
