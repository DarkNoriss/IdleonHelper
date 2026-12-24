import { describe, expect, test } from "bun:test";
import { shownNumber } from "./shown-number";

describe("a number as Minehead writes it", () => {
  test.each([
    ["0", 0, 1],
    ["585,046", 585_046, 1],
    ["10,975,726", 10_975_726, 1],
    ["100M", 100e6, 1e6],
    ["1.23B", 1.23e9, 1e7],
    ["45.6T", 45.6e12, 1e11],
    ["7Q", 7e15, 1e13],
    ["12QQ", 12e18, 1e17],
    ["1.5e21", 1.5e21, 1e19],
  ])("%s", (text, value, step) => {
    const shown = shownNumber(text)!;
    expect(shown.value / (value || 1)).toBeCloseTo(value ? 1 : 0, 12);
    expect(shown.step / step).toBeCloseTo(1, 12);
  });

  test.each([
    "",
    "?",
    "58?,046",
    "5,04",
    "585046",
    ",046",
    "1,2345",
    "1.234B",
    "M",
    "1.2.3M",
  ])("%p is no number", (text) => {
    expect(shownNumber(text)).toBeNull();
  });
});
