// What the rows say by a Save (#674). That they agree with the pages is held in
// src/mainview/app/pages/due-list-agrees.test.ts.
import { describe, expect, test } from "bun:test";
import { parseResearch } from "../../parsers/research";
import { parseWhereabouts } from "../../parsers/whereabouts";
import { ALL_JOBS, settle } from "../../shared/research/due";
import { savedResearch } from "../../shared/research/due-now";
import type { RawJson } from "../../types/raw-json";
import { composeEntry } from "./compose";
import type { DueRow } from "./entry";
import { DUE_TABLE } from "./table";
import {
  autoOn,
  CONSTRUCTION,
  listRequest,
  RECEIVED,
  RESEARCH,
  saveText,
  stateWith,
  SUSHI,
  TO_RESET,
} from "./testing/facts";
import { makePlan, workOutDueList } from "./work-out";

const HOUR = 3_600_000;
const RESET = RECEIVED + TO_RESET * 1000;

const rowOf = (id: string): DueRow => DUE_TABLE.find((row) => row.id === id)!;
const tell = (id: string, given: Parameters<typeof listRequest>[0] = {}) =>
  workOutDueList(listRequest(given), [rowOf(id)])[0]!;
const states = (...args: Parameters<typeof tell>) =>
  tell(...args).told!.parts.map(({ state }) => state);

describe("the Sushi Station's step", () => {
  test("is due once after each daily reset", () => {
    expect(states("sushi")).toEqual(["due"]);
    const done = (at: number) => ({ lastDoneAt: { [SUSHI]: at } });
    expect(states("sushi", done(RECEIVED - HOUR))).toEqual(["not due"]);
    // The last reset was 19 hours before the Save.
    expect(states("sushi", done(RECEIVED - 20 * HOUR))).toEqual(["due"]);
    expect(tell("sushi", done(RECEIVED)).told!.next[0]!.at).toBe(RESET);
  });

  test("is not known after the reset without a newer Save", () => {
    expect(
      states("sushi", { now: RESET, lastDoneAt: { [SUSHI]: RECEIVED } })
    ).toEqual(["not known"]);
  });

  test("is not told of a Save without a Sushi Station", () => {
    expect(
      tell("sushi", { text: saveText({ Sushi: undefined }) }).told
    ).toBeNull();
  });
});

describe("Observations that the last Run found nothing to do for", () => {
  const save = JSON.parse(saveText()) as RawJson;
  const seen = savedResearch(
    parseResearch(save)!,
    parseWhereabouts(save),
    RECEIVED
  );
  /** The entry with the last daily plan made `planAge` before the Save. */
  const entryAt = (now: number, planAge: number) => {
    const observations = settle("observations", {
      found: "nothing",
      save: { ...seen, shapes: seen.shapePlaces },
      plan: { at: RECEIVED - planAge } as never,
      now: RECEIVED,
    });
    const researchAuto = {
      lastRuns: {
        character: seen.saved!.character,
        plan: null,
        outOfView: [],
        settled: { observations },
      },
    } as never;
    const only = { ...ALL_JOBS, buy: false, lenses: false, shapes: false };
    const raw = tell("research", {
      now,
      state: stateWith({ researchAuto }),
      autos: { [RESEARCH]: autoOn(only) },
    });
    return composeEntry(rowOf("research"), raw, {
      receivedAt: RECEIVED,
      builtAt: RECEIVED,
      askedAt: now,
      now,
      ends: [],
    }).entry;
  };

  test("wait for the daily reset at the latest, which brings new rolls", () => {
    expect(entryAt(RECEIVED + HOUR, 0)).toMatchObject({
      state: "not due",
      next: { at: RESET, what: "new Observation rolls, at the daily reset" },
    });
    // The next daily plan, when that is sooner.
    expect(entryAt(RECEIVED + HOUR, 22 * HOUR)).toMatchObject({
      state: "not due",
      next: { at: RECEIVED + 2 * HOUR },
    });
  });

  test("are not known after the reset without a newer Save", () => {
    expect(entryAt(RESET, 0)).toMatchObject({
      state: "not known",
      next: null,
    });
  });
});

test("an Auto's switches count, also while it is off", () => {
  const settings = { switches: { flags: false } };
  const auto = { ...autoOn(settings), isOn: false };
  const part = tell("flags", { autos: { [CONSTRUCTION]: auto } }).told!
    .parts[0]!;
  expect(part).toMatchObject({ state: "not due", isOff: true });
});

const planned = (key: string | null): DueRow => ({
  ...rowOf("sushi"),
  plan: { key: () => key, make: () => "made" },
  due: ({ plan }) => ({
    parts: [{ label: "x", does: ["x"], state: "due", why: `${plan}` }],
    next: [],
  }),
});
const why = (key: string | null, plans = {}) => {
  const [raw] = workOutDueList(listRequest({ plans }), [planned(key)]);
  return [raw!.told!.parts[0]!.why, raw!.lacksPlan];
};

test("a row gets its own plan, and says which one it lacks", () => {
  expect(why("a")).toEqual(["pending", "a"]);
  expect(why("a", { sushi: { key: "a", answer: "made" } })).toEqual([
    "made",
    null,
  ]);
  // One made for other settings is none.
  expect(why("b", { sushi: { key: "a", answer: "made" } })).toEqual([
    "pending",
    "b",
  ]);
  expect(why(null)).toEqual(["failed", null]);
});

test("a plan comes with what it was made for, also when it cannot be made", () => {
  const { plans: _, ...facts } = listRequest();
  const ask = { ...facts, ask: "plan", entryId: "sushi" } as const;
  expect(makePlan(ask, [planned("a")])).toEqual({ key: "a", answer: "made" });
  const make = () => {
    throw new Error("no plan");
  };
  expect(
    makePlan(ask, [{ ...planned("a"), plan: { key: () => "a", make } }])
  ).toEqual({ key: "a", answer: "failed" });
  expect(() => makePlan(ask, [planned(null)])).toThrow("nothing to plan");
});

test("a row that fails leaves the others", () => {
  const broken: DueRow = {
    ...rowOf("flags"),
    due: () => {
      throw new Error("no such field");
    },
  };
  const [bad, good] = workOutDueList(listRequest(), [broken, rowOf("sushi")]);
  expect(bad).toMatchObject({ told: null, error: "no such field" });
  expect(good!.told).not.toBeNull();
});
