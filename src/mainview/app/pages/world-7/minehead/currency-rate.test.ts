// The Mine Currency per hour that two Saves show (#565).
import { describe, expect, it } from "bun:test";
import { UPGRADE } from "@/shared/minehead/tables";
import { accountWith } from "@/shared/minehead/testing/kits";
import {
  NO_CURRENCY_RATE,
  perHourNow,
  type SavedCurrency,
  watchCurrency,
} from "./currency-rate";

const MINUTE = 60;
const at = (
  minutes: number,
  mineCurrency: number | null,
  more: Partial<SavedCurrency> = {}
): SavedCurrency => ({
  clock: 1_000_000 + minutes * MINUTE,
  mineCurrency,
  opponentsBeaten: 13,
  account: accountWith({ mineyFarmey1: 10 }),
  ...more,
});
const rate = (...saves: SavedCurrency[]): number | null =>
  perHourNow(
    saves.reduce(watchCurrency, NO_CURRENCY_RATE),
    saves.at(-1)!.account
  );

describe("the Mine Currency per hour", () => {
  it("comes from two Saves with nothing bought between them", () => {
    expect(rate(at(0, 100), at(3, 250))).toBeCloseTo(3000);
    // Over all the time since the first of them
    expect(rate(at(0, 100), at(3, 250), at(6, 500))).toBeCloseTo(4000);
  });

  it("is not known from one Save, nor from the same one twice", () => {
    expect(rate(at(0, 100))).toBeNull();
    expect(rate(at(0, 100), at(0, 100))).toBeNull();
  });

  it("is not known across a buy", () => {
    const bought = { account: accountWith({ mineyFarmey1: 11 }) };
    expect(rate(at(0, 100), at(3, 250, bought))).toBeNull();
    expect(rate(at(0, 100), at(3, 90))).toBeNull();
  });

  it("is not known across a win, which can raise it", () => {
    expect(rate(at(0, 100), at(3, 250, { opponentsBeaten: 14 }))).toBeNull();
    expect(
      rate(at(0, 100), at(3, 250), at(6, 400, { opponentsBeaten: 14 }))
    ).toBeNull();
  });

  it("is not known across a time in which the game may have been closed", () => {
    expect(rate(at(0, 100), at(60, 250))).toBeNull();
    // but the one measured before stays
    expect(rate(at(0, 100), at(3, 250), at(60, 300))).toBeCloseTo(3000);
  });

  it("follows the upgrades bought after it was measured", () => {
    const more = {
      account: accountWith({ mineyFarmey1: 30 }),
    };
    // 100% more became 300% more
    expect(rate(at(0, 100), at(3, 250), at(6, 10, more))).toBeCloseTo(6000);
    expect(more.account.upgradeLevels[UPGRADE.mineyFarmey1]).toBe(30);
  });

  it("is forgotten with an older Save or one with fewer levels", () => {
    const measured = [at(10, 100), at(13, 250)];
    expect(rate(...measured, at(1, 50))).toBeNull();
    expect(
      rate(...measured, at(16, 400, { account: accountWith({}) }))
    ).toBeNull();
  });

  it("is not known while the Save does not say the clock or the currency", () => {
    expect(rate(at(0, 100), at(3, null))).toBeNull();
    expect(rate(at(0, 100), at(3, 250, { clock: null }))).toBeNull();
  });
});
