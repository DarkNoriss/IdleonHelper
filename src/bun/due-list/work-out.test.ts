// What the rows say by a Save (#674). That they agree with the pages is held in
// src/mainview/app/pages/due-list-agrees.test.ts.
import { expect, test } from "bun:test";
import type { DueRow } from "./entry";
import { DUE_TABLE } from "./table";
import { autoOn, CONSTRUCTION, listRequest } from "./testing/facts";
import { makePlan, workOutDueList } from "./work-out";

const rowOf = (id: string): DueRow => DUE_TABLE.find((row) => row.id === id)!;
const tell = (id: string, given: Parameters<typeof listRequest>[0] = {}) =>
  workOutDueList(listRequest(given), [rowOf(id)])[0]!;

test("an Auto's switches count, also while it is off", () => {
  const settings = { switches: { flags: false } };
  const auto = { ...autoOn(settings), isOn: false };
  const part = tell("flags", { autos: { [CONSTRUCTION]: auto } }).told!
    .parts[0]!;
  expect(part).toMatchObject({ state: "not due", isOff: true });
});

const planned = (key: string | null): DueRow => ({
  ...rowOf("minehead"),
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
  expect(why("a", { minehead: { key: "a", answer: "made" } })).toEqual([
    "made",
    null,
  ]);
  // One made for other settings is none.
  expect(why("b", { minehead: { key: "a", answer: "made" } })).toEqual([
    "pending",
    "b",
  ]);
  expect(why(null)).toEqual(["failed", null]);
});

test("a plan comes with what it was made for, also when it cannot be made", () => {
  const { plans: _, ...facts } = listRequest();
  const ask = { ...facts, ask: "plan", entryId: "minehead" } as const;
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
  const [bad, good] = workOutDueList(listRequest(), [
    broken,
    rowOf("minehead"),
  ]);
  expect(bad).toMatchObject({ told: null, error: "no such field" });
  expect(good!.told).not.toBeNull();
});
