// The retry of the timed hold tests (#663, ADR 0043), without a clock: the
// measures are given.
import {
  afterEach,
  beforeEach,
  expect,
  spyOn,
  test,
  type Mock,
} from "bun:test";
import { steadyHold } from "./steady-hold";

let printed: Mock<typeof console.log>;
beforeEach(() => {
  printed = spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => printed.mockRestore());

const measures = (holds: number[]) => {
  let asked = 0;
  return {
    measure: () => Promise.resolve(holds[asked++]!),
    asked: () => asked,
  };
};

test("a hold under the bound is measured once", async () => {
  const given = measures([11, 12, 13]);
  expect(await steadyHold("hold", 50, given.measure)).toBe(11);
  expect(given.asked()).toBe(1);
});

test("a late tick in one measure is measured again, and the first under the bound counts", async () => {
  const given = measures([89.3, 54.7, 10.4]);
  expect(await steadyHold("hold", 50, given.measure)).toBe(10.4);
  expect(given.asked()).toBe(3);
});

test("a hold that is there in every measure fails, as the shortest of them", async () => {
  const given = measures([400, 380, 410, 5]);
  expect(await steadyHold("hold", 50, given.measure)).toBe(380);
  expect(given.asked()).toBe(3);
});

test("a hold at the bound is not under it", async () => {
  const given = measures([50, 50, 50]);
  expect(await steadyHold("hold", 50, given.measure)).toBe(50);
});

test("every try is printed next to the bound", async () => {
  await steadyHold("the stop", 50, measures([89.34, 10.4]).measure);
  expect(printed.mock.calls.map(([line]) => line)).toEqual([
    "the stop, try 1 of 3: 89.3 ms of 50 ms",
    "the stop, try 2 of 3: 10.4 ms of 50 ms",
  ]);
});
