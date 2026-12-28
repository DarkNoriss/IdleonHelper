import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ResearchData } from "@/types/research";
import { parseResearch } from "./research";

const SAMPLE = readFileSync(
  path.resolve(import.meta.dir, "../../docs/game-data/sample-save.json"),
  "utf8"
);

type Envelope = {
  data: Record<string, unknown>;
  companion: Record<string, unknown> | null;
};

/** The Sample Save, a fresh copy each time, with keys of `data` replaced. */
const save = (
  data: Record<string, unknown> = {},
  companions?: string[] | null
): Envelope => {
  const sample = JSON.parse(SAMPLE) as Envelope;
  Object.assign(sample.data, data);
  if (companions !== undefined) {
    sample.companion = companions === null ? null : { l: companions };
  }
  return sample;
};

const parsed = (...args: Parameters<typeof save>): ResearchData => {
  const research = parseResearch(save(...args));
  if (research === null) {
    throw new Error("no Research in the Save");
  }
  return research;
};

/** `OptLacc` with a value at each named index. */
const options = (values: Record<number, unknown>): unknown[] =>
  Array.from({ length: 701 }, (_, i) => values[i] ?? 0);

describe("the Research grid", () => {
  it("has each square's level, 20 squares a row from the top left", () => {
    const { squares } = parsed();
    expect(squares).toHaveLength(240);
    expect(squares[110]!.level).toBe(2);
    expect(squares[90]!.level).toBe(4);
    expect(squares[0]!.level).toBe(0);
  });

  it("names the Grid shape that owns a square, and null for none", () => {
    const { squares } = parsed();
    expect(squares[31]!.shape).toBe(0);
    expect(squares[70]!.shape).toBe(3);
    expect(squares[0]!.shape).toBeNull();
  });
});

describe("Observations and their Lenses", () => {
  it("says which are found and gives each its Insight level and EXP", () => {
    const { observations } = parsed();
    expect(observations.filter((o) => o.found)).toHaveLength(26);
    expect(observations[25]!.found).toBe(true);
    expect(observations[26]!.found).toBe(false);
    expect(observations[6]!.insightLevel).toBe(16);
    expect(observations[6]!.insightExp).toBeCloseTo(57_285.087, 3);
  });

  it("lists the Lenses the account has, with their kind and Observation", () => {
    const { lenses } = parsed();
    expect(lenses).toHaveLength(14);
    expect(lenses[0]).toEqual({
      kind: "magnifyingGlass",
      observation: 22,
      x: 862,
      y: 111,
    });
    expect(lenses[5]!.kind).toBe("opticalMonocle");
    expect(lenses[3]!.kind).toBe("kaleidoscope");
  });

  it("gives a Lens beside every Observation none", () => {
    const research = JSON.parse(save().data.Research as string) as number[][];
    research[5]![2] = -1;
    const { lenses } = parsed({ Research: JSON.stringify(research) });
    expect(lenses[0]!.observation).toBeNull();
  });
});

describe("Grid shapes", () => {
  it("have a place and an angle, four numbers a shape", () => {
    const { shapes } = parsed();
    expect(shapes).toHaveLength(20);
    expect(shapes[1]).toEqual({ x: 268, y: 97, angle: 0 });
    expect(shapes[2]).toEqual({ x: 416, y: 145, angle: 0 });
  });
});

describe("Observation rolls", () => {
  it("left today, misses in a row and the seconds to the reset", () => {
    const research = parsed({ OptLacc: options({ 514: 4 }) });
    expect(research.rollsLeft).toBe(8);
    expect(research.missesInARow).toBe(4);
    expect(research.secondsToReset).toBeCloseTo(8886.15, 2);
    expect(research.gameClock).toBeCloseTo(1_797_982_642.08, 2);
  });

  it("are absent, not 0, when the Save lacks the key", () => {
    // The Sample Save's OptLacc is emptied.
    const research = parsed({ TimeAway: undefined });
    expect(research.missesInARow).toBeNull();
    expect(research.secondsToReset).toBeNull();
    expect(research.gameClock).toBeNull();
  });
});

describe("items with hours of Research in the chest", () => {
  it("are counted over every chest slot that holds them", () => {
    const { hourItemsInChest } = parsed({
      ChestOrder: ["Quest115", "Blank", "Quest114", "Quest115"],
      ChestQuantity: [3, 0, 9, 1],
    });
    expect(hourItemsInChest).toBe(4);
  });

  it("are none in a chest without them, unknown in a Save without a chest", () => {
    // The Sample Save's chest is emptied.
    expect(parsed().hourItemsInChest).toBe(0);
    expect(parsed({ ChestOrder: undefined }).hourItemsInChest).toBeNull();
    expect(parsed({ ChestQuantity: undefined }).hourItemsInChest).toBeNull();
  });
});

describe("the account's Research level", () => {
  /** `Lv0_<c>` and `Exp0_<c>` with another Research level and EXP. */
  const at = (character: number, level: number, exp: number) => {
    const levels: number[] = Array(25).fill(0);
    const exps: number[] = Array(25).fill(0);
    levels[20] = level;
    exps[20] = exp;
    return { [`Lv0_${character}`]: levels, [`Exp0_${character}`]: exps };
  };

  it("is the highest of any character, whoever is active", () => {
    expect(parsed().accountLevel).toMatchObject({ level: 68 });
    // Character 10 is at level 0 until it is played.
    const { accountLevel } = parsed({ PTimeAway_10: 1_797_999 });
    expect(accountLevel!.level).toBe(68);
    expect(accountLevel!.exp).toBeCloseTo(651_920_652.99, 1);
    expect(parsed(at(5, 70, 1234)).accountLevel).toEqual({
      level: 70,
      exp: 1234,
    });
  });

  it("comes with the most EXP of those at that level", () => {
    const { accountLevel } = parsed({ ...at(4, 70, 5), ...at(5, 70, 9) });
    expect(accountLevel).toEqual({ level: 70, exp: 9 });
  });

  it("is not known when no character has one", () => {
    const none = Object.fromEntries(
      Array.from({ length: 11 }, (_, c) => [`Lv0_${c}`, []])
    );
    expect(parsed(none).accountLevel).toBeNull();
  });
});

describe("the active character", () => {
  it("is the one with the largest PTimeAway, with its level and EXP", () => {
    const { activeCharacter } = parsed();
    expect(activeCharacter).toMatchObject({ character: 2, level: 68 });
    expect(activeCharacter!.exp).toBeCloseTo(651_920_652.99, 1);
    expect(activeCharacter!.expNeeded).toBeCloseTo(6_903_389_723.82, 1);
  });

  it("is that one also when another has a higher level", () => {
    const { activeCharacter } = parsed({ PTimeAway_10: 1_797_999 });
    expect(activeCharacter).toMatchObject({ character: 10, level: 0 });
  });

  it("has no level or EXP, rather than 0, when the Save lacks the keys", () => {
    const { activeCharacter } = parsed({
      Lv0_2: [],
      Exp0_2: undefined,
      ExpReq0_2: undefined,
    });
    expect(activeCharacter).toEqual({
      character: 2,
      level: null,
      exp: null,
      expNeeded: null,
    });
  });

  it("is absent when no character has a PTimeAway", () => {
    const none = Object.fromEntries(
      Array.from({ length: 11 }, (_, c) => [`PTimeAway_${c}`, undefined])
    );
    const research = parsed(none);
    expect(research.activeCharacter).toBeNull();
    expect(research.characters).toHaveLength(11);
  });
});

describe("companions", () => {
  const divinity = (level: number) => {
    const levels = [...(save().data.Lv0_2 as number[])];
    levels[14] = level;
    return { Lv0_2: levels };
  };

  it("give their bonus, and the upgraded one at field 4 of the entry", () => {
    const { companions } = parsed({}, ["55,0,0,387,0", "52,0,0,12,1"]);
    expect(companions![55]).toEqual({ bonus: 15, upgraded: false });
    expect(companions![52]).toEqual({ bonus: 0.8, upgraded: true });
    expect(companions![153]).toEqual({ bonus: 0, upgraded: false });
  });

  it("are upgraded when any copy is", () => {
    const { companions } = parsed({}, ["55,0,0,1,1", "55,0,0,2,0"]);
    expect(companions![55]).toEqual({ bonus: 25, upgraded: true });
  });

  it("count when only a pet bonus token turns them on, never upgraded", () => {
    const { companions } = parsed({ OptLacc: options({ 606: "28,55" }) }, []);
    expect(companions![55]).toEqual({ bonus: 15, upgraded: false });
    expect(companions![28]!.bonus).toBe(30);
  });

  it("an unset token list (0) turns nothing on, King Doot (id 0) neither", () => {
    const { companions } = parsed({ OptLacc: options({ 606: 0 }) }, []);
    expect(companions![0]!.bonus).toBe(0);
  });

  it("King Doot counts only at Divinity 2 or more on the active character", () => {
    const doot = ["0,0,0,269,0"];
    expect(parsed(divinity(2), doot).companions![0]!.bonus).toBe(1);
    expect(parsed(divinity(1), doot).companions![0]!.bonus).toBe(0);
  });

  it("are absent without a companion document", () => {
    expect(parsed({}, null).companions).toBeNull();
    const unlisted = { ...save(), companion: { s: 1 } };
    expect(parseResearch(unlisted)!.companions).toBeNull();
  });
});

describe("what some Grid squares wait for", () => {
  const conditions = (...args: Parameters<typeof save>) =>
    parsed(...args).conditions;
  /** The Sample Save's `Research` with this list of crowns. */
  const crowns = (list: unknown) => {
    const key = JSON.parse(save().data.Research as string) as unknown[];
    key[11] = list;
    return { Research: JSON.stringify(key) };
  };

  it("is met as the game's code tests it", () => {
    expect(conditions(crowns(["0c"])).firstCrown).toBe(true);
    expect(conditions(crowns([])).firstCrown).toBe(false);
    const lore = (beaten: number) => ({
      Spelunk: JSON.stringify([[1, 1, 1, 1, 1, 1, beaten]]),
    });
    expect(conditions(lore(1)).loreBoss7).toBe(true);
    expect(conditions(lore(0)).loreBoss7).toBe(false);
    // A boat's level is its two levels together.
    const boats = (level: number) => ({
      Boats: JSON.stringify([
        [-1, 0, 0, 90, 0, 80],
        [2, 5, 0, level, 0, 150],
      ]),
    });
    expect(conditions(boats(250)).boat400).toBe(true);
    expect(conditions(boats(249)).boat400).toBe(false);
    expect(conditions({ OptLacc: options({ 594: 1 }) }).button).toBe(true);
    expect(conditions({ OptLacc: options({}) }).button).toBe(false);
  });

  it("opens Cooking Mastery by the Rift or by companion 87", () => {
    const mastery = (...args: Parameters<typeof save>) =>
      conditions(...args).cookingMastery;
    expect(mastery({ Rift: [59, 0] }, [])).toBe(true);
    expect(mastery({ Rift: [58, 0] }, [])).toBe(false);
    expect(mastery({ Rift: [58, 0] }, ["87,0,0,0,0"])).toBe(true);
    expect(mastery({ Rift: [58, 0] }, null)).toBeNull();
    expect(mastery({ Rift: [59, 0] }, null)).toBe(true);
  });

  it("is not known, rather than not met, when the Save lacks the key", () => {
    const lacking = {
      ...crowns(null),
      Spelunk: undefined,
      Boats: undefined,
      OptLacc: undefined,
      Rift: undefined,
    };
    expect(conditions(lacking, [])).toEqual({
      firstCrown: null,
      loreBoss7: null,
      boat400: null,
      button: null,
      cookingMastery: null,
    });
  });
});

describe("a Save without Research", () => {
  it("gives null", () => {
    expect(parseResearch(save({ Research: undefined }))).toBeNull();
    expect(parseResearch(save({ Research: "" }))).toBeNull();
    expect(parseResearch(save({ Research: "not json" }))).toBeNull();
    expect(parseResearch(save({ Research: "[]" }))).toBeNull();
    expect(parseResearch(null)).toBeNull();
  });
});

describe("bonuses of other features", () => {
  it("reads what gives a Grid shape", () => {
    const shapes = (change: Record<string, unknown>) => {
      const { banM, event36, loreBoss7 } = parsed(change).bonuses;
      return [banM, event36, loreBoss7];
    };
    const options = (letters: unknown) =>
      Array.from({ length: 312 }, (_, i) => (i === 311 ? letters : 0));
    const lore = (beaten: number) => [[1, 1, 1, 1, 1, 1, 1, beaten]];
    expect(
      shapes({
        BundlesReceived: '{"ban_m":1}',
        OptLacc: options("_aJ"),
        Spelunk: lore(1),
      })
    ).toEqual([1, 1, 1]);
    expect(
      shapes({
        BundlesReceived: '{"bun_m":1}',
        OptLacc: options("_aj"),
        Spelunk: lore(0),
      })
    ).toEqual([0, 0, 0]);
    expect(
      shapes({ BundlesReceived: undefined, OptLacc: [], Spelunk: [] })
    ).toEqual([null, null, null]);
  });

  const bosses = (beaten: number) => {
    const key = JSON.parse(String(save().data.Research)) as number[][];
    key[7]![9] = beaten;
    return { Research: JSON.stringify(key) };
  };

  it("has a cloud when it is finished", () => {
    const { bonuses } = parsed({
      WeeklyBoss: JSON.stringify({ d_71: -1, d_72: 5 }),
    });
    expect(bonuses).toMatchObject({ cloud71: 1, cloud72: 0, cloud76: 0 });
  });

  it("has Jelly bonus 7 from the 8th boss and 25 from the 26th", () => {
    expect(parsed(bosses(7)).bonuses).toMatchObject({ jelly7: 0, jelly25: 0 });
    expect(parsed(bosses(8)).bonuses).toMatchObject({ jelly7: 40, jelly25: 0 });
    expect(parsed(bosses(26)).bonuses).toMatchObject({ jelly25: 1 });
  });

  it("has Emporium 46 by its letter in Ninja[102][9]", () => {
    const ninja = (unlocked: string) => {
      const key: unknown[] = Array.from({ length: 103 }, () => []);
      key[102] = [...Array.from({ length: 9 }, () => 0), unlocked];
      return { Ninja: JSON.stringify(key) };
    };
    expect(parsed(ninja("abT")).bonuses.emporium46).toBe(1);
    expect(parsed(ninja("abt")).bonuses.emporium46).toBe(0);
  });

  it("has Sushi bonus 53 with 54 kinds of Sushi found", () => {
    const sushi = (found: number) => ({
      Sushi: [[], [], [], [], [], Array.from({ length: found }, () => 1)],
    });
    expect(parsed(sushi(53)).bonuses.sushi53).toBe(0);
    expect(parsed(sushi(54)).bonuses.sushi53).toBeGreaterThan(0);
  });

  it("counts the type 1 Stickers and the Rat King crowns", () => {
    expect(parsed().bonuses).toMatchObject({ stickers: 12, crowns: 26 });
    const key = JSON.parse(String(save().data.Research)) as unknown[];
    key[9] = [13, 0];
    key[11] = [];
    expect(parsed({ Research: JSON.stringify(key) }).bonuses).toMatchObject({
      stickers: 0,
      crowns: 0,
    });
    const old = JSON.stringify(key.slice(0, 9));
    expect(parsed({ Research: old }).bonuses).toMatchObject({
      stickers: null,
      crowns: null,
    });
  });

  it("does not know what the Save lacks", () => {
    expect(
      parsed({ Ninja: "", WeeklyBoss: undefined, Sushi: undefined }).bonuses
    ).toMatchObject({ emporium46: null, cloud71: null, sushi53: null });
  });
});
