import { expect, it } from "bun:test";
import { referenceWork } from "./calibration";

it("does the same work each time, and its swaps better the board", () => {
  const { start, end } = referenceWork(50_000);
  expect(end).toBeGreaterThan(start);
  expect(referenceWork(50_000)).toEqual({ start, end });
});
