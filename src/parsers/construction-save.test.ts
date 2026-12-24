import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ConstructionSave } from "@/types/construction-save";
import { parseConstructionSave } from "./construction-save";

const SAMPLE = readFileSync(
  path.resolve(import.meta.dir, "../../docs/game-data/sample-save.json"),
  "utf8"
);

/** The Sample Save, a fresh copy each time, with keys of `data` replaced. */
const parsed = (data: Record<string, unknown> = {}): ConstructionSave => {
  const sample = JSON.parse(SAMPLE) as { data: Record<string, unknown> };
  Object.assign(sample.data, data);
  const construction = parseConstructionSave(sample);
  if (construction === null) {
    throw new Error("no Construction in the Save");
  }
  return construction;
};

/** A JSON list of the Sample Save with some places changed. */
const changed = (key: string, values: Record<number, unknown>): string => {
  const { data } = JSON.parse(SAMPLE) as { data: Record<string, string> };
  return JSON.stringify(
    Object.assign(JSON.parse(data[key]!) as unknown[], values)
  );
};

/** `length` places, all 0 but the named ones. */
const list = (length: number, values: Record<number, unknown>): unknown[] =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

/** What the Sample Save leaves out: gem shop and other purchases. */
const PURCHASES = {
  GemItemsPurchased: JSON.stringify(list(200, { 117: 4, 118: 6 })),
  OptLacc: list(701, { 311: "n", 414: 2 }),
};

const kinds = (places: { cog: unknown }[]) => {
  const count: Record<string, number> = {};
  for (const { cog } of places) {
    const kind =
      typeof cog === "object" && cog !== null
        ? (cog as { kind: string }).kind
        : String(cog);
    count[kind] = (count[kind] ?? 0) + 1;
  }
  return count;
};

describe("the Cog board", () => {
  it("has 96 places with what lies on each and whether it is open", () => {
    const { board } = parsed();
    expect(board).toHaveLength(96);
    expect(board.every((slot) => slot.open && slot.filled === null)).toBe(true);
    expect(kinds(board).player).toBe(2);
    expect(kinds(board).yin).toBe(8);
    expect(board[57]).toMatchObject({ place: 57, slot: 57 });
  });

  it("marks a Player cog's numbers as already boosted, and only those", () => {
    const { board } = parsed();
    expect(board[57]!.cog).toMatchObject({
      kind: "player",
      character: "Hero1",
      alreadyBoosted: true,
      numbers: { boardExp: 0, shape: "none" },
    });
    const others = board.flatMap(({ cog }) =>
      typeof cog === "object" && cog !== null && cog.kind !== "player"
        ? [cog]
        : []
    );
    expect(others.length).toBeGreaterThan(80);
    expect(others.some((c) => "alreadyBoosted" in c && c.alreadyBoosted)).toBe(
      false
    );
  });

  it("gives each Cog its numbers, boosts and shape", () => {
    const { board } = parsed();
    const yang = board.find(
      ({ cog }) => (cog as { kind: string }).kind === "yang"
    )!;
    expect(yang.cog).toEqual({
      name: "CogY",
      kind: "yang",
      alreadyBoosted: false,
      numbers: {
        buildRate: 0,
        constructionExp: 0,
        flaggyRate: 0,
        boardExp: 0,
        boostBuildRate: 167,
        boostExp: 207,
        boostFlaggyRate: 0,
        boostFlags: 0,
        shape: "around",
      },
    });
    const yin = board.find(
      ({ cog }) => (cog as { kind: string }).kind === "yin"
    )!;
    expect(yin.cog).toMatchObject({
      numbers: {
        buildRate: 156_305,
        flaggyRate: 14_294,
        boardExp: 166,
        shape: "everything",
      },
    });
  });

  it("knows every kind of Cog by its name", () => {
    const { board } = parsed({
      CogO: changed("CogO", {
        0: "Cog0A00",
        1: "Cog1B2up",
        2: "Cog2A1ro",
        3: "Cog3A3cr",
        4: "CogCry5",
        5: "CogZA02",
        6: "CogY",
        7: "Cog9new",
        8: "Blank",
        9: 12,
      }),
    });
    expect(
      board
        .slice(0, 10)
        .map(({ cog }) =>
          typeof cog === "object" && cog !== null ? cog.kind : cog
        )
    ).toEqual([
      "nooby",
      "decent",
      "superb",
      "ulti",
      "jewel",
      "yin",
      "yang",
      "unknown",
      "empty",
      null,
    ]);
  });

  it("does not know the numbers of a Cog the Save has none for", () => {
    const { board } = parsed({ CogM: '{"1":{"a":"x","h":"spiral"}}' });
    expect(board[57]!.cog).toMatchObject({ kind: "player", numbers: null });
    expect(board[1]!.cog).toMatchObject({
      numbers: { buildRate: null, flaggyRate: 0, shape: null },
    });
  });

  it("is null when the Save has no readable board", () => {
    expect(parseConstructionSave({ data: { CogO: "" } })).toBeNull();
    expect(parseConstructionSave({ data: { CogO: '["Blank"' } })).toBeNull();
    expect(parseConstructionSave("no Save")).toBeNull();
  });
});

describe("the Side columns and the Flags", () => {
  it("have the Small cogs of both columns, by rate and level", () => {
    const { sideColumns } = parsed();
    expect(sideColumns).toHaveLength(24);
    expect(kinds(sideColumns)).toEqual({ small: 18, empty: 6 });
    expect(sideColumns[8]).toEqual({
      place: 236,
      slot: 104,
      open: true,
      filled: null,
      cog: { name: "CogSm_9", kind: "small", rate: "flaggyRate", level: 9 },
    });
    expect(sideColumns[9]!.cog).toMatchObject({ rate: "buildRate", level: 6 });
    expect(sideColumns[11]!.cog).toMatchObject({
      rate: "constructionExp",
      level: 3,
    });
  });

  it("say how much of a locked Cog slot is filled", () => {
    const { sideColumns } = parsed();
    expect(sideColumns.map(({ open }) => open).lastIndexOf(true)).toBe(18);
    expect(sideColumns[18]).toMatchObject({ slot: 114, cog: "empty" });
    expect(sideColumns[20]!.open).toBe(false);
    expect(sideColumns[20]!.filled).toBeCloseTo(7.745e19, -17);
    expect(sideColumns[23]).toMatchObject({ slot: 119, filled: 0 });
  });

  it("have the 4 Flags on their Cog slots", () => {
    expect(parsed().flags).toEqual([116, 117, 115, 118]);
    expect(parsed({ FlagP: "[116,-1,115]" }).flags).toEqual([
      116,
      "none",
      115,
      null,
    ]);
  });

  it("are unknown where the Save lacks them", () => {
    const { board, flags, sideColumns } = parsed({ FlagU: "", FlagP: "" });
    expect(board[0]).toMatchObject({ open: null, filled: null });
    expect(sideColumns[23]).toMatchObject({ open: null, filled: null });
    expect(flags).toEqual([null, null, null, null]);
  });

  it("open with a level of Grid square 89", () => {
    const research = (level: unknown) =>
      JSON.stringify([list(240, { 89: level })]);
    expect(parsed().sideColumnsOpen).toBe(true);
    expect(parsed({ Research: research(0) }).sideColumnsOpen).toBe(false);
    expect(parsed({ Research: "" }).sideColumnsOpen).toBeNull();
  });
});

describe("the makers", () => {
  it("have their characters and how many Cogs wait", () => {
    const { makers } = parsed();
    expect(makers.map(({ waiting }) => waiting)).toEqual([55, 34, 26, 18]);
    expect(makers.map(({ places }) => kinds(places).player ?? 0)).toEqual([
      2, 1, 3, 3,
    ]);
    expect(makers[3]!.places.map(({ place }) => place)).toEqual([
      105, 106, 107,
    ]);
  });

  it("have 6 Ulti Cogs waiting from 31,250,000 on, the least a Jewel Cog needs", () => {
    const ulti = (progress: unknown) =>
      parsed({ Tower: changed("Tower", { 65: progress }) }).makers[3]!.waiting;
    expect(ulti(31_250_000)).toBe(6);
    expect(ulti(31_249_999)).toBe(5);
    expect(ulti(0)).toBe(0);
    expect(ulti("oops")).toBeNull();
  });
});

describe("the Spare places", () => {
  it("have the Small cogs too, which have no numbers in the Save", () => {
    const { sparePlaces } = parsed();
    expect(sparePlaces).toHaveLength(120);
    expect(sparePlaces[0]!.place).toBe(108);
    expect(kinds(sparePlaces)).toMatchObject({ small: 31, empty: 16 });
  });

  it("are all usable when the last one is taken", () => {
    expect(parsed().sparePlacesUsable).toEqual({ atLeast: 120, exact: true });
  });

  it("are at least what the known sources give", () => {
    const usable = (data: Record<string, unknown>) =>
      parsed({
        CogO: JSON.stringify(Array.from({ length: 252 }, () => "Blank")),
        ...data,
      }).sparePlacesUsable;
    const none = {
      GemItemsPurchased: JSON.stringify(list(200, { 116: 0 })),
      BribeStatus: list(40, {}),
      CauldronInfo: [[], [], [], [], { "31": 0 }],
    };
    expect(usable(none)).toEqual({ atLeast: 23, exact: true });
    expect(
      usable({
        ...none,
        GemItemsPurchased: JSON.stringify(list(200, { 116: 2 })),
        BribeStatus: list(40, { 16: 1 }),
      })
    ).toEqual({ atLeast: 35, exact: true });
    expect(
      usable({ ...none, CauldronInfo: [[], [], [], [], { "31": 5 }] })
    ).toEqual({ atLeast: 28, exact: false });
    expect(usable({ ...none, GemItemsPurchased: "" })).toEqual({
      atLeast: 23,
      exact: false,
    });
  });
});

describe("the Buildings", () => {
  it("have their level, progress and whether a level waits for its salts", () => {
    const { buildings } = parsed();
    expect(buildings).toHaveLength(27);
    expect(buildings.map(({ level }) => level)).toEqual([
      11, 201, 51, 11, 25, 60, 50, 5, 200, 142, 146, 172, 185, 166, 167, 171,
      185, 104, 310, 304, 310, 310, 210, 210, 210, 210, 210,
    ]);
    expect(
      buildings.filter((b) => b.unpaid).map(({ building }) => building)
    ).toEqual([9, 10, 13, 14, 15, 19]);
    expect(buildings[17]!.progress! / 1e21).toBeCloseTo(3.475, 2);
  });

  it("stand in the Build slots", () => {
    expect(parsed().buildSlots).toEqual([
      11,
      17,
      16,
      12,
      "empty",
      "empty",
      "empty",
      "empty",
    ]);
  });

  it("are unknown, not level 0, when the Save lacks them", () => {
    const { buildings, buildSlots, makers } = parsed({ Tower: "" });
    expect(buildings[0]).toEqual({
      building: 0,
      level: null,
      progress: null,
      unpaid: null,
    });
    expect(buildSlots).toEqual(Array.from({ length: 8 }, () => null));
    expect(makers[0]).toMatchObject({ progress: null, waiting: null });
  });

  it("know how many Build slots there are only with the gem shop", () => {
    expect(parsed(PURCHASES).buildSlotsOwned).toBe(8);
    expect(parsed().buildSlotsOwned).toBeNull();
  });
});

describe("what is daily", () => {
  it("counts the Jewel Cogs taken against 5 a day", () => {
    expect(parsed(PURCHASES).daily).toMatchObject({
      jewelCogsTaken: 2,
      jewelCogsADay: 5,
    });
  });

  it("has no Jewel Cogs without the Super Bit", () => {
    const daily = (letters: unknown) =>
      parsed({ Gaming: list(20, { 12: letters }) }).daily.jewelCogsADay;
    expect(daily("abG")).toBe(5);
    expect(daily("ab")).toBe(0);
    expect(daily(undefined)).toBe(null);
  });

  it("gives Small cogs by square 89, the Sushi Station and the Event Shop", () => {
    const sushi = (found: number) => ({
      Sushi: JSON.stringify([
        ...Array.from({ length: 5 }, () => []),
        Array.from({ length: 64 }, (_, t) => (t < found ? 0 : -1)),
      ]),
    });
    const daily = (data: Record<string, unknown>) =>
      parsed({ ...PURCHASES, ...data }).daily.smallCogsADay;
    expect(daily(sushi(40))).toBe(1);
    expect(daily(sushi(41))).toBe(2);
    expect(daily({ ...sushi(41), OptLacc: list(701, { 311: "nM" }) })).toBe(4);
    expect(daily({ ...sushi(41), OptLacc: [] })).toBeNull();
  });

  it("does not take the counters the Sample Save leaves out for 0", () => {
    expect(parsed().daily).toMatchObject({
      jewelCogsTaken: null,
      jewelCogsADay: 5,
      smallCogsADay: null,
    });
    expect(parsed().daily.secondsToReset).toBeGreaterThan(0);
  });
});

describe("whether Construction is open", () => {
  it("follows portal 0 of map 50 for the character played last", () => {
    const kills = (left: unknown) =>
      JSON.stringify(
        Array.from({ length: 60 }, (_, m) => [m === 50 ? left : 5])
      );
    const played = (left: unknown) =>
      parsed({ PTimeAway_0: 9e9, KLA_0: kills(left) }).open;
    expect(parsed().open).toBe(true);
    expect(played(0)).toBe(true);
    expect(played(-3)).toBe(true);
    expect(played(1)).toBe(false);
    expect(parsed({ PTimeAway_0: 9e9, KLA_0: "" }).open).toBeNull();
  });
});

describe("what the rules need besides", () => {
  it("has every character's Construction level and class", () => {
    const { characters } = parsed();
    expect(characters).toHaveLength(11);
    expect(Math.max(...characters.map(({ level }) => level!))).toBe(4480);
    expect(characters[2]).toEqual({ character: 2, level: 4480, class: 16 });
    expect(characters[8]).toEqual({ character: 8, level: 4263, class: 12 });
    expect(parsed({ Lv0_3: "", CharacterClass_3: "" }).characters[3]).toEqual({
      character: 3,
      level: null,
      class: null,
    });
  });

  it("counts salts in the chest and in the played character's inventory", () => {
    const { salts } = parsed({
      ChestOrder: ["Refinery1", "Copper", "Refinery6", "Refinery1"],
      ChestQuantity: [70, 5, 4, 2],
      PTimeAway_0: 9e9,
      InventoryOrder_0: ["Blank", "Refinery1"],
      ItemQTY_0: [0, 5],
    });
    expect(salts).toEqual([77, 0, 0, 0, 0, 4]);
    expect(parsed().salts).toEqual([null, null, null, null, null, null]);
  });

  it("does not take a salt whose amount cannot be read for 0", () => {
    const { salts } = parsed({
      ChestOrder: ["Refinery1", "Refinery2", "Refinery1"],
      ChestQuantity: [70, 5, "x"],
      PTimeAway_0: 9e9,
      InventoryOrder_0: ["Blank"],
      ItemQTY_0: [0],
    });
    expect(salts).toEqual([null, 5, 0, 0, 0, 0]);
  });

  it("has the levels and bonuses of other features", () => {
    expect(parsed(PURCHASES).bonuses).toEqual({
      gemSparePlaces: 0,
      gemBuildSlots: 4,
      gemFlaggyRate: 6,
      meritBuildSlots: 4,
      bribeSparePlaces: 1,
      vialSparePlaces: 13,
      atomCarbon: 50,
      atomNitrogen: 50,
      legendCogLover: 2,
      legendInevitableBuilder: 2,
      superBitJewelCogs: 1,
      eventTrimmedSlot: 1,
      eventSmallCogs: 0,
      gambitPoints: expect.closeTo(1_902_390, 3),
      mineheadBeaten: 12,
      labSapphireRhinestone: 1,
      sushiSmallCogs: 1,
      sushiShrineCap: 10,
      riftProgress: 59,
      dancingCoral: 4,
      menagerieShrineCap: 0,
      yellowJellyfish: 0,
      menagerieSmallCogTier: 0,
      jellyfishProgress: 0,
      jellyfishBuildRate: 0,
      jellyfishExp: 0,
      jellyfishFlaggyRate: 0,
      jellyfishLumi: 0,
    });
  });

  it("does not know a bonus whose key the Save lacks", () => {
    const { bonuses } = parsed({
      Atoms: [],
      BribeStatus: [],
      CauldronInfo: [],
      Gaming: [],
      Holes: "",
      Lab: "",
      Menagerie: "",
      Research: "",
      Rift: [],
      Spelunk: "",
      Sushi: "",
      TaskZZ2: "",
    });
    expect(Object.values(bonuses).every((bonus) => bonus === null)).toBe(true);
  });
});
