import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import {
  BUILDINGS,
  highestLevels,
  nextLevelNeed,
} from "../../../../shared/construction/buildings";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import type { RawJson } from "../../../../types/raw-json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { runBuildings } from "./buildings-mode";
import {
  createConstructionSim,
  type SimOptions,
  type Tower,
} from "./testing/construction-sim";

const ROLLER = 11;
const MALONE = 12;
const ELDER = 16;
const VOIDINATOR = 17;

const PLENTY = [1e6, 1e6, 1e6, 1e6, 1e6, 1e6];

/** The keys of a Save that say this. */
const saved = (
  towers: Tower[],
  slots: number[],
  salts: number[]
): Record<string, unknown> => ({
  Tower: JSON.stringify([
    ...towers.map(({ level }) => level),
    ...towers.map(({ built }) => built),
    ...slots,
    0,
    0,
    0,
    0,
    ...towers.map(({ progress }) => progress),
  ]),
  ChestOrder: JSON.stringify(salts.map((_, i) => `Refinery${i + 1}`)),
  ChestQuantity: JSON.stringify(salts),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      [`InventoryOrder_${i}`, '["Blank"]'],
      [`ItemQTY_${i}`, "[0]"],
    ]).flat()
  ),
});

type Change = Partial<Tower> | "full" | "unpaid";
type Account = {
  /** Building 11 at level 20 and so on; the rest is at its highest level. */
  towers?: Record<number, Change>;
  slots?: number[];
  salts?: number[];
};

const LEVEL = 20;
const HIGHEST = highestLevels(sampleConstruction()).map(
  ({ atLeast }) => atLeast
);

const accountOf = ({ towers = {}, slots = [], salts = PLENTY }: Account) => ({
  towers: BUILDINGS.map((_, building): Tower => {
    const change = towers[building];
    const level = change === undefined ? HIGHEST[building]! : LEVEL;
    const one = { level, built: level, progress: 0 };
    if (change === "full") {
      return { ...one, progress: nextLevelNeed(building, level) * 1.5 };
    }
    return change === "unpaid"
      ? { ...one, built: level + 1 }
      : { ...one, ...change };
  }),
  slots: Array.from({ length: 8 }, (_, slot) => slots[slot] ?? -1),
  salts,
});

/** The account on the screen, and in the Save when that is `older`. */
const sim = (
  account: Account,
  options: Partial<SimOptions> = {},
  older: Account = account
) => {
  const old = accountOf(older);
  return createConstructionSim({
    ...accountOf(account),
    highest: HIGHEST,
    trimmed: 1,
    save: {
      ...sampleSave,
      data: {
        ...sampleSave.data,
        ...saved(old.towers, old.slots, old.salts),
      },
    } as unknown as RawJson,
    ...options,
  });
};

const failure = (run: Promise<void>): Promise<string> =>
  run.then(
    () => "it did not fail",
    (error: Error) => error.message
  );

/** One Full, one Unpaid, one that waits outside, in the Building order of
 *  #471: Boulder Roller, Poisonic Elder, Voidinator, Frozone Malone. */
const BUSY: Account = {
  towers: {
    [ROLLER]: "full",
    [ELDER]: {},
    [VOIDINATOR]: {},
    [MALONE]: "unpaid",
  },
  slots: [ROLLER, VOIDINATOR],
};

describe("a Run", () => {
  test("finishes, pays, and fills the Build slots, the Trimmed one first", async () => {
    const run = sim(BUSY);
    await runBuildings(run.deps);
    expect(run.state.did.slice(0, 3)).toEqual([
      `finish ${ROLLER}`,
      `pay ${ROLLER} to 21`,
      `pay ${MALONE} to 21`,
    ]);
    expect(run.state.slots[0]).toBe(ROLLER);
    expect(new Set(run.state.slots.slice(0, 4))).toEqual(
      new Set([ROLLER, ELDER, VOIDINATOR, MALONE])
    );
    expect(run.state.at).toBe("world");
    expect(run.logs.at(-1)).toContain("paid Boulder Roller to 21");
  });

  test("a second one finds nothing to do", async () => {
    const run = sim(BUSY);
    await runBuildings(run.deps);
    const did = [...run.state.did];
    run.state.clicks.length = 0;
    run.logs.length = 0;
    await runBuildings(run.deps);
    expect(run.state.did).toEqual(did);
    expect(run.logs.at(-1)).toStartWith("info: nothing to do: no Building");
    expect(run.state.clicks.filter((one) => one.startsWith("button"))).toEqual(
      []
    );
  });

  test("a Full Building is finished also when its salts are missing", async () => {
    const run = sim({
      towers: { [ROLLER]: "full" },
      slots: [ROLLER],
      salts: [0, 5, 0, 0, 0, 0],
    });
    await runBuildings(run.deps);
    expect(run.state.did).toEqual([`finish ${ROLLER}`]);
    expect(run.logs.join("\n")).toMatch(
      /Unpaid levels need \d+ of salt 2, 5 are there/
    );
  });

  test("every Building at its highest level", async () => {
    const run = sim({});
    await runBuildings(run.deps);
    expect(run.state.did).toEqual([]);
    expect(run.logs.at(-1)).toBe(
      "info: nothing to do: every Building is at its highest level"
    );
    expect(run.state.at).toBe("world");
  });

  test("without a Save, or with none of Construction, nothing is clicked", async () => {
    const none = sim(BUSY, { save: null });
    await runBuildings(none.deps);
    expect(none.logs.join()).toContain("no Save yet");
    const other = sim(BUSY, { save: { data: {} } as unknown as RawJson });
    await runBuildings(other.deps);
    expect(other.logs.join()).toContain("holds no Construction");
    expect([...none.state.clicks, ...other.state.clicks]).toEqual([]);
  });

  test("starts from the Cogs tab, with the bars hidden and a panel open", async () => {
    const run = sim(BUSY, { tab: "cogs", bars: false });
    await runBuildings(run.deps);
    expect(run.state.clicks).toContain("tab buildings");
    expect(run.state.bars).toBe(true);
    const open = sim(BUSY);
    open.state.selected = VOIDINATOR;
    await runBuildings(open.deps);
    expect(open.state.did).toEqual(run.state.did);
  });
});

describe("only the planned levels are paid", () => {
  const two: Account = {
    towers: { [ROLLER]: "unpaid", [MALONE]: "unpaid" },
  };

  test("those on the list, and the others are named", async () => {
    const run = sim(two);
    await runBuildings(run.deps, [{ building: MALONE, level: 21 }]);
    expect(run.state.did.filter((one) => one.startsWith("pay"))).toEqual([
      `pay ${MALONE} to 21`,
    ]);
    expect(run.logs.join("\n")).toContain(
      "not paid, as it was not planned: the next level of Boulder Roller"
    );
    // It is Unpaid, so it goes into no Build slot.
    expect(run.state.slots).not.toContain(ROLLER);
  });

  test("an empty list pays nothing", async () => {
    const run = sim(two);
    await runBuildings(run.deps, []);
    expect(run.state.spent).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("not a level further than the list, when the Save was old", async () => {
    const run = sim(
      { towers: { [ROLLER]: { level: 21, built: 22 } } },
      {},
      { towers: { [ROLLER]: "unpaid" } }
    );
    await runBuildings(run.deps, [{ building: ROLLER, level: 21 }]);
    expect(run.state.spent).toEqual([0, 0, 0, 0, 0, 0]);
    expect(run.logs.join("\n")).toContain(
      "Boulder Roller to 21 is paid already"
    );
  });

  test("not the next one, when the list is ahead of the screen", async () => {
    const run = sim({ towers: { [ROLLER]: "unpaid" } });
    await runBuildings(run.deps, [{ building: ROLLER, level: 25 }]);
    expect(run.state.spent).toEqual([0, 0, 0, 0, 0, 0]);
    expect(run.logs.join("\n")).toContain("25 is not its next");
  });

  test("not without its salts, and the others still are", async () => {
    const run = sim(
      { ...two, salts: [0, 60, 0, 0, 0, 0] },
      {},
      two // The Save has plenty.
    );
    await runBuildings(run.deps);
    expect(run.state.did).toContain(`pay ${ROLLER} to 21`);
    expect(run.logs.join("\n")).toContain("not paid: the salts for Frozone");
  });

  test.each([
    ["no list", { building: 1 }],
    [
      "twice the same",
      [ROLLER, ROLLER].map((building) => ({ building, level: 21 })),
    ],
    ["no Building", [{ building: 27, level: 1 }]],
    ["no level", [{ building: ROLLER, level: 0.5 }]],
  ])("%s: refused before any click", async (_, list) => {
    const run = sim(two);
    expect(await failure(runBuildings(run.deps, list as never))).toStartWith(
      "nothing done: the levels to pay are not valid"
    );
    expect(run.state.clicks).toEqual([]);
  });
});

describe("the screen is the truth, not the Save", () => {
  test("a Building that filled up since the Save is finished", async () => {
    const run = sim(
      { towers: { [ROLLER]: "full" }, slots: [ROLLER] },
      {},
      { towers: { [ROLLER]: {} }, slots: [ROLLER] }
    );
    await runBuildings(run.deps);
    expect(run.state.did[0]).toBe(`finish ${ROLLER}`);
  });

  test("Build slots that hold others than in the Save", async () => {
    const towers = { [ROLLER]: {}, [VOIDINATOR]: {} };
    const run = sim(
      { towers, slots: [VOIDINATOR, ROLLER] },
      {},
      { towers, slots: [ROLLER, VOIDINATOR] }
    );
    await runBuildings(run.deps);
    // The first one of the Building order goes to the Trimmed slot.
    expect(run.state.slots.slice(0, 2)).toEqual([ROLLER, VOIDINATOR]);
    expect(run.state.did).toEqual([
      `out ${VOIDINATOR} 0`,
      `out ${ROLLER} 1`,
      `in ${ROLLER} 0`,
      `in ${VOIDINATOR} 1`,
    ]);
  });

  test("a Building at level 0, which has no mark", async () => {
    const fresh = { level: 0, built: 0, progress: 0 };
    const run = sim({ towers: { [VOIDINATOR]: fresh } });
    await runBuildings(run.deps);
    expect(run.state.did).toEqual([`in ${VOIDINATOR} 0`]);
    const full = sim({
      towers: { [VOIDINATOR]: { ...fresh, progress: 1e9 } },
      slots: [VOIDINATOR],
    });
    await runBuildings(full.deps);
    expect(full.state.did).toEqual([
      `finish ${VOIDINATOR}`,
      `pay ${VOIDINATOR} to 1`,
      `in ${VOIDINATOR} 0`,
    ]);
  });
});

const first = (name: string) => (click: string, nth: number) =>
  click === name && nth === 1;

describe("a click", () => {
  test.each([
    `button ${ROLLER}`,
    `building ${ROLLER}`,
    `building ${MALONE}`,
    "slot 1",
    "tab buildings",
    "bars",
    "close",
  ])(
    "%s that the game loses is sent again, with the same end",
    async (name) => {
      const whole = sim(BUSY, { tab: "cogs", bars: false });
      await runBuildings(whole.deps);
      const run = sim(BUSY, { tab: "cogs", bars: false, loses: first(name) });
      await runBuildings(run.deps);
      expect(run.state.did).toEqual(whole.state.did);
      expect(run.state.at).toBe("world");
    }
  );

  test("on UPGRADE goes out twice at most, then the step is named", async () => {
    const run = sim(
      { towers: { [ROLLER]: "unpaid", [ELDER]: {} } },
      { loses: (click) => click === `button ${ROLLER}` }
    );
    expect(await failure(runBuildings(run.deps))).toMatch(
      /^pay Boulder Roller to 21 \(\d+ of salt 2\): nothing changed after 2 clicks$/
    );
    expect(run.logs.join("\n")).toContain("was paid is not certain");
    expect(run.state.did).toEqual([]);
    expect(run.state.at).toBe("world");
  });

  test("whose result cannot be told is not repeated, and ends the job", async () => {
    const run = sim(BUSY, {
      covered: (read, { did }) => read === "panel" && did.length > 0,
    });
    const said = await failure(runBuildings(run.deps));
    expect(said).toStartWith(
      "finish level 21 of Boulder Roller: what came of 1 click"
    );
    expect(run.state.did).toEqual([`finish ${ROLLER}`]);
  });

  test("goes to no Building whose panel does not read", async () => {
    const run = sim(BUSY, { covered: (read) => read === "panel" });
    expect(await failure(runBuildings(run.deps))).toStartWith("open Boulder");
    expect(run.state.did).toEqual([]);
  });

  test("goes to no switch that cannot be told", async () => {
    const run = sim(BUSY, { bars: false, covered: (read) => read === "bars" });
    expect(await failure(runBuildings(run.deps))).toBe(
      "show the progress bars: the screen reads nothing known, so nothing was clicked"
    );
    expect(run.state.clicks).not.toContain("bars");
  });

  test("a stop ends it with no more input", async () => {
    const run = sim(BUSY, {
      onClick: (click) => {
        if (click === `button ${ROLLER}`) {
          throw new OperationCancelledError();
        }
      },
    });
    expect(await failure(runBuildings(run.deps))).toBe(
      "Operation was cancelled"
    );
    expect(run.state.at).toBe("construction");
    expect(run.state.clicks).not.toContain("close");
  });
});
