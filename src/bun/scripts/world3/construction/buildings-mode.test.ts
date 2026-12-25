import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import {
  BUILDINGS,
  highestLevels,
  levelsToPay,
  nextLevelNeed,
  saltPrice,
  trimmedSpeed,
} from "../../../../shared/construction/buildings";
import {
  constructionCogs,
  layCogs,
} from "../../../../shared/construction/rules";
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

const SAMPLE = sampleConstruction();
const BUILDS = {
  rate: layCogs(constructionCogs(SAMPLE)).rates().buildRate,
  trimmed: trimmedSpeed(SAMPLE)!,
};
/** Without a Cog no level fills while the Run lasts. */
const NO_COGS = {
  CogO: JSON.stringify(Array.from({ length: 252 }, () => "Blank")),
  CogM: "{}",
};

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
  {
    cogs = false,
    ...options
  }: Partial<SimOptions> & {
    /** With the Sample Save's Cog board, and Build slots that build by it. */
    cogs?: boolean;
  } = {},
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
        ...(cogs ? {} : NO_COGS),
        ...saved(old.towers, old.slots, old.salts),
      },
    } as unknown as RawJson,
    builds: cogs ? BUILDS : undefined,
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

  test("trash is read off on the Cogs tab before all else", async () => {
    const run = sim(BUSY);
    await runBuildings(run.deps);
    expect(run.state.clicks.slice(0, 3)).toEqual([
      "lava",
      "tab cogs",
      "tab buildings",
    ]);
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

  test("a list allows the levels up to its own, but none that takes long is waited for", async () => {
    const run = sim({ towers: { [ROLLER]: "unpaid" } });
    await runBuildings(run.deps, [{ building: ROLLER, level: 25 }]);
    expect(run.state.did).toEqual([`pay ${ROLLER} to 21`, `in ${ROLLER} 0`]);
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

describe("a Building that fills within a minute", () => {
  const UNDEAD = 25;
  const PRIMORDIAL = 26;
  const top = HIGHEST[UNDEAD]!;
  const from = (level: number, change: Partial<Tower> = {}): Tower => ({
    level,
    built: level,
    progress: 0,
    ...change,
  });
  /** Three levels left of each, and one that takes days in the Trimmed slot. */
  const QUICK: Account = {
    towers: {
      [UNDEAD]: from(top - 3, { built: top - 2 }),
      [PRIMORDIAL]: from(top - 3, { built: top - 2 }),
      [ELDER]: from(186),
    },
    slots: [ELDER],
  };
  /** So that a level takes a few seconds. */
  const SLOWER = { ...BUILDS, rate: BUILDS.rate / 4 };
  const paysOf = (did: readonly string[], building: number) =>
    did.filter((one) => one.startsWith(`pay ${building} `));

  test("is finished and paid again and again, and the long one is back in the Trimmed slot", async () => {
    const run = sim(QUICK, { cogs: true });
    await runBuildings(run.deps);
    for (const building of [UNDEAD, PRIMORDIAL]) {
      expect(paysOf(run.state.did, building)).toEqual(
        [top - 2, top - 1, top].map((level) => `pay ${building} to ${level}`)
      );
    }
    expect(run.state.slots).toEqual([ELDER, -1, -1, -1, -1, -1, -1, -1]);
    const said = run.logs.join("\n");
    expect(said).toContain("Undead Shrine fills within a minute: wait for it");
    expect(said).toContain(
      `paid Undead Shrine to ${top} (${saltPrice(UNDEAD, top - 1, HIGHEST[5]!)} of salt 5)`
    );
    expect(run.logs.at(-1)).toContain("Undead Shrine x2");
    expect(run.state.at).toBe("world");
  });

  test("a second Run finds nothing to do", async () => {
    const run = sim(QUICK, { cogs: true });
    await runBuildings(run.deps);
    const did = [...run.state.did];
    run.logs.length = 0;
    await runBuildings(run.deps);
    expect(run.state.did).toEqual(did);
    expect(run.logs.at(-1)).toStartWith("info: nothing to do");
  });

  test("what it pays is what the page names before", async () => {
    const run = sim(QUICK, { cogs: true });
    const { slots, salts, towers } = accountOf(QUICK);
    const pay = levelsToPay(
      {
        ...SAMPLE,
        buildings: SAMPLE.buildings.map((one, i) => ({
          ...one,
          level: towers[i]!.level,
          unpaid: towers[i]!.built > towers[i]!.level,
          progress: towers[i]!.progress,
        })),
        buildSlots: slots.map((one) => (one < 0 ? "empty" : one)),
        salts,
      },
      { buildRate: BUILDS.rate, trimmedSlots: 1 }
    );
    expect(
      pay.map(({ building, level, levels }) => [building, level, levels])
    ).toEqual([
      // The cheaper one first.
      [PRIMORDIAL, top, 3],
      [UNDEAD, top, 3],
    ]);
    await runBuildings(run.deps, pay);
    const spent = [0, 0, 0, 0, 0, 0];
    for (const { salt, price } of pay) {
      spent[salt - 1]! += price;
    }
    expect(run.state.spent).toEqual(spent);
  });

  test("not a level above the list is paid, and its Build slot goes to another", async () => {
    const run = sim(QUICK, { cogs: true });
    await runBuildings(run.deps, [{ building: UNDEAD, level: top - 1 }]);
    expect(run.state.did.filter((one) => one.startsWith("pay"))).toEqual([
      `pay ${UNDEAD} to ${top - 2}`,
      `pay ${UNDEAD} to ${top - 1}`,
    ]);
    // Its last level is built, and waits for its salts.
    expect(run.state.towers[UNDEAD]!).toMatchObject({
      level: top - 1,
      built: top,
    });
    expect(run.state.slots[0]).toBe(ELDER);
  });

  test("without the salts it is finished, and leaves its Build slot", async () => {
    const run = sim({ ...QUICK, salts: [0, 0, 0, 0, 1000, 0] }, { cogs: true });
    await runBuildings(run.deps);
    expect(paysOf(run.state.did, UNDEAD)).toHaveLength(1);
    expect(run.state.towers[UNDEAD]!.built).toBe(top - 1);
    expect(run.state.slots[0]).toBe(ELDER);
  });

  test("a Building at level 0, which has no mark", async () => {
    const run = sim(
      { towers: { [VOIDINATOR]: from(0) }, salts: [0, 0, 0, 0, 0, 7] },
      { cogs: true }
    );
    await runBuildings(run.deps);
    expect(run.state.did).toEqual([
      `in ${VOIDINATOR} 0`,
      `finish ${VOIDINATOR}`,
      `pay ${VOIDINATOR} to 1`,
      `in ${VOIDINATOR} 0`,
      `finish ${VOIDINATOR}`,
    ]);
  });

  test("Full before the first look after the click: that click is not sent again", async () => {
    const run = sim(QUICK, { cogs: true, builds: { rate: 1e30, trimmed: 1 } });
    await runBuildings(run.deps);
    expect(
      run.state.did
        .filter((one) => one.split(" ")[1] === String(UNDEAD))
        .map((one) => one.split(" ")[0])
    ).toEqual(["pay", "in", "finish", "pay", "in", "finish", "pay"]);
  });

  test("that click, lost, is sent again", async () => {
    const whole = sim(QUICK, { cogs: true });
    await runBuildings(whole.deps);
    const run = sim(QUICK, {
      cogs: true,
      // The first one pays.
      loses: (click, nth) => click === `button ${UNDEAD}` && nth === 2,
    });
    await runBuildings(run.deps);
    expect(run.state.did).toEqual(whole.state.did);
  });

  test("one that is not Full when it should be is not waited for again", async () => {
    const run = sim(QUICK, { cogs: true, builds: { rate: 0, trimmed: 1 } });
    await runBuildings(run.deps);
    expect(run.logs.join("\n")).toContain(
      "Undead Shrine is not Full when it should be"
    );
    expect(paysOf(run.state.did, UNDEAD)).toHaveLength(1);
    expect(run.state.at).toBe("world");
  });

  test("what is left after 20 levels waits for the next Run", async () => {
    const run = sim({ towers: { [UNDEAD]: from(100) } }, { cogs: true });
    await runBuildings(run.deps);
    expect(run.logs.join("\n")).toContain(
      "left for the next Run, though Full within a minute: Undead Shrine"
    );
    expect(paysOf(run.state.did, UNDEAD)).toHaveLength(20);
    expect(run.state.slots[0]).toBe(UNDEAD);
  });

  test("another price on the screen: nothing is paid, and the job ends", async () => {
    const run = sim(QUICK, { cogs: true, shownPrice: (_, asks) => asks + 1 });
    expect(await failure(runBuildings(run.deps))).toMatch(
      /^pay .* Shrine to \d+ \(\d+ of salt \d\): its panel asks for \d+, so it was not paid$/
    );
    expect(run.state.spent).toEqual([0, 0, 0, 0, 0, 0]);
    expect(run.state.at).toBe("world");
  });

  test("a price that does not read is paid as planned, but in no round", async () => {
    const run = sim(QUICK, { cogs: true, shownPrice: () => null });
    await runBuildings(run.deps);
    expect(paysOf(run.state.did, UNDEAD)).toEqual([
      `pay ${UNDEAD} to ${top - 2}`,
    ]);
    expect(run.logs.join("\n")).toContain("does not read");
    expect(run.state.slots[0]).toBe(ELDER);
  });

  test("another level on the screen than the round knows ends the job", async () => {
    const run = sim(QUICK, { cogs: true, builds: SLOWER });
    const { wait } = run.deps;
    run.deps.wait = async (ms) => {
      if (run.state.slots.includes(UNDEAD)) {
        const tower = run.state.towers[UNDEAD]!;
        tower.level = top - 5;
        tower.built = top - 5;
        tower.progress = 1e30;
      }
      await wait(ms);
    };
    expect(await failure(runBuildings(run.deps))).toMatch(
      /^finish level \d+ of Undead Shrine: its panel shows level \d+, not \d+$/
    );
  });

  /** The account of 2026-12-24 after the player got salts: every tower and
   *  shrine has an Unpaid level or is on its way, and five shrines fill within
   *  a second up to their highest level. */
  const FIVE = [22, 23, 24, UNDEAD, PRIMORDIAL];
  const LONG = [ELDER, VOIDINATOR, 20, MALONE, 18, ROLLER];
  const UNPAID = [9, 10, 13, 14, 15, 19, 21];
  const GROWN: Account = {
    towers: {
      ...Object.fromEntries(
        FIVE.map((one) => [one, from(top - 10, { built: top - 9 })])
      ),
      [ELDER]: from(186),
      [VOIDINATOR]: from(104),
      [20]: from(HIGHEST[20]! - 9),
      [MALONE]: from(186),
      [18]: from(HIGHEST[18]! - 10),
      [ROLLER]: from(173),
      ...Object.fromEntries(
        [
          [9, 142],
          [10, 146],
          [13, 166],
          [14, 167],
          [15, 171],
          [19, HIGHEST[19]! - 16],
          [21, HIGHEST[21]! - 9],
        ].map(([one, level]) => [one, from(level!, { built: level! + 1 })])
      ),
    },
    slots: LONG,
  };

  test("a grown account in one Run: 12 levels paid at first, and nine more of each of the five", async () => {
    const run = sim(GROWN, { cogs: true, trimmed: 6 });
    const started = run.deps.now();
    let mostEmpty = 0;
    const { click } = run.deps.game;
    run.deps.game.click = async (point) => {
      await click(point);
      const empty = run.state.slots.slice(0, 6).filter((one) => one === -1);
      mostEmpty = Math.max(mostEmpty, empty.length);
    };
    await runBuildings(run.deps);
    for (const building of FIVE) {
      expect(run.state.towers[building]).toMatchObject({
        level: top,
        built: top,
      });
      expect(paysOf(run.state.did, building)).toHaveLength(10);
    }
    for (const building of UNPAID) {
      expect(paysOf(run.state.did, building)).toHaveLength(1);
    }
    // All 6 Build slots that the Save proves, and nothing quick in them.
    expect(run.state.slots.slice(0, 6)).not.toContain(-1);
    expect(run.state.slots.some((one) => FIVE.includes(one))).toBe(false);
    // One for the quick ones, or for the Building that moves.
    expect(mostEmpty).toBeLessThanOrEqual(2);
    expect(run.deps.now() - started).toBeLessThan(3 * 60_000);
    expect(run.logs.join("\n")).not.toContain("left for the next Run");
  });

  test("a Run that fails among the quick ones leaves one Trimmed slot empty", async () => {
    let pays = 0;
    const run = sim(GROWN, {
      cogs: true,
      trimmed: 6,
      shownPrice: (_, asks) => asks + Number(pays > 15),
      onClick: (_, { did }) => {
        pays = did.filter((one) => one.startsWith("pay")).length;
      },
    });
    expect(await failure(runBuildings(run.deps))).toContain("its panel asks");
    expect(
      run.state.slots.slice(0, 6).filter((one) => one === -1)
    ).toHaveLength(1);
  });

  test("a stop while it waits ends it with no more input", async () => {
    const run = sim(QUICK, { cogs: true, builds: SLOWER });
    const { wait } = run.deps;
    let clicks = 0;
    run.deps.wait = async (ms) => {
      if (run.logs.at(-1)?.includes("into Build slot")) {
        clicks = run.state.clicks.length;
        throw new OperationCancelledError();
      }
      await wait(ms);
    };
    expect(await failure(runBuildings(run.deps))).toBe(
      "Operation was cancelled"
    );
    expect(run.state.clicks).toHaveLength(clicks);
  });
});

describe("the daily gift bar", () => {
  const towers = { [ROLLER]: {}, [VOIDINATOR]: {}, [ELDER]: {} };

  test("lies on Build slot 1: what is in it is found without a click there", async () => {
    const account = { towers, slots: [VOIDINATOR, ELDER] };
    const free = sim(account);
    await runBuildings(free.deps);
    const run = sim(account, { giftBar: true });
    await runBuildings(run.deps);
    expect(run.state.clicks).not.toContain("gift");
    expect(run.state.clicks).not.toContain("slot 0");
    expect(run.state.did).toEqual(free.state.did);
    expect(run.state.did.length).toBeGreaterThan(0);
  });

  test("the same when the Save has another one there", async () => {
    const run = sim(
      { towers, slots: [VOIDINATOR, ELDER] },
      { giftBar: true },
      {
        towers,
        slots: [ROLLER, ELDER],
      }
    );
    await runBuildings(run.deps);
    expect(run.state.clicks).not.toContain("gift");
    expect(run.state.slots[0]).toBe(ROLLER);
  });

  test("ends the job, and says what to do, when that is not found", async () => {
    const run = sim({ towers, slots: [VOIDINATOR] }, { giftBar: true });
    // A Building at its highest level that somebody left in there.
    run.state.slots[0] = 0;
    expect(await failure(runBuildings(run.deps))).toMatch(
      /^see what is in Build slot 1: the daily gift bar .* Claim it/
    );
    expect(run.state.clicks).not.toContain("gift");
    expect(run.state.did).toEqual([]);
    expect(run.state.at).toBe("world");
  });
});
