import { describe, expect, test } from "bun:test";
import type { SushiStationData } from "@/types/sushi-station";
import {
  cookRateBudgetOf,
  validCookRateBudget,
  withCookRateBudget,
} from "./settings";

describe("the Cook rate budget (#267)", () => {
  test("a typed budget that is not a positive number is the default 120 Cooks an hour", () => {
    expect(validCookRateBudget(90)).toBe(90);
    expect(validCookRateBudget(0)).toBe(120);
    expect(validCookRateBudget(-5)).toBe(120);
    expect(validCookRateBudget(Number.NaN)).toBe(120);
    expect(validCookRateBudget(undefined)).toBe(120);
  });

  test("the settings give a budget only in the limited mode", () => {
    expect(cookRateBudgetOf({ cookRateBudget: 90 })).toBeNull();
    expect(
      cookRateBudgetOf({ limitGameWindow: true, cookRateBudget: 90 })
    ).toBe(90);
    expect(cookRateBudgetOf({ limitGameWindow: true, cookRateBudget: 0 })).toBe(
      120
    );
  });

  test("the station carries the settings' budget, whatever it held", () => {
    const station = { bucks: 7, cookRateBudget: 30 } as SushiStationData;
    expect(withCookRateBudget(station, {})).toEqual({
      ...station,
      cookRateBudget: null,
    });
    expect(
      withCookRateBudget(station, { limitGameWindow: true, cookRateBudget: 60 })
    ).toEqual({ ...station, cookRateBudget: 60 });
  });
});
