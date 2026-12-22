import { describe, expect, test } from "bun:test";
import type { TextPlace, TextRead } from "../../../game/game";
import { fuelAtLeast, fuelOfText } from "./fuel-text";

/** A read of `text`, each character its own place, the last `lastWidth` wide. */
const readOf = (text: string, lastWidth = 11): TextRead => ({
  text,
  places: [...text].map((c, i): TextPlace => ({
    x: 812 + 7 * i,
    width: i === text.length - 1 ? lastWidth : 6,
    text: c === "?" ? null : c,
    nearest: c,
    best: 0,
    nextBest: 9,
  })),
});

describe("the fuel line's number (ADR 0041)", () => {
  test("a number with a point and B: billions, its step the last digit's place", () => {
    const shown = fuelOfText(readOf("Fuel:28.4B?"))!;
    expect(shown.fuel).toBeCloseTo(28.4e9, -3);
    expect(shown.step).toBeCloseTo(1e8, -3);
    expect(shown.text).toBe("28.4B");
    expect(fuelAtLeast(shown)).toBeCloseTo(28.3e9, -3);
  });

  test("a number with no point: its step is a whole unit", () => {
    const shown = fuelOfText(readOf("Fuel:39B?"))!;
    expect(shown.fuel).toBe(39e9);
    expect(shown.step).toBe(1e9);
  });

  test("three digits before the B, as a bigger cap shows (ADR 0052)", () => {
    const shown = fuelOfText(readOf("Fuel:288B?"))!;
    expect(shown.fuel).toBe(288e9);
    expect(shown.step).toBe(1e9);
  });

  test("a bare number reads as itself (guess: no unit under 1000)", () => {
    expect(fuelOfText(readOf("Fuel:20?"))).toEqual({
      fuel: 20,
      step: 1,
      text: "20",
    });
  });

  test("an unknown unit, a missing glyph or no flame after the number does not read", () => {
    // "750M" with no "M" glyph: a place no glyph matched before the flame.
    expect(fuelOfText(readOf("Fuel:750??"))).toBeNull();
    expect(fuelOfText(readOf("Fuel:28.?B?"))).toBeNull();
    expect(fuelOfText(readOf("?uel:28.4B?"))).toBeNull();
    // The last place is too narrow to be the flame.
    expect(fuelOfText(readOf("Fuel:28.4B?", 6))).toBeNull();
    expect(fuelOfText(readOf("Fuel:28.4B"))).toBeNull();
    expect(fuelOfText({ text: "", places: [] })).toBeNull();
  });

  test("the least fuel shown is never below 0", () => {
    expect(fuelAtLeast({ fuel: 0, step: 1, text: "0" })).toBe(0);
  });
});
