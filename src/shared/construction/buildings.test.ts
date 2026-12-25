import { describe, expect, it } from "bun:test";
import {
  BUILDINGS,
  type BuildingsPlan,
  COST_CRUNCHER,
  dearestNextSalts,
  highestLevels,
  nextLevelNeed,
  planBuildings,
  saltPrice,
  trimmedSlots,
} from "./buildings";
import { constructionCogs, layCogs } from "./rules";
import { sampleConstruction } from "./testing/sample";

/** What `Tower` holds, from a few numbers; the rest is at level 0, unbuilt,
 *  with empty Build slots. */
const tower = ({
  levels = {},
  unpaid = [],
  slots = [],
  progress = {},
  others = 0,
}: {
  levels?: Record<number, number>;
  unpaid?: number[];
  slots?: number[];
  progress?: Record<number, number>;
  /** The level of every Building not named. */
  others?: number;
}) => {
  const all = Array.from({ length: 27 }, (_, i) => levels[i] ?? others);
  return {
    Tower: JSON.stringify([
      ...all,
      ...all.map((level, i) => level + Number(unpaid.includes(i))),
      ...Array.from({ length: 8 }, (_, i) => slots[i] ?? -1),
      0,
      0,
      0,
      0,
      ...Array.from({ length: 27 }, (_, i) => progress[i] ?? 0),
    ]),
  };
};

const list = (length: number, values: Record<number, unknown>) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

const salts = (amounts: number[]) => ({
  ChestOrder: JSON.stringify(amounts.map((_, i) => `Refinery${i + 1}`)),
  ChestQuantity: JSON.stringify(amounts),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      [`InventoryOrder_${i}`, '["Blank"]'],
      [`ItemQTY_${i}`, "[0]"],
    ]).flat()
  ),
});
const PLENTY = salts([1e9, 1e9, 1e9, 1e9, 1e9, 1e9]);
/** As the research of #464 found them on the account. */
const ACCOUNT_SALTS = salts([77, 10_088_508, 0, 21, 1_542_656, 441_079]);

/** 4 more Build slots, so with the World 3 merit all 8. */
const EIGHT_SLOTS = {
  GemItemsPurchased: JSON.stringify(list(200, { 117: 4 })),
};
const NO_TRIMMED = {
  Atoms: JSON.stringify(list(15, { 5: 50 })),
  Spelunk: JSON.stringify(list(30, {}).map(() => list(40, {}))),
  Holes: JSON.stringify(list(30, {}).map(() => list(80, {}))),
  Lab: JSON.stringify(list(20, {}).map(() => list(80, {}))),
  OptLacc: JSON.stringify(list(600, { 311: "_" })),
};
const JELLYFISH = {
  Menagerie: JSON.stringify([
    list(30, {}),
    list(30, {}),
    list(30, { 12: 1 }),
    list(30, {}),
  ]),
};

const plan = (
  data: Record<string, unknown>,
  options: Partial<Parameters<typeof planBuildings>[1]> = {}
) => planBuildings(sampleConstruction(data), { buildRate: 1, ...options });

const ordered = ({ order }: BuildingsPlan) =>
  order.map(({ building }) => building);
const wanted = ({ slots }: BuildingsPlan) =>
  slots.map((slot) =>
    slot.wanted === null || slot.wanted === "empty"
      ? slot.wanted
      : slot.wanted.building
  );

describe("the next level", () => {
  const save = sampleConstruction();

  it("needs the build rate the research found, in hours of a Trimmed slot", () => {
    const built = (i: number) =>
      save.buildings[i]!.level! + Number(save.buildings[i]!.unpaid);
    const hours = [13, 14, 9, 10, 15, 11, 16, 12, 17].map((i) =>
      Math.round(nextLevelNeed(i, built(i)) / 2.72e19)
    );
    expect(hours).toEqual([2, 2, 4, 6, 11, 41, 76, 86, 203]);
    expect(nextLevelNeed(17, 104)).toBeCloseTo(5.51e21, -20);
  });

  it("of the 3D Printer has a formula of its own", () => {
    expect(nextLevelNeed(0, 0)).toBeCloseTo(2.6, 9);
    expect(nextLevelNeed(0, 9)).toBeCloseTo(200 * 13.785849, 2);
  });

  it("costs the salts of the research's table", () => {
    const price = (i: number) => {
      const { salt } = BUILDINGS[i]!;
      return [salt, saltPrice(i, save.buildings[i]!.level!, 60)];
    };
    expect([9, 10, 11, 12, 13, 14, 15, 16, 17, 19].map(price)).toEqual([
      [1, 88],
      [1, 182],
      [2, 214],
      [2, 403],
      [3, 258],
      [3, 468],
      [4, 373],
      [5, 576],
      [6, 651],
      [1, 472],
    ]);
  });

  it("is a tenth cheaper with the first level of Cost Cruncher", () => {
    expect([0, 1, 2].map((level) => saltPrice(16, 9, level))).toEqual([
      100, 90, 89,
    ]);
  });
});

describe("the highest level", () => {
  const towers = (data: Record<string, unknown>) =>
    highestLevels(sampleConstruction(data))[9];

  it("of every Building is the one of the research's table", () => {
    const highest = highestLevels(sampleConstruction());
    expect(highest.map(({ atLeast }) => atLeast)).toEqual([
      11, 201, 51, 11, 25, 60, 50, 5, 200, 280, 280, 280, 280, 280, 280, 280,
      280, 280, 310, 310, 310, 310, 210, 210, 210, 210, 210,
    ]);
    expect(highest.every(({ exact }) => exact)).toBe(true);
  });

  it("is the base without Construction Mastery and the other sources", () => {
    const highest = highestLevels(
      sampleConstruction({
        ...tower({ others: 40 }),
        ...NO_TRIMMED,
        Atoms: JSON.stringify(list(15, {})),
        Rift: JSON.stringify([39]),
        Sushi: "[]",
      })
    );
    expect([1, 6, 9, 18].map((i) => highest[i]!.atLeast)).toEqual([
      101, 15, 50, 100,
    ]);
    expect(highest[9]!.exact).toBe(true);
  });

  it("says when the Gambit points leave 100 tower levels open", () => {
    const Holes = JSON.stringify(
      list(30, {}).map((_, i) => list(80, i === 11 ? { 65: 5 } : {}))
    );
    expect(towers({ ...tower({ others: 100 }), Holes })).toEqual({
      atLeast: 180,
      exact: false,
    });
    // A tower above 180 is proof of the bonus.
    expect(
      towers({ ...tower({ others: 100, levels: { 12: 185 } }), Holes })
    ).toEqual({ atLeast: 280, exact: true });
  });
});

describe("the salts of the dearest next level", () => {
  /** The only two Buildings paid in salt 4: 7 and 12 of it for each level. */
  const KRAKEN = 15;
  const CRESCENT = 24;
  const salt4 = (levels: Record<number, number>) =>
    dearestNextSalts(sampleConstruction(tower({ levels })))[3];

  it("are 0 for a salt whose Buildings are all at their highest level", () => {
    const save = sampleConstruction();
    save.buildings[KRAKEN]!.level = 280;
    save.buildings[CRESCENT]!.level = 210;
    expect(dearestNextSalts(save)[3]).toBe(0);
  });

  it("are unknown without a level they turn on", () => {
    const save = sampleConstruction();
    save.buildings[CRESCENT]!.level = null;
    expect(dearestNextSalts(save).map((salt) => salt === null)).toEqual([
      false,
      false,
      false,
      true,
      false,
      false,
    ]);
    // Cost Cruncher changes every price.
    save.buildings[COST_CRUNCHER]!.level = null;
    expect(dearestNextSalts(save)).toEqual(Array(6).fill(null));
  });

  it("are those of the dearer of two Buildings", () => {
    // 7 x 20 against 12 x 10, then 7 x 10 against 12 x 20
    expect(salt4({ [KRAKEN]: 19, [CRESCENT]: 9 })).toBe(140);
    expect(salt4({ [KRAKEN]: 9, [CRESCENT]: 19 })).toBe(240);
  });
});

describe("the Trimmed slots", () => {
  it("are those the Save proves, with a note that there may be more", () => {
    // Nitrogen, legend talent, Gambit; the Event Shop is not in the Sample.
    expect(trimmedSlots(sampleConstruction())).toEqual({
      atLeast: 3,
      exact: false,
    });
    expect(
      trimmedSlots(
        sampleConstruction({
          OptLacc: JSON.stringify(list(600, { 311: "an" })),
        })
      )
    ).toEqual({ atLeast: 4, exact: false });
  });

  it("are exactly none on an account without any source", () => {
    expect(
      trimmedSlots(
        sampleConstruction({ ...NO_TRIMMED, ...tower({ others: 1 }) })
      )
    ).toEqual({ atLeast: 0, exact: true });
  });

  it("can be replaced by the count on the screen", () => {
    const read = plan({ ...PLENTY, ...EIGHT_SLOTS }, { trimmedSlots: 6 });
    expect(read.trimmedSlots).toEqual({ atLeast: 6, exact: true });
    expect(read.slots.map(({ trimmed }) => trimmed)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
    const proven = plan({ ...PLENTY, ...EIGHT_SLOTS });
    expect(proven.slots.map(({ trimmed }) => trimmed)).toEqual([
      true,
      true,
      true,
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("the Building order", () => {
  /** With every Building at one level, which step each is in. */
  const steps = (level: number) => {
    const { order } = plan({ ...PLENTY, ...tower({ others: level }) });
    const by: Record<number, number[]> = {};
    for (const { step, building } of order) {
      (by[step] ??= []).push(building);
    }
    for (const step of Object.values(by)) {
      step.sort((a, b) => a - b);
    }
    return by;
  };

  it("has the ticket's seven steps", () => {
    expect(steps(0)).toEqual({ 1: Array.from({ length: 27 }, (_, i) => i) });
    expect(steps(1)).toEqual({
      2: [0, 5, 7],
      3: [1, 2, 3, 6, 11, 15, 16],
      4: [4, 9, 10, 12, 13, 14, 17, 22, 24, 25],
      5: [8, 18, 19, 20, 21, 23, 26],
    });
    expect(steps(20)[6]).toEqual([6]);
    expect(steps(40)[7]).toEqual([17]);
    expect(steps(70)[7]).toEqual([9, 10, 11, 12, 14, 17]);
    expect(steps(70)[3]).toEqual([1, 15, 16]);
    expect(steps(90)[7]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(steps(101)[6]).toEqual([1]);
    expect(steps(200)[6]).toEqual([1, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
  });

  it("takes Atom Collider after the shrines of its step", () => {
    const { order } = plan({ ...PLENTY, ...tower({ others: 199 }) });
    const fifth = order.filter(({ step }) => step === 5);
    expect(fifth.at(-1)!.building).toBe(8);
    expect(fifth).toHaveLength(7);
  });

  it("has only Isaccian Shrine and the wizard towers left on the account", () => {
    const { order } = plan(PLENTY);
    expect(order.map(({ building, step }) => [building, step])).toEqual([
      [19, 6],
      [13, 7],
      [14, 7],
      [9, 7],
      [10, 7],
      [15, 7],
      [11, 7],
      [17, 7],
      [16, 7],
      [12, 7],
    ]);
  });

  it("counts the progress a Building has as done", () => {
    const at = (progress: Record<number, number>) =>
      ordered(
        plan({
          ...PLENTY,
          ...tower({ others: 1, levels: { 0: 5, 5: 5, 7: 1 }, progress }),
        })
      ).slice(0, 3);
    // Needs 347, 99,298 and 600,000.
    expect(at({})).toEqual([0, 5, 7]);
    expect(at({ 7: 550_000 })).toEqual([0, 7, 5]);
  });

  it("puts what can be paid before what cannot, whatever the step", () => {
    const { order } = plan({
      ...salts([1e9, 1e9, 0, 1e9, 1e9, 1e9]),
      ...tower({ others: 1 }),
    });
    const short = order.filter(({ payable }) => payable === false);
    expect(order.slice(-short.length)).toEqual(short);
    expect(short.map(({ building }) => building)).toEqual([
      5, 7, 6, 22, 13, 14, 23,
    ]);
    expect(short[0]).toMatchObject({ salt: 3, price: 36, step: 2 });
  });

  it("leaves the order alone when the salts are not known", () => {
    const save = tower({ others: 1 });
    const unknown = plan(save);
    expect(ordered(unknown)).toEqual(ordered(plan({ ...PLENTY, ...save })));
    expect(unknown.order.every(({ payable }) => payable === null)).toBe(true);
  });

  it("knows which Buildings the game does not let one choose yet", () => {
    const { order, slots } = plan({
      ...PLENTY,
      ...EIGHT_SLOTS,
      ...tower({ levels: { 0: 1 } }),
    });
    const open = order.filter(({ state }) => state === "open");
    expect(open.map(({ building }) => building).sort((a, b) => a - b)).toEqual([
      0, 1, 9, 18,
    ]);
    expect(
      slots.filter(({ wanted: to }) => to !== "empty" && to !== null)
    ).toHaveLength(4);
  });
});

describe("what to finish and to pay", () => {
  const account = plan({ ...ACCOUNT_SALTS, ...EIGHT_SLOTS });

  it("finishes every Full Building, also without the salts", () => {
    expect(account.finish).toEqual([11, 12, 16]);
    const poor = plan(salts([0, 0, 0, 0, 0, 0]));
    expect(poor.finish).toEqual([11, 12, 16]);
    expect(poor.pay).toEqual([]);
    expect(poor.order.find(({ building }) => building === 12)).toMatchObject({
      state: "unpaid",
      level: 185,
      left: 0,
      payable: false,
    });
  });

  it("pays what the account has the salts for, and names the rest", () => {
    expect(account.pay).toEqual([
      { building: 11, salt: 2, price: 214 },
      { building: 12, salt: 2, price: 403 },
      { building: 16, salt: 5, price: 576 },
    ]);
    expect(account.missingSalts).toEqual([
      { salt: 1, needed: 742, there: 77 },
      { salt: 3, needed: 726, there: 0 },
      { salt: 4, needed: 373, there: 21 },
    ]);
  });

  it("pays the cheapest level first when one kind is short", () => {
    const { pay, missingSalts } = plan(salts([300, 1e9, 1e9, 1e9, 1e9, 1e9]));
    expect(pay.filter(({ salt }) => salt === 1)).toEqual([
      { building: 9, salt: 1, price: 88 },
      { building: 10, salt: 1, price: 182 },
    ]);
    expect(missingSalts).toEqual([{ salt: 1, needed: 742, there: 300 }]);
  });

  it("counts the cheaper prices once Cost Cruncher is paid", () => {
    // 20 x 2 = 40 less 10%; then Trapper Drone 60 less 11%, not less 10%.
    const { pay } = plan({
      ...salts([0, 0, 89, 0, 0, 0]),
      ...tower({ others: 1, unpaid: [5, 6] }),
    });
    expect(pay).toEqual([
      { building: 5, salt: 3, price: 36 },
      { building: 6, salt: 3, price: 53 },
    ]);
  });

  it("does not claim a payment while the salts are unknown", () => {
    const { pay, missingSalts } = plan({});
    expect(pay).toEqual([]);
    expect(missingSalts[0]).toEqual({ salt: 1, needed: 742, there: null });
  });
});

describe("the Build slots", () => {
  /** Quickest first by index: 9 to 17 with towers past their goals. */
  const TOWERS = {
    0: 11,
    1: 201,
    2: 51,
    3: 11,
    4: 25,
    5: 60,
    6: 50,
    7: 5,
    8: 200,
    18: 310,
    19: 310,
    20: 310,
    21: 310,
    22: 210,
    23: 210,
    24: 210,
    25: 210,
    26: 210,
  };
  const at = (
    slots: number[],
    data: Record<string, unknown> = {},
    progress: Record<number, number> = {}
  ) =>
    wanted(
      plan(
        {
          ...PLENTY,
          ...EIGHT_SLOTS,
          ...tower({ others: 100, levels: TOWERS, slots, progress }),
          ...data,
        },
        { trimmedSlots: 2 }
      )
    );
  const order = ordered(
    plan({ ...PLENTY, ...tower({ others: 100, levels: TOWERS }) })
  );
  const [a, b, c, d, e, f, g, h, i] = order as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  it("hold the first of the order, the Trimmed ones first", () => {
    expect(order).toHaveLength(9);
    expect(at([])).toEqual([a, b, c, d, e, f, g, h]);
  });

  it("stay as they are while the set in the Trimmed slots is the same", () => {
    expect(at([b, a, i, d])).toEqual([b, a, i, d, c, e, f, g]);
  });

  it("change with the set in the Trimmed slots, moving only what must", () => {
    expect(at([i, a, h, d])).toEqual([b, a, h, d, c, e, f, g]);
    expect(at([c, a, i, b])).toEqual([b, a, c, d, e, f, g, h]);
  });

  it("leave the 8th empty once the Yellow Jellyfish is unlocked", () => {
    expect(at([], JELLYFISH)).toEqual([a, b, c, d, e, f, g, "empty"]);
    expect(at([a, b, c, d, e, f, g, h], JELLYFISH)[7]).toBe("empty");
  });

  it("give none to a Building at its highest level", () => {
    const all = Object.fromEntries(
      Array.from({ length: 9 }, (_, n) => [n + 9, n < 2 ? 100 : 280])
    );
    const done = plan({
      ...PLENTY,
      ...EIGHT_SLOTS,
      ...tower({ levels: { ...TOWERS, ...all }, slots: [12, 9] }),
    });
    expect(wanted(done)).toEqual([
      10,
      9,
      "empty",
      "empty",
      "empty",
      "empty",
      "empty",
      "empty",
    ]);
  });

  it("on the account take the four that can be paid", () => {
    const account = plan({ ...ACCOUNT_SALTS, ...EIGHT_SLOTS });
    // Voidinator stays where it is; the finished ones go back in.
    expect(wanted(account)).toEqual([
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

  it("are only those the Save proves when the gem shop is not there", () => {
    const { slots } = plan(PLENTY);
    expect(slots.map(({ owned }) => owned)).toEqual([
      true,
      true,
      true,
      true,
      null,
      null,
      null,
      null,
    ]);
    expect(slots[4]!.wanted).toBeNull();
  });
});

describe("a Save that cannot be read in full", () => {
  it("leaves such a Build slot and its Building alone", () => {
    const save = sampleConstruction({
      ...PLENTY,
      ...EIGHT_SLOTS,
      ...tower({ others: 100, slots: [9, 10, 11] }),
    });
    save.buildSlots[0] = null;
    save.buildings[10]!.level = null;
    const read = planBuildings(save, { buildRate: 1 });
    expect(wanted(read).slice(0, 2)).toEqual([null, null]);
    expect(ordered(read)).not.toContain(10);
  });
});

describe("the time until a Building is full", () => {
  it("is given for every Build slot", () => {
    const save = sampleConstruction({ ...ACCOUNT_SALTS, ...EIGHT_SLOTS });
    const { buildRate } = layCogs(constructionCogs(save)).rates();
    const { slots } = planBuildings(save, { buildRate, trimmedSlots: 4 });
    expect(slots[0]!.now).toEqual({ building: 11, hoursToFull: 0 });
    // The research has 73 hours from a Save a little later than the Sample.
    const now = slots[1]!.now as { hoursToFull: number };
    expect(now.hoursToFull).toBeGreaterThan(72);
    expect(now.hoursToFull).toBeLessThan(76);
    expect(slots[1]!.wanted).toEqual(slots[1]!.now);
    expect(slots[4]!.now).toBe("empty");
  });

  it("is 26.25 times longer in a plain Build slot", () => {
    const data = {
      ...PLENTY,
      ...EIGHT_SLOTS,
      ...tower({ others: 100, slots: [9, 10] }),
    };
    const hours = (trimmed: number) => {
      const { now } = plan(data, { trimmedSlots: trimmed }).slots[1]!;
      return (now as { hoursToFull: number }).hoursToFull;
    };
    expect(hours(1) / hours(2)).toBeCloseTo(26.25, 9);
    expect(plan(data, { buildRate: 0 }).slots[0]!.now).toEqual({
      building: 9,
      hoursToFull: Infinity,
    });
  });
});
