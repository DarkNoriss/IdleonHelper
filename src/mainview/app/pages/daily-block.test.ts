// The dashboard's daily block, rendered for a Save.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseDaily } from "@/parsers/daily";
import { withJewelCogsSeen, withTriesSeen } from "@/shared/daily-allowance";
import type { RawJson } from "@/types/raw-json";
import sampleSave from "../../../../docs/game-data/sample-save.json";
import { DailyBlock, dailyTiles } from "./daily-block";

/** A Save of `ageSeconds` ago, 5 h 20 min before the reset, with the day's
 *  counters made up: the Sample Save leaves `OptLacc` out. */
const daily = ({
  gemBoss = 600,
  jewelCogs = 0,
  free = 16,
  ulti = 40_000_000,
  tries = 0,
  ageSeconds = 0,
  data = {},
}: {
  gemBoss?: unknown;
  jewelCogs?: unknown;
  free?: number;
  ulti?: number;
  tries?: unknown;
  ageSeconds?: number;
  data?: Record<string, unknown>;
} = {}) => {
  const list = (key: "CogO" | "Tower" | "Research") =>
    JSON.parse(sampleSave.data[key]) as unknown[];
  const OptLacc: unknown[] = Array.from({ length: 701 }, () => 0);
  Object.assign(OptLacc, { 195: gemBoss, 311: "n", 414: jewelCogs });
  const research = list("Research") as unknown[][];
  research[7]![8] = tries;
  return parseDaily({
    data: {
      ...sampleSave.data,
      OptLacc,
      CogO: JSON.stringify(
        list("CogO").map((cog, i) =>
          i < 108 || i > 227 ? cog : i < 108 + free ? "Blank" : "Cog0A00"
        )
      ),
      Tower: JSON.stringify(Object.assign(list("Tower"), { 65: ulti })),
      Research: JSON.stringify(research),
      TimeAway: JSON.stringify({
        // 30 s on, so that the seconds the test takes do not matter.
        GlobalTime: Date.now() / 1000 - ageSeconds - 30,
        ShopRestock: 5 * 3600 + 20 * 60,
      }),
      ...data,
    },
  } as unknown as RawJson);
};

const RESET = "about 5 h 20 min to the reset";

const tiles = (state: ReturnType<typeof daily> | null) =>
  [
    ...renderToStaticMarkup(
      createElement(DailyBlock, { daily: state, open: () => {} })
    ).matchAll(/<button.*?<\/button>/g),
  ].map(([tile]) =>
    tile
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .replace("❯", "")
      .trim()
  );

describe("the Construction tile after the collect mode", () => {
  const BUILT = 1_800_000_000_000;
  const MINUTE = 60_000;
  const after = (left: number, seenAt: number) =>
    tiles(withJewelCogsSeen({ ...daily(), savedAt: BUILT }, { left, seenAt }));

  it("follows it at once: the Save is minutes behind", () => {
    expect(after(2, BUILT + MINUTE)).toEqual([
      `construction 2 Jewel Cogs left today, ${RESET}`,
    ]);
    expect(after(0, BUILT + MINUTE)).toEqual([]);
  });

  it("follows the Save built more than 5 minutes later", () => {
    expect(after(0, BUILT - 4 * MINUTE)).toEqual([]);
    expect(after(0, BUILT - 6 * MINUTE)[0]).toContain("5 Jewel Cogs");
  });

  it("shows the Save's count when the mode does not know", () => {
    expect(tiles(withJewelCogsSeen(daily(), null))[0]).toContain(
      "5 Jewel Cogs"
    );
  });
});

describe("the Construction tile", () => {
  it("shows the Jewel Cogs left today and about the time to the reset", () => {
    expect(tiles(daily())).toEqual([
      `construction 5 Jewel Cogs left today, ${RESET}`,
    ]);
    expect(tiles(daily({ jewelCogs: 4 }))).toEqual([
      `construction 1 Jewel Cog left today, ${RESET}`,
    ]);
  });

  it("says when no Spare place is free for them", () => {
    expect(tiles(daily({ free: 0 }))).toEqual([
      `construction 5 Jewel Cogs left today, no free spare place, ${RESET}`,
    ]);
  });

  it("is gone when they are taken, or while too few Ulti Cogs wait", () => {
    expect(tiles(daily({ jewelCogs: 5 }))).toEqual([]);
    expect(tiles(daily({ ulti: 31_249_999 }))).toEqual([]);
    expect(tiles(daily({ ulti: 31_250_000 }))).toHaveLength(1);
  });

  it("shows when the next Small cogs find no room, with no Jewel Cog left too", () => {
    expect(tiles(daily({ jewelCogs: 5, free: 0 }))).toEqual([
      `construction no room for the next 2 Small cogs, ${RESET}`,
    ]);
    expect(tiles(daily({ jewelCogs: 5, free: 1 }))).toEqual([
      `construction room for only 1 of the next 2 Small cogs, ${RESET}`,
    ]);
    expect(tiles(daily({ ulti: 0, free: 0 }))).toHaveLength(1);
    expect(tiles(daily({ jewelCogs: 5, free: 2 }))).toEqual([]);
  });

  it("is one tile for both", () => {
    expect(tiles(daily({ free: 1 }))).toEqual([
      `construction 5 Jewel Cogs left today, room for only 1 of the next 2 Small cogs, ${RESET}`,
    ]);
  });

  it("keeps an old count after the reset, until a newer Save", () => {
    expect(tiles(daily({ jewelCogs: 2, ageSeconds: 9 * 3600 }))).toEqual([
      "construction 3 Jewel Cogs left today, the daily reset may have passed since this Save",
    ]);
    expect(tiles(daily({ jewelCogs: 5, ageSeconds: 9 * 3600 }))).toEqual([]);
  });

  it("leaves the time out when the Save does not hold it", () => {
    expect(tiles(daily({ data: { TimeAway: "" } }))).toEqual([
      "construction 5 Jewel Cogs left today",
    ]);
  });

  it("does not show for a number that cannot be read", () => {
    expect(tiles(daily({ jewelCogs: "x" }))).toEqual([]);
    expect(tiles(daily({ data: { OptLacc: [] } }))).toEqual([]);
    expect(tiles(daily({ data: { CogO: "" } }))).toEqual([]);
    expect(tiles(daily({ data: { Tower: "" } }))).toEqual([]);
    expect(tiles(null)).toEqual([]);
  });
});

describe("the boss-farmer tile", () => {
  it("keeps its words, beside the Construction tile", () => {
    expect(tiles(daily({ gemBoss: 560, jewelCogs: 5 }))).toEqual([
      "boss-farmer 10 gem-boss kills available today",
    ]);
    expect(tiles(daily({ gemBoss: 560 }))).toHaveLength(2);
    expect(tiles(daily({ gemBoss: 560, data: { CogO: "" } }))).toHaveLength(1);
  });
});

describe("the Minehead tile", () => {
  const only = { jewelCogs: 5 };

  it("shows the daily tries left and about the time to the reset", () => {
    expect(tiles(daily({ ...only, tries: 3 }))).toEqual([
      `minehead 3 daily tries left, ${RESET}`,
    ]);
    expect(tiles(daily({ ...only, tries: 1 }))).toEqual([
      `minehead 1 daily try left, ${RESET}`,
    ]);
  });

  it("is gone with no try left, or when their number cannot be read", () => {
    expect(tiles(daily({ ...only, tries: 0 }))).toEqual([]);
    expect(tiles(daily({ ...only, tries: "x" }))).toEqual([]);
    expect(tiles(daily({ ...only, data: { Research: "" } }))).toEqual([]);
  });

  it("follows the tries seen in the game until a newer Save", () => {
    const seen = (left: number) =>
      tiles(withTriesSeen(daily({ ...only, tries: 3 }), { left }));
    expect(seen(1)).toEqual([`minehead 1 daily try left, ${RESET}`]);
    expect(seen(0)).toEqual([]);
    const state = daily({ tries: 3 });
    expect(withTriesSeen(state, null)).toBe(state);
    expect(withTriesSeen(state, { left: 0 }).allowances.slice(0, 2)).toEqual(
      state.allowances.slice(0, 2)
    );
  });

  it("changes nothing in the other tiles", () => {
    const others = { gemBoss: 560, free: 1 };
    expect(tiles(daily({ ...others, tries: 3 })).slice(0, 2)).toEqual(
      tiles(daily(others))
    );
  });
});

it("each tile opens its page and starts nothing", () => {
  expect(
    dailyTiles(daily({ gemBoss: 560, tries: 3 }), 0).map(({ label, page }) => [
      label,
      page,
    ])
  ).toEqual([
    ["boss-farmer", "general/boss-farmer"],
    ["construction", "world3/construction"],
    ["minehead", "world7/minehead"],
  ]);
});
