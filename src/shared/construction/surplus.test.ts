import { describe, expect, it } from "bun:test";
import type { ConstructionSave } from "@/types/construction-save";
import { constructionCogs } from "./rules";
import { surplusCogs } from "./surplus";
import { sampleConstruction, type SavedCog, withCogs } from "./testing/sample";

const surplus = (save: ConstructionSave) =>
  surplusCogs(save, constructionCogs(save));

/** The same Cog on every place of the Cog board, and these on Spare places. */
const onBoard = (
  cog: SavedCog,
  spare: SavedCog[],
  data: Record<string, unknown> = {},
  boards = 96
) =>
  withCogs(
    Object.fromEntries([
      ...Array.from({ length: boards }, (_, place) => [place, cog]),
      ...spare.map((other, i) => [108 + i, other]),
    ]),
    data
  );

const repeat = <T>(times: number, value: T): T[] =>
  Array.from({ length: times }, () => value);

const plain = (d: number, more = {}): SavedCog => ({
  name: "Cog3A00",
  d,
  ...more,
});

describe("a spare Cog without a boost", () => {
  it("is Surplus when 96 others that stay are at least as good", () => {
    expect(surplus(onBoard(plain(100), [plain(100), plain(101)]))).toEqual([
      108,
    ]);
    expect(surplus(onBoard(plain(100), [plain(100)], {}, 95))).toEqual([]);
  });

  it("does not go with its equal when one of the two must stay", () => {
    const save = onBoard(plain(100), [plain(100), plain(100)], {}, 95);
    expect(surplus(save)).toHaveLength(1);
  });

  it("leaves 96 that are at least as good as each that goes", () => {
    const spare = Array.from({ length: 100 }, (_, i) => plain((i * 37) % 50));
    const save = onBoard(plain(20), spare, {}, 60);
    const gone = surplus(save);
    const values = new Map(
      [...repeat(60, 20), ...repeat(48, null), ...spare.map(({ d }) => d)].map(
        (d, place) => [place, d as number | null]
      )
    );
    const staying = [...values].filter(
      ([place, d]) => d !== null && !gone.includes(place)
    );
    expect(gone.length).toBeGreaterThan(20);
    for (const place of gone) {
      const better = staying.filter(([, d]) => d! >= values.get(place)!);
      expect(better.length).toBeGreaterThanOrEqual(96);
    }
  });

  it("stays for its own build rate where that matters, as on a young account", () => {
    const better = plain(1, { a: 10 });
    const spare = [plain(1, { a: 12 })];
    expect(surplus(onBoard(better, spare))).toEqual([]);
    // Beside a strong character 2 more build rate are nothing.
    const old = withCogs({
      ...Object.fromEntries(
        Array.from({ length: 97 }, (_, i) => [i < 95 ? i : i + 13, better])
      ),
      95: { name: "Player_Hero1", a: 1e18, b: 1, c: 1e16 },
      120: spare[0]!,
    });
    expect(surplus(old)).toContain(120);
  });

  it("is not cleared out by a character or a Yin Cog", () => {
    const save = withCogs({
      ...Object.fromEntries(
        Array.from({ length: 95 }, (_, place) => [place, plain(0, { a: 5 })])
      ),
      95: { name: "Player_Hero1", a: 100, b: 1, c: 1 },
      105: { name: "Player_Hero2", a: 100, b: 1, c: 1 },
      108: plain(0, { a: 5 }),
      109: { name: "CogZA00", a: 100, c: 1, d: 5 },
    });
    expect(surplus(save)).toEqual([]);
  });
});

const boost = (h: string, e: number, more = {}): SavedCog => ({
  name: "Cog3A00",
  h,
  e,
  ...more,
});

const lock = (slot: number) => ({
  FlagU: JSON.stringify(
    Array.from({ length: 252 }, (_, i) => (i === slot ? 0 : -11))
  ),
});

const gone = (h: string, better: number, spare = boost(h, 40)) =>
  surplus(
    onBoard(plain(50), [spare, ...repeat(better, boost(h, 50))])
  ).includes(108);

describe("a spare Cog with a boost", () => {
  it("goes when 8 better ones of its row or column stay, 4 of another shape", () => {
    expect(gone("row", 8)).toBe(true);
    expect(gone("row", 7)).toBe(false);
    expect(gone("column", 8)).toBe(true);
    expect(gone("column", 7)).toBe(false);
    expect(gone("left", 4)).toBe(true);
    expect(gone("left", 3)).toBe(false);
  });

  it("is compared only with its own shape, in each boost", () => {
    const others = (other: SavedCog) =>
      surplus(
        onBoard(plain(50), [boost("up", 40), ...repeat(8, other)])
      ).includes(108);
    expect(others(boost("down", 60))).toBe(false);
    expect(others({ name: "Cog3A00", h: "up", f: 60 })).toBe(false);
    expect(others(boost("up", 60, { f: 60 }))).toBe(true);
  });

  it("stays for a high EXP percent of its own", () => {
    expect(gone("row", 8, boost("row", 40, { d: 51 }))).toBe(false);
    expect(gone("row", 8, boost("row", 40, { d: 50 }))).toBe(true);
  });

  it("goes only as far as enough equal ones stay", () => {
    const save = onBoard(plain(50), repeat(10, boost("row", 40)));
    expect(surplus(save)).toHaveLength(2);
  });

  it("stays for its boost on Flags only while the Cog board has a locked place", () => {
    const flags = repeat(5, { name: "Cog3A00", h: "up", j: 60 });
    const best = { name: "Cog3A00", h: "up", j: 65 };
    expect(surplus(onBoard(plain(50), [...flags, best], lock(119)))).toEqual(
      expect.arrayContaining([108, 109, 110, 111, 112, 113])
    );
    const open = surplus(onBoard(plain(50), [...flags, best], lock(0)));
    expect(open).toHaveLength(2);
    expect(open).not.toContain(113);
  });
});

const small = (name: string) => ({ name });

describe("spare Small cogs", () => {
  it("go when the best 24 of their kind stay, those in the columns counted", () => {
    const save = withCogs({
      ...Object.fromEntries(
        Array.from({ length: 20 }, (_, i) => [228 + i, small("CogSma3")])
      ),
      108: small("CogSma1"),
      109: small("CogSma5"),
      110: small("CogSma5"),
      111: small("CogSma5"),
      112: small("CogSma1"),
      113: small("CogSmb0"),
      114: small("CogSma0"),
    });
    const gone = surplus(save);
    expect(gone).toHaveLength(2);
    expect(gone).toContain(114);
    expect(gone).not.toContain(113);
  });
});

describe("what never goes", () => {
  it("is a Player, Yin or Yang Cog, or one that cannot be read", () => {
    const save = onBoard(plain(500, { a: 1e9, c: 1e9 }), [
      { name: "Player_Hero1", a: 1, b: 1, c: 1 },
      { name: "CogY", e: 1, f: 1, h: "around" },
      ...repeat(9, { name: "CogY", e: 167, f: 207, h: "around" }),
      { name: "CogZA00", a: 1, c: 1, d: 1 },
      plain(1, { a: "x" }),
      { name: "Cog9new", d: 1 },
    ]);
    expect(surplus(save)).toEqual([]);
  });

  it("is anything that is not on a Spare place", () => {
    const save = withCogs(
      Object.fromEntries(
        Array.from({ length: 200 }, (_, place) => [place, plain(1)])
      )
    );
    expect(surplus(save).every((place) => place >= 108)).toBe(true);
  });
});

describe("the Sample Save", () => {
  it("has 42 Surplus Cogs, and keeps every spare Small cog", () => {
    const save = sampleConstruction();
    const { cogs } = constructionCogs(save);
    const gone = surplus(save).map((place) => cogs[place]!);
    expect(gone.filter(({ small }) => small)).toEqual([]);
    // Counted for #472 by a tool of its own: 41 of 73, none boosted.
    expect(gone.filter(({ shape }) => shape === "none")).toHaveLength(41);
    // One more since ADR 0063: +61% EXP on a column, d 0, with 8 better.
    expect(
      gone.filter(({ shape }) => shape !== "none").map(({ id }) => id)
    ).toEqual([144]);
  });
});
