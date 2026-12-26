import { describe, expect, it } from "bun:test";
import {
  ALCHEMY_PARTS,
  type AlchemyPart,
  type AlchemySwitches,
  dayNow,
  decideDue,
  type DueInput,
  isRunJob,
  jobNames,
  type Look,
  nextRun,
  partsOn,
  RUN_JOBS,
} from "./due";
import { ALCHEMY_DEFAULTS } from "./settings";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = 1_000 * HOUR;

/** Something to do in these parts only. */
const lookOf = (
  todo: readonly AlchemyPart[],
  edit: Partial<Look> = {}
): Look => ({
  parts: Object.fromEntries(
    ALCHEMY_PARTS.map((part) => [
      part,
      { state: todo.includes(part) ? "todo" : "nothing", why: "" },
    ])
  ) as Look["parts"],
  particles: todo.includes("particles")
    ? { left: 100, payable: 100 }
    : { left: 0, payable: 0 },
  sigilAt: null,
  ...edit,
});

const input = (
  todo: readonly AlchemyPart[],
  edit: Partial<DueInput> & { lookEdit?: Partial<Look> } = {}
): DueInput => {
  const { lookEdit, ...rest } = edit;
  return {
    now: NOW,
    look: lookOf(todo, lookEdit),
    on: ALCHEMY_PARTS,
    day: { reset: 1, fullAt: NOW - HOUR, ended: [] },
    resetAt: NOW + 10 * HOUR,
    failed: null,
    ...rest,
  };
};
const NEW_DAY = { reset: 1, fullAt: null, ended: [] };

describe("the switches", () => {
  it("all are on but the one that cannot be undone", () => {
    expect(ALCHEMY_DEFAULTS.switches).toEqual({
      posts: true,
      coins: true,
      prisma: false,
      particles: true,
      cauldrons: true,
      liquids: true,
      vials: true,
      bubbles: true,
    });
  });

  it("the parts keep their order: full Sigils, coins, then the characters", () => {
    const all = Object.fromEntries(
      Object.keys(ALCHEMY_DEFAULTS.switches).map((job) => [job, true])
    ) as AlchemySwitches;
    expect(partsOn(all)).toEqual([
      "sigils",
      "coins",
      "characters",
      "prisma",
      "particles",
      "cauldrons",
      "stored",
      "vials",
      "bubbles",
      "overflow",
    ]);
    expect(partsOn({ ...all, posts: false, liquids: false })).toEqual([
      "coins",
      "prisma",
      "particles",
      "cauldrons",
      "vials",
      "bubbles",
    ]);
  });
});

describe("what a Run can be asked for", () => {
  it("the switches, and the stored progress alone", () => {
    expect(Object.keys(RUN_JOBS)).toEqual([
      ...Object.keys(ALCHEMY_DEFAULTS.switches),
      "stored",
    ]);
    expect(RUN_JOBS.liquids).toEqual(["stored", "overflow"]);
    expect(RUN_JOBS.stored).toEqual(["stored"]);
    expect(isRunJob("overflow")).toBe(false);
    expect(isRunJob("toString")).toBe(false);
  });

  it("the names say exactly what was done", () => {
    expect(jobNames(["sigils", "characters", "bubbles"])).toEqual([
      "posts",
      "bubbles",
    ]);
    // A half of a job is not that job.
    expect(jobNames(["sigils"])).toEqual([]);
    expect(jobNames(["stored"])).toEqual(["stored"]);
    expect(jobNames(["overflow"])).toEqual([]);
    expect(jobNames(["stored", "overflow"])).toEqual(["liquids"]);
  });
});

describe("why an Alchemy Cycle comes", () => {
  it("not without anything to do", () => {
    expect(decideDue(input([]))).toBeNull();
    expect(decideDue(input([], { day: NEW_DAY }))).toBeNull();
  });

  it("the first of a day does everything that is on", () => {
    expect(decideDue(input(["stored"], { day: NEW_DAY }))).toEqual({
      cause: "newDay",
      parts: ALCHEMY_PARTS,
    });
  });

  it("once the reset is past, only a Save of the new day will do", () => {
    const over = { day: NEW_DAY, resetAt: NOW - 1 };
    expect(decideDue(input(["bubbles"], over))).toBeNull();
  });

  it("4 hours after the last one, for more than small things", () => {
    const later = { day: { ...NEW_DAY, fullAt: NOW - 4 * HOUR } };
    expect(decideDue(input(["bubbles"], later))?.cause).toBe("regular");
    expect(decideDue(input(["bubbles"]))).toBeNull();
    expect(decideDue(input(["stored", "characters"], later))).toBeNull();
  });

  it("Particle upgrades: a quarter of those left, with the small things", () => {
    const some = (payable: number) =>
      decideDue(
        input(["particles"], {
          lookEdit: { particles: { left: 100, payable } },
        })
      );
    expect(some(24)).toBeNull();
    expect(some(25)).toEqual({
      cause: "particles",
      parts: ["sigils", "characters", "particles", "stored"],
    });
  });

  it("any Particle upgrade in the last half hour before the reset", () => {
    const one = (minutes: number) =>
      decideDue(
        input(["particles"], {
          resetAt: NOW + minutes * MINUTE,
          lookEdit: { particles: { left: 100, payable: 1 } },
        })
      )?.cause;
    expect(one(31)).toBeUndefined();
    expect(one(30)).toBe("beforeReset");
  });

  it("a Sigil that is charged, with the small things only", () => {
    expect(decideDue(input([], { lookEdit: { sigilAt: NOW } }))).toEqual({
      cause: "sigil",
      parts: ["sigils", "characters", "stored"],
    });
    expect(decideDue(input([], { lookEdit: { sigilAt: NOW + 1 } }))).toBeNull();
  });

  it("what failed comes back alone, and keeps nothing else back", () => {
    const failed = { parts: ["vials"] as const, at: NOW };
    expect(decideDue(input(["vials"], { failed }))).toEqual({
      cause: "failed",
      parts: ["vials"],
    });
    const waits = { parts: ["vials"] as const, at: NOW + 1 };
    const later = { ...NEW_DAY, fullAt: NOW - 4 * HOUR };
    expect(
      decideDue(input(["vials"], { failed: waits, day: later }))
    ).toBeNull();
    expect(
      decideDue(input(["vials", "bubbles"], { failed: waits, day: later }))
        ?.cause
    ).toBe("regular");
  });

  it("a part that is switched off is no reason", () => {
    const on = ALCHEMY_PARTS.filter((part) => part !== "bubbles");
    expect(decideDue(input(["bubbles"], { on, day: NEW_DAY }))).toBeNull();
  });
});

describe("when it comes back", () => {
  const next = (
    todo: readonly AlchemyPart[],
    edit: Parameters<typeof input>[1] = {},
    lastCycleAt: number | null = NOW
  ) => {
    const { at, why } = nextRun({ ...input(todo, edit), lastCycleAt });
    return { minutes: (at - NOW) / MINUTE, why };
  };

  it("in an hour, to look again", () => {
    expect(next([])).toEqual({ minutes: 60, why: "look" });
  });

  it("at the reset, then every 5 minutes until a Save shows the new day", () => {
    const at = (minutes: number) =>
      next([], { resetAt: NOW + minutes * MINUTE });
    expect(at(40)).toEqual({ minutes: 40, why: "newDay" });
    expect(at(-1)).toEqual({ minutes: 5, why: "newDay" });
  });

  it("4 hours after the last full Cycle", () => {
    const day = { ...NEW_DAY, fullAt: NOW - 4 * HOUR + 30 * MINUTE };
    expect(next([], { day })).toEqual({ minutes: 30, why: "regular" });
  });

  it("before the reset, when Particle upgrades are left", () => {
    const edit = {
      resetAt: NOW + 50 * MINUTE,
      lookEdit: { particles: { left: 100, payable: 1 } },
    };
    expect(next(["particles"], edit)).toEqual({
      minutes: 20,
      why: "beforeReset",
    });
    expect(next([], { resetAt: NOW + 50 * MINUTE }).why).toBe("newDay");
  });

  it("when a Sigil is charged, but 15 minutes after the last Cycle", () => {
    const lookEdit = { sigilAt: NOW + 5 * MINUTE };
    expect(next([], { lookEdit })).toEqual({ minutes: 15, why: "sigil" });
    expect(next([], { lookEdit }, null)).toEqual({ minutes: 5, why: "sigil" });
  });

  it("for what failed without those 15 minutes", () => {
    const failed = { parts: ["vials"] as const, at: NOW + 5 * MINUTE };
    expect(next([], { failed })).toEqual({ minutes: 5, why: "failed" });
  });
});

it("a day lasts until a Save from after its reset, however far apart", () => {
  const day = { reset: 100 * HOUR, fullAt: 5, ended: ["vials"] as const };
  expect(dayNow(day, 100 * HOUR + 4000)).toBe(day);
  expect(dayNow(day, 76 * HOUR)).toBe(day);
  expect(dayNow(day, 124 * HOUR)).toEqual({
    reset: 124 * HOUR,
    fullAt: null,
    ended: [],
  });
});
