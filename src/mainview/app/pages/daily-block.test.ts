// The dashboard's daily block, rendered for a Save.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseDaily } from "@/parsers/daily";
import { withJewelCogsSeen } from "@/shared/daily-allowance";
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

/** The mark of each tile that has one: whether its icon is drawn, and what its
 *  hover says. */
const marks = (state: ReturnType<typeof daily> | null) =>
  [
    ...renderToStaticMarkup(
      createElement(DailyBlock, { daily: state, open: () => {} })
    ).matchAll(/<button.*?<\/button>/g),
  ].flatMap(([tile]) => {
    const icon = tile.includes("<svg");
    const hint = /aria-description="([^"]*)"/.exec(tile)?.[1] ?? null;
    return icon || hint !== null ? [{ icon, hint }] : [];
  });

/** The Sample Save with the legend talent Cog Lover at a level. */
const cogLover = (level: unknown) => {
  const spelunk = JSON.parse(sampleSave.data.Spelunk) as unknown[][];
  spelunk[18]![18] = level;
  return { Spelunk: JSON.stringify(spelunk) };
};

describe("the mark for the Jewel Cogs", () => {
  it("is an icon with the number collected of the day's on hover", () => {
    expect(marks(daily())).toEqual([{ icon: true, hint: "0/5 collected" }]);
    expect(marks(daily({ jewelCogs: 2 }))).toEqual([
      { icon: true, hint: "2/5 collected" },
    ]);
  });

  it("goes by the account's own number a day", () => {
    expect(marks(daily({ data: cogLover(0) }))).toEqual([
      { icon: true, hint: "0/1 collected" },
    ]);
  });

  it("agrees with the tile right after the collect mode", () => {
    const state = withJewelCogsSeen(
      { ...daily(), savedAt: 1_800_000_000_000 },
      { left: 2, seenAt: 1_800_000_060_000 }
    );
    expect(tiles(state)[0]).toContain("2 Jewel Cogs left today");
    expect(marks(state)).toEqual([{ icon: true, hint: "3/5 collected" }]);
  });

  it("gives no count when more are left than the Save's number a day", () => {
    const state = withJewelCogsSeen(
      { ...daily(), savedAt: 1_800_000_000_000 },
      { left: 7, seenAt: 1_800_000_060_000 }
    );
    expect(marks(state)).toEqual([]);
  });

  it("stays when no Spare place is free, or the Small cogs find no room", () => {
    expect(marks(daily({ free: 0 }))).toHaveLength(1);
    expect(marks(daily({ free: 1 }))).toHaveLength(1);
  });

  it("is not on a tile that only warns about Small cogs", () => {
    for (const state of [
      daily({ jewelCogs: 5, free: 0 }),
      daily({ ulti: 0, free: 0 }),
    ]) {
      expect(tiles(state)).toHaveLength(1);
      expect(marks(state)).toEqual([]);
    }
  });

  it("does not show without Jewel Cogs, or for a number that cannot be read", () => {
    const Gaming = Object.assign([...sampleSave.data.Gaming], { 12: "ab" });
    expect(marks(daily({ data: { Gaming } }))).toEqual([]);
    expect(marks(daily({ jewelCogs: "x" }))).toEqual([]);
    expect(marks(daily({ data: cogLover("x") }))).toEqual([]);
    expect(marks(null)).toEqual([]);
  });

  it("is on no other tile", () => {
    expect(marks(daily({ gemBoss: 560, jewelCogs: 5, tries: 3 }))).toEqual([]);
  });
});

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
