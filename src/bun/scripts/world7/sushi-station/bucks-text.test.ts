import { describe, expect, test } from "bun:test";
import type { TextPlace, TextRead } from "../../../game/game";
import { bucksAtLeast, bucksOfText } from "./bucks-text";

/** A read of `text`, each character its own place. */
const readOf = (text: string): TextRead => ({
  text,
  places: [...text].map(
    (c, i): TextPlace => ({
      x: 850 + 15 * i,
      width: 14,
      text: c === "?" ? null : c,
      nearest: c,
      best: 0,
      nextBest: 9,
    })
  ),
});

describe("the bucks line's number (ADR 0047)", () => {
  test("three significant digits: its step the third digit's place", () => {
    const shown = bucksOfText(readOf("2.16e35"))!;
    expect(shown.bucks / 2.16e35).toBeCloseTo(1, 12);
    expect(shown.step / 1e33).toBeCloseTo(1, 12);
    expect(shown.text).toBe("2.16e35");
    expect(bucksAtLeast(shown) / 2.15e35).toBeCloseTo(1, 12);
  });

  test("trailing zeros dropped: the step is still the third digit's place (guess)", () => {
    expect(bucksOfText(readOf("9.3e34"))!.step / 1e32).toBeCloseTo(1, 12);
    const bare = bucksOfText(readOf("3e34"))!;
    expect(bare.bucks / 3e34).toBeCloseTo(1, 12);
    expect(bare.step / 1e32).toBeCloseTo(1, 12);
  });

  test("a missing glyph, a cut-off line or another format does not read", () => {
    expect(bucksOfText(readOf("2.1?e35"))).toBeNull();
    expect(bucksOfText(readOf("3e?"))).toBeNull();
    expect(bucksOfText(readOf("4e35"))?.bucks).toBe(4e35);
    expect(bucksOfText(readOf("e35"))).toBeNull();
    expect(bucksOfText(readOf("2.16"))).toBeNull();
    expect(bucksOfText(readOf("750"))).toBeNull();
    expect(bucksOfText({ text: "", places: [] })).toBeNull();
  });

  test("the least bucks shown is never below 0", () => {
    expect(bucksAtLeast({ bucks: 0, step: 1, text: "0e0" })).toBe(0);
  });
});
