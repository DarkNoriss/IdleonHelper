import { describe, expect, it } from "bun:test";
import type { CogShape } from "@/types/construction-save";
import {
  boostedPlaces,
  constructionCogs,
  layCogs,
  yangBoosts,
  yinNumbers,
} from "./rules";
import { GEM_SHOP, sampleConstruction, withCogs } from "./testing/sample";

const sample = () => constructionCogs(sampleConstruction(GEM_SHOP));

describe("the Sample Save's board as it lies", () => {
  it("has the build and Flaggy rate at which the game filled Buildings and Flags", () => {
    const rates = layCogs(sample()).rates();
    expect(rates.buildRate / 1.03775e18).toBeCloseTo(1, 5);
    expect(rates.flaggyRate / 1.585659e16).toBeCloseTo(1, 6);
  });

  it("has the Construction EXP the game wrote for its characters", () => {
    const { board, makers } = sampleConstruction();
    const written = [...board, ...makers.flatMap(({ places }) => places)]
      .map(({ cog }) =>
        typeof cog === "object" && cog?.kind === "player"
          ? cog.numbers!.constructionExp!
          : 0
      )
      .reduce((sum, exp) => sum + exp, 0);
    expect(layCogs(sample()).rates().constructionExp / written).toBeCloseTo(
      1,
      12
    );
  });

  it("leaves a character's EXP without the boosts of its place", () => {
    // The game's EXP goes with the speed to the power 0.7, for one class
    // group by one constant, on the board as at a maker (research, #463).
    const { cogs } = sample();
    const constant = (id: number) => {
      const { buildRate, constructionExp } = cogs[id]!.own;
      return constructionExp / buildRate ** 0.7;
    };
    expect(constant(57) / constant(99)).toBeCloseTo(1, 3);
  });

  it("says that the gem shop is unknown and does not call it 0", () => {
    const cogs = constructionCogs(sampleConstruction());
    expect(cogs.unknown).toEqual({ cogs: [], gemFlaggyRate: true });
    expect(sample().unknown.gemFlaggyRate).toBe(false);
  });
});

describe("Yin and Yang", () => {
  // The game set them at best level 4481; the Sample Save's best is 4480, as
  // its parts are of different days.
  it("have the numbers the game wrote at best level 4481", () => {
    const { cogs } = sample();
    expect(yangBoosts(4481)).toEqual({ buildRate: 167, constructionExp: 207 });
    expect(cogs[44]!.boosts).toMatchObject(yangBoosts(4481));
    expect(yinNumbers(4481)).toEqual({
      buildRate: 156_305,
      flaggyRate: 14_294,
      boardExp: 166,
    });
    expect(cogs[60]!.own).toMatchObject(yinNumbers(4481));
  });
});

const from57 = (shape: CogShape | "none") =>
  [...boostedPlaces(shape, 57)].sort((a, b) => a - b);

describe("shapes", () => {
  it("reach the places of the doc, seen from place 57", () => {
    expect(from57("adjacent")).toEqual([45, 56, 58, 69]);
    expect(from57("diagonal")).toEqual([44, 46, 68, 70]);
    expect(from57("left")).toEqual([43, 44, 55, 56, 67, 68]);
    expect(from57("right")).toEqual([46, 47, 58, 59, 70, 71]);
    expect(from57("up")).toEqual([32, 33, 34, 44, 45, 46]);
    expect(from57("down")).toEqual([68, 69, 70, 80, 81, 82]);
    expect(from57("row")).toEqual([48, 49, 50, 51, 52, 53, 54, 55, 56, 58, 59]);
    expect(from57("column")).toEqual([9, 21, 33, 45, 69, 81, 93]);
    expect(from57("corners")).toEqual([31, 35, 79, 83]);
    expect(from57("around")).toEqual([
      33, 44, 45, 46, 55, 56, 58, 59, 68, 69, 70, 81,
    ]);
    expect(from57("everything")).toHaveLength(95);
    expect(from57("none")).toEqual([]);
  });

  it("do not wrap at an edge, and reach nothing from outside the board", () => {
    expect([...boostedPlaces("right", 11)]).toEqual([]);
    expect([...boostedPlaces("adjacent", 0)].sort((a, b) => a - b)).toEqual([
      1, 12,
    ]);
    expect([...boostedPlaces("row", 108)]).toEqual([]);
  });
});

const player = (numbers = {}) => ({
  name: "Player_Hero1",
  a: 1000,
  b: 100,
  c: 10,
  ...numbers,
});

describe("another board than the Save's", () => {
  it("takes the stored boosts off a Player cog before it adds new ones", () => {
    // b was written with +100% EXP from a neighbour and +150% from the board,
    // so 60 of it is the character's own
    const cogs = constructionCogs(
      withCogs({
        0: player({ b: 300 }),
        1: { name: "Cog3A00le", f: 100, h: "left" },
        20: { name: "Cog3A00", d: 50 },
        30: { name: "Cog3A00", d: 100, a: 5 },
      })
    );
    const board = layCogs(cogs);
    expect(board.rates().constructionExp).toBeCloseTo(300, 9);
    board.swap(0, 95);
    expect(board.rates().constructionExp).toBeCloseTo(150, 9);
    board.swap(30, 108);
    expect(board.rates().constructionExp).toBeCloseTo(90, 9);
  });

  it("counts a character at a maker for EXP only, without its place's boosts", () => {
    const board = layCogs(
      constructionCogs(
        withCogs({
          0: player({ b: 300 }),
          1: { name: "Cog3A00le", f: 100, h: "left" },
          20: { name: "Cog3A00", d: 50 },
        })
      )
    );
    board.swap(0, 105);
    expect(board.rates()).toEqual({
      buildRate: 0,
      flaggyRate: 0,
      constructionExp: expect.closeTo(150, 9),
    });
    board.swap(105, 110);
    expect(board.rates().constructionExp).toBe(0);
  });

  it("counts a Small cog only in a Side column, whichever place", () => {
    // Percent of the doc's table: CogSma0 100, CogSm_0 50, CogSmb1 60
    const cogs = constructionCogs(
      withCogs({
        0: player({ a: 2000, b: 100, c: 10 }),
        1: { name: "Cog0A00", a: 7 },
        108: { name: "CogSm_0" },
        109: { name: "CogSmb1" },
        228: { name: "CogSma0" },
      })
    );
    const board = layCogs(cogs);
    expect(board.rates().buildRate).toBeCloseTo(2007, 9);
    board.swap(228, 251);
    expect(board.rates().buildRate).toBeCloseTo(2007, 9);
    board.swap(228, 108);
    board.swap(240, 109);
    expect(board.rates()).toEqual({
      buildRate: expect.closeTo(2007, 9),
      flaggyRate: expect.closeTo(15, 9),
      constructionExp: expect.closeTo(160, 9),
    });
    board.swap(251, 120);
    expect(board.rates().buildRate).toBeCloseTo(1007, 9);
  });

  it("counts what a plain Cog adds and boosts by itself, as on a young account", () => {
    const board = layCogs(
      constructionCogs(
        withCogs({
          0: { name: "Cog0A00", a: 40, c: 6 },
          1: { name: "Cog1A00le", a: 10, e: 50, g: 20, h: "left" },
        })
      )
    );
    expect(board.rates()).toEqual({
      buildRate: 70,
      flaggyRate: expect.closeTo(7.2, 12),
      constructionExp: 0,
    });
  });

  it("gives after any swaps what the same board gives when laid at once", () => {
    const cogs = sample();
    const board = layCogs(cogs);
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % n;
    };
    for (let i = 0; i < 5000; i++) {
      board.swap(next(252), next(252));
    }
    const fresh = layCogs(cogs, board.layout);
    expect(board.rates()).toEqual(fresh.rates());
    expect(board.boostsAt(40)).toEqual(fresh.boostsAt(40));
  });

  it("refuses a layout with one Cog in two places", () => {
    const cogs = sample();
    const twice = [...cogs.layout];
    twice[3] = 4;
    expect(() => layCogs(cogs, twice)).toThrow("two places");
  });
});

describe("Excogia", () => {
  const square = {
    40: { name: "CogZA00" },
    41: { name: "CogZA01" },
    52: { name: "CogZA02" },
    53: { name: "CogZA03" },
  };
  const board = () =>
    layCogs(
      constructionCogs(
        withCogs({ ...square, 0: player({ b: 180 }), 1: { name: "Cog0A00" } })
      )
    );

  it("boosts from every piece while it is joined", () => {
    expect(board().boostsAt(0)).toMatchObject({
      buildRate: 5,
      constructionExp: 80,
    });
    expect(board().boostsAt(40)).toMatchObject({
      buildRate: 3.75,
      constructionExp: 60,
    });
    expect(board().rates().buildRate).toBeCloseTo(1050, 9);
  });

  it("boosts nothing with a piece out of its place, and again when it is back", () => {
    const loose = board();
    loose.swap(41, 52);
    expect(loose.boostsAt(0)).toMatchObject({
      buildRate: 0,
      constructionExp: 0,
    });
    expect(loose.rates().constructionExp).toBeCloseTo(100, 9);
    loose.swap(41, 52);
    expect(loose.boostsAt(0).constructionExp).toBe(80);
  });

  it("boosts from any place when all four move, but not over the edge", () => {
    const moved = board();
    for (const [from, to] of [
      [40, 60],
      [41, 61],
      [52, 72],
      [53, 73],
    ] as const) {
      moved.swap(from, to);
    }
    expect(moved.boostsAt(0).buildRate).toBe(5);
    const split = board();
    for (const [from, to] of [
      [40, 11],
      [41, 12],
      [52, 23],
      [53, 24],
    ] as const) {
      split.swap(from, to);
    }
    expect(split.boostsAt(0).buildRate).toBe(0);
  });

  it("believes the layout, not the boost the Save has for the old one", () => {
    const stored = { e: 1.25, f: 20, h: "everything" };
    const loose = layCogs(
      constructionCogs(
        withCogs({ 0: player(), 40: { name: "CogZA00", ...stored } })
      )
    );
    expect(loose.boostsAt(0).buildRate).toBe(0);
  });
});

// No Cog of the known account has `j` or `g`: these follow the game's code.
const flagBoard = () =>
  layCogs(
    constructionCogs(
      withCogs({
        40: player({ c: 200 }),
        1: { name: "Cog3A00le", j: 30, h: "left" },
        95: { name: "Cog3A00ri", j: 30, h: "row" },
      })
    )
  );

describe("a Flag", () => {
  it("gets the whole Flaggy rate, and the boost on Flags on the Cog board", () => {
    expect(flagBoard().flagRate(5)).toBeCloseTo(200, 9);
    expect(flagBoard().flagRate(0)).toBeCloseTo(260, 9);
    expect(flagBoard().rates().flaggyRate).toBeCloseTo(200, 9);
  });

  it("never gets that boost in a Side column", () => {
    for (let slot = 96; slot < 120; slot++) {
      expect(flagBoard().flagRate(slot)).toBeCloseTo(200, 9);
    }
  });
});

describe("a Cog that cannot be read", () => {
  it("is named, and counts nothing", () => {
    const cogs = constructionCogs(
      withCogs({
        0: player({ a: "x" }),
        1: { name: "Cog3A00", h: "spiral", e: 50 },
        2: { name: "Cog9new", a: 4 },
      })
    );
    expect(cogs.unknown.cogs).toEqual([0, 1]);
    expect(layCogs(cogs).rates().buildRate).toBe(4);
  });
});
