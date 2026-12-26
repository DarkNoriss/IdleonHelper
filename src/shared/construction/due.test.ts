import { describe, expect, it } from "bun:test";
import {
  ALL_JOBS,
  comingUp,
  type ConstructionJob,
  type DuePlan,
  decideDue,
  dueSave,
  type NextRunInput,
  nextRun,
} from "./due";
import { type SavedCog, sampleConstruction } from "./testing/sample";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const RECEIVED = 1_800_000_000_000;

const list = (length: number, values: Record<number, unknown>) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

/** The level each Building here is at: far below its highest. */
const LEVEL = 5;
/** Boulder Roller, Frozone Malone and Voidinator. */
const [ROLLER, MALONE, VOIDINATOR] = [11, 12, 17];
/** What the level after 5 of Boulder Roller takes: 700 x 1.276^5. */
const ROLLER_NEED = 700 * 1.276 ** 5;

const tower = ({
  slots = [ROLLER, MALONE],
  full = [],
  unpaid = [],
  progress = {},
  others = LEVEL,
  ultis = 0,
}: {
  slots?: unknown[];
  full?: number[];
  unpaid?: number[];
  progress?: Record<number, unknown>;
  others?: unknown;
  ultis?: unknown;
} = {}) => {
  const levels = list(27, {}).map(() => others);
  return {
    Tower: JSON.stringify([
      ...levels,
      ...levels.map((level, i) => (unpaid.includes(i) ? LEVEL + 1 : level)),
      ...Array.from({ length: 8 }, (_, i) => slots[i] ?? -1),
      0,
      0,
      0,
      ultis,
      ...Array.from({ length: 27 }, (_, i) =>
        full.includes(i) ? 1e30 : (progress[i] ?? 0)
      ),
    ]),
  };
};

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

/** Only the two Build slots every account has. */
const TWO_SLOTS = {
  GemItemsPurchased: JSON.stringify(list(200, {})),
  TaskZZ2: JSON.stringify(list(10, {}).map(() => list(10, {}))),
};
/** No Trimmed slot is proven, and lab jewel 3 may give one. */
const NONE_PROVEN = {
  Atoms: JSON.stringify(list(15, {})),
  Spelunk: JSON.stringify(list(30, {}).map(() => list(40, {}))),
  Holes: JSON.stringify(list(30, {}).map(() => list(80, {}))),
  Lab: "",
};

const cogs = (own: Record<number, SavedCog>) => ({
  CogO: JSON.stringify(
    Array.from({ length: 252 }, (_, place) => own[place]?.name ?? "Blank")
  ),
  CogM: JSON.stringify(own),
});
/** One Cog that gives 100 build rate and 100 Flaggy rate an hour. */
const ONE_COG = cogs({ 40: { name: "Cog0A00", a: 100, c: 100 } });
const locked = (filled: Record<number, unknown>, flags: unknown[] = []) => ({
  FlagU: JSON.stringify(
    Array.from({ length: 252 }, (_, slot) => filled[slot] ?? -11)
  ),
  FlagP: JSON.stringify([0, 1, 2, 3].map((i) => flags[i] ?? -1)),
});
const optLacc = (values: Record<number, unknown>) => ({
  OptLacc: JSON.stringify(list(600, { 311: "_", ...values })),
});

/** Nothing is due: two Buildings level, every Cog slot is open, the day's
 *  Jewel Cogs are taken and no Cog waits. */
const QUIET = {
  ...PLENTY,
  ...TWO_SLOTS,
  ...tower(),
  ...ONE_COG,
  ...locked({}),
  ...optLacc({ 414: 5 }),
};

const saveOf = (
  data: Record<string, unknown> = {},
  { seen, receivedAt = RECEIVED }: { seen?: number; receivedAt?: number } = {}
) =>
  dueSave(sampleConstruction({ ...QUIET, ...data }), receivedAt, {
    trimmedSlots: seen,
  });

const GOOD: DuePlan = { drags: 0, gain: 0, used: [], hours: new Map() };

type Options = {
  plan?: DuePlan;
  now?: number;
  seen?: number;
  switches?: Partial<Record<ConstructionJob, boolean>>;
};
const decide = (
  data: Record<string, unknown> = {},
  { plan = GOOD, now = RECEIVED, seen, switches }: Options = {}
) =>
  decideDue({
    save: saveOf(data, { seen }),
    plan,
    now,
    switches: { ...ALL_JOBS, ...switches },
  });

describe("with nothing to do", () => {
  it("no job is due, and each says why", () => {
    expect(decide({}, { seen: 1 })).toEqual({
      buildings: { due: false, why: [{ kind: "levelling" }] },
      flags: { due: false, why: [{ kind: "allOpen" }] },
      trash: { due: false, why: [{ kind: "noSurplus" }] },
      board: { due: false, why: [{ kind: "goodBoard" }] },
      collect: {
        due: false,
        why: [{ kind: "noJewelLeft" }, { kind: "nothingWaits" }],
      },
    });
  });
});

describe("the Buildings", () => {
  const buildings = (data: Record<string, unknown>, options?: Options) =>
    decide(data, options).buildings;

  it("are due with a Full Building in a Trimmed slot", () => {
    expect(buildings(tower({ full: [ROLLER] }), { seen: 1 })).toEqual({
      due: true,
      why: [{ kind: "full", buildings: [ROLLER], byNow: false }],
    });
  });

  it("are not for one in another Build slot beside a Trimmed one", () => {
    expect(buildings(tower({ full: [MALONE] }), { seen: 1 })).toEqual({
      due: false,
      why: [{ kind: "fullNotTrimmed", buildings: [MALONE] }],
    });
  });

  it("are for one in any Build slot with no Trimmed slot", () => {
    expect(buildings(tower({ full: [MALONE] }), { seen: 0 })).toEqual({
      due: true,
      why: [{ kind: "full", buildings: [MALONE], byNow: false }],
    });
  });

  it("cannot be told where the Save does not prove whether the slot is Trimmed", () => {
    const young = { ...NONE_PROVEN, ...tower({ full: [MALONE] }) };
    expect(buildings(young)).toEqual({
      due: null,
      why: [{ kind: "trimmedUnknown", buildings: [MALONE] }],
    });
    // The first one is Trimmed, or none is: it counts both ways.
    expect(
      buildings({ ...NONE_PROVEN, ...tower({ full: [ROLLER] }) })
    ).toMatchObject({ due: true });
  });

  it("are due with an Unpaid level only when its salts are there", () => {
    const unpaid = tower({ unpaid: [VOIDINATOR] });
    expect(buildings(unpaid, { seen: 1 })).toEqual({
      due: true,
      why: [{ kind: "payable", buildings: [VOIDINATOR] }],
    });
    expect(
      buildings({ ...unpaid, ...salts([9, 9, 9, 9, 9, 0]) }, { seen: 1 })
    ).toEqual({
      due: false,
      why: [{ kind: "saltsMissing", buildings: [VOIDINATOR] }],
    });
    expect(buildings({ ...unpaid, ChestOrder: "" }, { seen: 1 })).toEqual({
      due: null,
      why: [{ kind: "saltsUnknown", buildings: [VOIDINATOR] }],
    });
  });

  it("are due with an empty Build slot a Building should have", () => {
    expect(buildings(tower({ slots: [ROLLER] }), { seen: 1 })).toEqual({
      due: true,
      why: [{ kind: "emptySlots", count: 1 }],
    });
  });

  it("are not due with every Building at its highest level", () => {
    expect(buildings(tower({ slots: [], others: 5000 }), { seen: 1 })).toEqual({
      due: false,
      why: [{ kind: "allHighest" }],
    });
  });

  it("cannot be told while a level or a Build slot does not read", () => {
    expect(
      buildings(tower({ others: "x", slots: [] }), { seen: 1 })
    ).toMatchObject({ due: null });
    expect(buildings(tower({ slots: [ROLLER, "x"] }), { seen: 1 })).toEqual({
      due: null,
      why: [{ kind: "buildSlotsUnread" }],
    });
  });

  it("are due when one is full by now, while a newer Save is on its way", () => {
    // 10 left at 100 an hour, not faster in a slot that is not Trimmed: 6 minutes
    const soon = tower({ progress: { [ROLLER]: ROLLER_NEED - 10 } });
    const at = (minutes: number) =>
      buildings(soon, { seen: 0, now: RECEIVED + minutes * MINUTE });
    expect(at(5)).toEqual({ due: false, why: [{ kind: "levelling" }] });
    expect(at(7)).toEqual({
      due: true,
      why: [{ kind: "full", buildings: [ROLLER], byNow: true }],
    });
  });

  it("wait for a newer Save when that is long overdue", () => {
    // 100 left: an hour. What comes in while the game is closed is unknown.
    const later = tower({ progress: { [ROLLER]: ROLLER_NEED - 100 } });
    expect(buildings(later, { seen: 0, now: RECEIVED + 2 * HOUR })).toEqual({
      due: null,
      why: [{ kind: "maybeFull" }],
    });
  });
});

describe("the Flags", () => {
  const flags = (data: Record<string, unknown>, options?: Options) =>
    decide(data, options).flags;

  // Slot 5 costs 31,250 and slot 4 100,000.
  it("are due with a full one", () => {
    expect(flags(locked({ 5: 40_000 }, [5]))).toEqual({
      due: true,
      why: [{ kind: "flagsFull", count: 1, byNow: false }],
    });
    expect(
      flags(locked({ 5: 31_245 }, [5]), { now: RECEIVED + 4 * MINUTE })
    ).toEqual({
      due: true,
      why: [{ kind: "flagsFull", count: 1, byNow: true }],
    });
  });

  it("are due with one that stands nowhere, if a place waits for it", () => {
    expect(flags(locked({ 4: 0, 5: 0 }, [5]))).toEqual({
      due: true,
      why: [{ kind: "flagsNotPlaced", count: 1 }],
    });
    expect(flags(locked({ 5: 0 }, [5]))).toEqual({
      due: false,
      why: [{ kind: "filling" }],
    });
  });

  it("have nothing to do in Side columns that are locked", () => {
    const research = { Research: JSON.stringify([list(240, {})]) };
    expect(flags({ ...locked({ 96: 0 }), ...research })).toEqual({
      due: false,
      why: [{ kind: "sideColumnsLocked" }],
    });
    expect(flags({ ...locked({ 96: 0 }), Research: "" })).toEqual({
      due: null,
      why: [{ kind: "sideColumnsUnknown" }],
    });
  });

  it("cannot be told while a lock or a Flag does not read", () => {
    expect(flags(locked({ 5: "x" }))).toEqual({
      due: null,
      why: [{ kind: "locksUnread", count: 1 }],
    });
    expect(flags(locked({ 5: 0 }, ["x", 5]))).toEqual({
      due: null,
      why: [{ kind: "flagsUnread", count: 1 }],
    });
  });
});

describe("trash", () => {
  const same = { name: "Cog3A00", d: 100 };
  const surplus = cogs(
    Object.fromEntries(
      [...Array.from({ length: 96 }, (_, place) => place), 108, 109].map(
        (place) => [place, same]
      )
    )
  );
  const trash = (plan: DuePlan) => decide(surplus, { plan }).trash;

  it("is due with a Surplus Cog that the plan does not use", () => {
    expect(trash(GOOD)).toEqual({
      due: true,
      why: [{ kind: "surplus", count: 2 }],
    });
    expect(trash({ ...GOOD, used: [109] })).toMatchObject({
      why: [{ count: 1 }],
    });
    expect(trash({ ...GOOD, used: [108, 109] })).toMatchObject({ due: false });
  });

  it("waits for the plan, but not with nothing to trash", () => {
    expect(trash("pending")).toEqual({
      due: null,
      why: [{ kind: "planning" }],
    });
    expect(trash("failed")).toEqual({ due: null, why: [{ kind: "noPlan" }] });
    expect(decide({}, { plan: "pending" }).trash).toMatchObject({ due: false });
  });
});

describe("the Cog board", () => {
  const board = (plan: DuePlan) => decide({}, { plan }).board;

  it("is due from 1% gain on", () => {
    expect(board({ ...GOOD, drags: 3, gain: 0.01 })).toEqual({
      due: true,
      why: [{ kind: "betterBoard", drags: 3, gain: 0.01 }],
    });
    expect(board({ ...GOOD, drags: 3, gain: 0.0099 })).toMatchObject({
      due: false,
    });
  });

  it("waits for the plan", () => {
    expect(board("pending")).toEqual({
      due: null,
      why: [{ kind: "planning" }],
    });
  });
});

describe("collecting", () => {
  // 6 Ulti Cogs wait from 31,250,000 on (the doc's prices).
  const SIX = 31_250_000;
  /** This many of the 120 Spare places hold a Cog without a boost, each one
   *  better than the next, so that none matters to these tests. */
  const taken = (number: number) =>
    cogs(
      Object.fromEntries(
        Array.from({ length: number }, (_, i) => [
          227 - i,
          { name: "Cog0A00", a: 1 },
        ])
      )
    );
  const collect = (data: Record<string, unknown>) => decide(data).collect;

  it("is due with Jewel Cogs that can be taken", () => {
    const day = { ...taken(110), ...optLacc({ 414: 2 }) };
    expect(collect({ ...day, ...tower({ ultis: SIX }) })).toEqual({
      due: true,
      why: [{ kind: "jewelCogs", count: 3 }],
    });
    expect(collect({ ...day, ...tower({ ultis: SIX - 1 }) })).toEqual({
      due: false,
      why: [{ kind: "tooFewUltis" }, { kind: "littleRoom", room: 2 }],
    });
    expect(
      collect({ ...day, ...taken(120), ...tower({ ultis: SIX }) })
    ).toEqual({
      due: false,
      why: [{ kind: "noFreePlace" }, { kind: "littleRoom", room: 0 }],
    });
  });

  it("is due with 10 free Spare places above the 8 kept free", () => {
    const wait = tower({ ultis: SIX });
    expect(collect({ ...taken(102), ...wait })).toEqual({
      due: true,
      why: [{ kind: "room", count: 10 }],
    });
    expect(collect({ ...taken(103), ...wait })).toMatchObject({
      due: false,
      why: [{ kind: "noJewelLeft" }, { kind: "littleRoom", room: 9 }],
    });
  });

  it("of Jewel Cogs alone does not count the room for others", () => {
    const save = (jewels: number) =>
      saveOf({
        ...taken(20),
        ...tower({ ultis: SIX }),
        ...optLacc({ 414: jewels }),
      });
    const only = (jewels: number) =>
      decideDue({
        save: save(jewels),
        plan: GOOD,
        now: RECEIVED,
        jewelCogsOnly: true,
      }).collect;
    expect(only(2)).toEqual({
      due: true,
      why: [{ kind: "jewelCogs", count: 3 }],
    });
    expect(only(5)).toEqual({ due: false, why: [{ kind: "noJewelLeft" }] });
  });

  it("is the hunt's while one is on, as trash and the Cog board are", () => {
    const save = saveOf({
      ...taken(20),
      ...tower({ ultis: SIX, full: [ROLLER] }),
      ...optLacc({ 414: 2 }),
    });
    const verdicts = decideDue({
      save,
      plan: { ...GOOD, drags: 3, gain: 0.5 },
      now: RECEIVED,
      isHunting: true,
    });
    const hunting = { due: false, why: [{ kind: "hunting" }] };
    expect(verdicts).toMatchObject({
      trash: hunting,
      board: hunting,
      collect: hunting,
    });
    expect(verdicts.buildings.due).toBe(true);
  });

  it("cannot be told from numbers the Save does not hold", () => {
    expect(collect({ ...taken(110), ...tower({ ultis: "x" }) })).toMatchObject({
      due: false,
    });
    expect(
      collect({
        ...taken(110),
        ...tower({ ultis: "x" }),
        ...optLacc({ 414: 2 }),
      })
    ).toEqual({ due: null, why: [{ kind: "jewelCogsUnknown" }] });
    expect(collect({ ...taken(20), ...tower({ ultis: "x" }) })).toEqual({
      due: null,
      why: [{ kind: "waitingUnknown" }],
    });
    expect(
      collect({ ...taken(20), ...tower({ ultis: SIX }), Sushi: "" })
    ).toEqual({ due: null, why: [{ kind: "keptFreeUnknown" }] });
  });
});

describe("a job that is not Construction Auto's to do", () => {
  it("is never due when it is switched off", () => {
    const verdicts = decide(
      { ...tower({ full: [ROLLER] }), ...locked({ 5: 40_000 }, [5]) },
      { seen: 1, switches: { buildings: false } }
    );
    expect(verdicts.buildings).toEqual({ due: false, why: [{ kind: "off" }] });
    expect(verdicts.flags).toMatchObject({ due: true });
  });

  it("is not due while Construction is locked, nor known while that is not", () => {
    const save = sampleConstruction(tower({ full: [ROLLER] }));
    const all = (open: boolean | null) =>
      Object.values(
        decideDue({
          save: dueSave({ ...save, open }, RECEIVED),
          plan: GOOD,
          now: RECEIVED,
        })
      );
    expect(all(false)).toEqual(
      Array(5).fill({ due: false, why: [{ kind: "locked" }] })
    );
    expect(all(null)).toEqual(
      Array(5).fill({ due: null, why: [{ kind: "openUnknown" }] })
    );
  });
});

describe("what comes later", () => {
  // 100 left is an hour, 300 are three.
  const data = {
    ...tower({
      progress: { [ROLLER]: ROLLER_NEED - 300 },
    }),
    ...locked({ 5: 31_050 }, [5]),
  };
  const later = (plan: DuePlan, now = RECEIVED, own = {}) =>
    comingUp({
      save: {
        ...saveOf({ ...data, ...own }, { seen: 0 }),
        resetAt: RECEIVED + HOUR,
      },
      plan,
      now,
    });

  it("is the reset, the next Building and the next Cog slot, soonest first", () => {
    expect(later(GOOD)).toEqual([
      { kind: "reset", at: RECEIVED + HOUR },
      {
        kind: "cogSlot",
        place: 5,
        at: RECEIVED + 2 * HOUR,
        atMost: false,
        planned: false,
      },
      {
        kind: "building",
        building: ROLLER,
        at: expect.closeTo(RECEIVED + 3 * HOUR, -1),
        atMost: false,
      },
    ]);
  });

  it("leaves out what hangs on the plan until it is there", () => {
    const kinds = (plan: DuePlan) => later(plan).map(({ kind }) => kind);
    expect(kinds("pending")).toEqual(["reset", "building"]);
    expect(kinds("failed")).toEqual(["reset", "cogSlot", "building"]);
    expect(
      later({ ...GOOD, drags: 2, gain: 0.5, hours: new Map([[5, 0.5]]) })[0]
    ).toMatchObject({
      kind: "cogSlot",
      at: RECEIVED + HOUR / 2,
      planned: true,
    });
  });

  it("leaves out what is past, but for the reset", () => {
    // Frozone Malone, 150 hours from full, is the next one then.
    expect(later(GOOD, RECEIVED + 9 * HOUR)).toMatchObject([
      { kind: "reset", at: RECEIVED + HOUR },
      { kind: "building", building: MALONE },
    ]);
  });

  it("leaves out a Build slot that may not be Trimmed", () => {
    const save = saveOf({
      ...NONE_PROVEN,
      ...tower({ slots: [-1, MALONE] }),
    });
    expect(
      comingUp({ save, plan: GOOD, now: RECEIVED }).map(({ kind }) => kind)
    ).not.toContain("building");
  });

  it("is empty when the Save's age is not known", () => {
    const save = dueSave(sampleConstruction({ ...QUIET, ...data }), null);
    expect(comingUp({ save, plan: GOOD, now: RECEIVED })).toEqual([]);
  });
});

describe("the next Run", () => {
  const NOW = RECEIVED;
  const next = (input: Partial<NextRunInput> = {}, data = {}) =>
    nextRun({
      save: saveOf(data, { seen: 0 }),
      plan: GOOD,
      now: NOW,
      found: "due",
      lastCycleAt: NOW,
      ...input,
    });
  /** Slot 5 opens this many hours after the Save. */
  const opensIn = (hours: number) => locked({ 5: 31_250 - 100 * hours }, [5]);

  it("comes 4 hours after the last Construction Cycle", () => {
    expect(next()).toEqual({
      at: NOW + 4 * HOUR,
      jobs: "all",
      why: "regular",
    });
    expect(next({ lastCycleAt: NOW - HOUR })).toMatchObject({
      at: NOW + 3 * HOUR,
    });
    // due, and never played or overdue
    expect(next({ lastCycleAt: null })).toMatchObject({ at: NOW });
    expect(next({ lastCycleAt: NOW - 9 * HOUR })).toMatchObject({ at: NOW });
  });

  it("comes when a Flag is full before that, an hour after the Cycle at least", () => {
    expect(next({}, opensIn(2))).toEqual({
      at: NOW + 2 * HOUR,
      jobs: "all",
      why: "flag",
    });
    expect(next({}, opensIn(0.5))).toMatchObject({ at: NOW + HOUR });
    expect(next({}, opensIn(5))).toMatchObject({ why: "regular" });
  });

  it("comes when a Building in a Trimmed slot is full before that", () => {
    const filling = tower({ progress: { [ROLLER]: ROLLER_NEED - 200 } });
    expect(next({}, filling)).toEqual({
      at: expect.closeTo(NOW + 2 * HOUR, -1),
      jobs: "all",
      why: "building",
    });
    expect(
      nextRun({
        save: saveOf(
          tower({
            slots: [-1, MALONE],
            progress: { [MALONE]: 5000 * 1.246 ** 5 - 200 },
          }),
          { seen: 1 }
        ),
        plan: GOOD,
        now: NOW,
        found: "due",
        lastCycleAt: NOW,
      }).why
    ).not.toBe("building");
  });

  it("does not come sooner for a job that is off or locked", () => {
    const switches = { ...ALL_JOBS, flags: false };
    expect(next({ switches }, opensIn(2))).toMatchObject({ why: "regular" });
    const save = { ...saveOf(opensIn(2)), open: false };
    expect(next({ save })).toMatchObject({ why: "regular" });
  });

  it("looks again in an hour when nothing was due", () => {
    const found = "nothing" as const;
    expect(next({ found, lastCycleAt: null })).toEqual({
      at: NOW + HOUR,
      jobs: "all",
      why: "look",
    });
    expect(next({ found, lastCycleAt: NOW - 4 * HOUR }, opensIn(0.5))).toEqual({
      at: NOW + HOUR / 2,
      jobs: "all",
      why: "flag",
    });
  });

  it("comes for the board alone 6 minutes after the last drag", () => {
    expect(next({ boardWaitsSince: NOW - MINUTE })).toEqual({
      at: NOW + 5 * MINUTE,
      jobs: ["board"],
      why: "newerSave",
    });
    // no newer Save by then: not at once, over and over
    expect(next({ boardWaitsSince: NOW - 9 * MINUTE })).toMatchObject({
      at: NOW + MINUTE,
    });
  });

  it("comes for the failed jobs alone after their wait", () => {
    const failed = { jobs: ["flags", "trash"] as const, waitMinutes: 10 };
    expect(next({ failed })).toEqual({
      at: NOW + 10 * MINUTE,
      jobs: ["flags", "trash"],
      why: "failed",
    });
    expect(
      next({ failed, switches: { ...ALL_JOBS, flags: false, trash: false } })
    ).toMatchObject({ why: "regular" });
  });

  it("waits only for the game after Frozen Frames", () => {
    expect(
      next({
        frozenMinutes: 2,
        failed: { jobs: ["flags"], waitMinutes: 5 },
        lastCycleAt: null,
      })
    ).toEqual({ at: NOW + 2 * MINUTE, jobs: "all", why: "frozen" });
  });
});
