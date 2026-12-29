import { describe, expect, it } from "bun:test";
import { parseBoard } from "./board";
import { fuelCost } from "./optimizer";
import {
  isUse,
  type ShakerFillInputs,
  type ShakerInputs,
  saffronAfterPark,
  saltCutTier,
  shakerNow,
  shakerOnFilled,
  uniqueSushi,
} from "./shakers";

/** Tiers 1..`made` made, Tiers 1..`perfecto` Perfecto (`Sushi[5]`). */
const discovery = (made: number, perfecto = 0): number[] =>
  Array.from({ length: 100 }, (_, t) => (t < perfecto ? 1 : t < made ? 0 : -1));

const FULL = ["40 46 47 50 64"];

const inputs = (over: Partial<ShakerInputs> = {}): ShakerInputs => ({
  board: parseBoard(FULL),
  uses: { salt: 3, pepper: 2, saffron: 5 },
  owned: { salt: true, pepper: true, saffron: true },
  discovery: discovery(63, 35),
  fuel: { fuel: 0, cap: 100, gen: 5, shakeNBake: 0, overtuned: false },
  ...over,
});

/** Salt and Pepper, each judged by itself. */
const both = (on: ShakerInputs) => {
  const choices = (["salt", "pepper"] as const).map((k) => shakerNow(k, on));
  return {
    uses: choices.filter(isUse),
    held: choices.filter((c) => !isUse(c)),
  };
};

describe("Salt's cut-off", () => {
  it("counts the Tiers made in a row from Tier 1", () => {
    expect(uniqueSushi(discovery(63))).toBe(63);
    expect(uniqueSushi([0, 0, -1, 0])).toBe(2);
  });

  it("is Tier 46 once 53 Tiers are made, lower before", () => {
    expect(saltCutTier(63)).toBe(46);
    expect(saltCutTier(20)).toBe(13);
  });
});

describe("Salt and Pepper on the Board as it is", () => {
  it("uses Salt, then Pepper, on a full Board, one each", () => {
    const got = both(inputs());

    expect(got.uses.map((u) => u.kind)).toEqual(["salt", "pepper"]);
    const s = got.uses[0]!;
    expect(s.salt!.lifts.filter((l) => l.chance === 1)).toHaveLength(2);
    expect(s.reason).toBe(
      "Salt (3 left) on the full Board: 2 sushi at or below Tier 46 lift for sure, 2.6 lifts expected, one Combo of its own worth about 115"
    );
    expect(got.uses[1]!.reason).toBe(
      "Pepper (2 left) on the full Board: 5 rolls for a Perfecto on Tiers 40, 46, 47, 50, 64"
    );
    expect(got.held).toEqual([]);
  });

  it("never on a Board with an empty Slot", () => {
    const got = both(inputs({ board: parseBoard(["40 . 47"]) }));

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual([
      "Salt waits for a full Board: 1 Slot empty",
      "Pepper waits for a full Board: 1 Slot empty",
    ]);
  });

  it("holds Salt when no lift is likely and Pepper when every Tier on the Board is Perfecto", () => {
    const got = both(
      inputs({ board: parseBoard(["60 61 64"]), discovery: discovery(64, 64) })
    );

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual([
      "Salt waits: under 1 lift expected, as no sushi on the Board is at or below Tier 46",
      "Pepper waits: every Tier on the Board is Perfecto already",
    ]);
  });

  it("holds a Shaker not owned and one with no use left", () => {
    const got = both(
      inputs({
        owned: { salt: false, pepper: true, saffron: true },
        uses: { salt: 3, pepper: 0, saffron: 1 },
      })
    );

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual([
      "the Salt Shaker is not owned",
      "no Pepper use left",
    ]);
  });

  it("with Shake N' Bake and no Overtuned Fuel, waits for room for 10 h of fuel under the cap", () => {
    const fuel = {
      fuel: 60,
      cap: 100,
      gen: 5,
      shakeNBake: 10,
      overtuned: false,
    };

    // 40 room is under 50 (10 h): hold.
    const held = both(inputs({ fuel }));
    expect(held.uses).toEqual([]);
    expect(held.held[0]!.reason).toBe(
      "Salt waits: Shake N' Bake adds 1 h of fuel (10 h at 10 %) and the cap has room for 8.0 h (60 of 100); Overtuned Fuel is not owned"
    );

    // Room for 10 h.
    expect(both(inputs({ fuel: { ...fuel, fuel: 45 } })).uses).toHaveLength(2);

    // Overtuned Fuel catches the overflow.
    expect(
      both(inputs({ fuel: { ...fuel, overtuned: true } })).uses
    ).toHaveLength(2);
    // A cap that never holds 10 h: waiting would never end.
    expect(
      both(inputs({ fuel: { ...fuel, cap: 49, fuel: 49 } })).uses
    ).toHaveLength(2);
    // A backlog of a week spends anyway.
    expect(
      both(inputs({ fuel, uses: { salt: 7, pepper: 7, saffron: 7 } })).uses
    ).toHaveLength(2);
  });
});

describe("Saffron after the park", () => {
  it("uses one Saffron on the parked Board, full or not", () => {
    const got = saffronAfterPark(inputs({ board: parseBoard(["40 ."]) }));

    expect(got).toMatchObject({
      kind: "use",
      use: {
        kind: "saffron",
        reason:
          "Saffron (5 left): it pays hours of bucks at the Board's rate, the most while the Board is organized",
      },
    });
  });

  it("holds without a use, and is absent when not owned", () => {
    expect(
      saffronAfterPark(inputs({ uses: { salt: 0, pepper: 0, saffron: 0 } }))
    ).toEqual({
      kind: "hold",
      hold: { kind: "saffron", reason: "no Saffron use left" },
    });
    expect(
      saffronAfterPark(
        inputs({ owned: { salt: true, pepper: true, saffron: false } })
      )
    ).toBeNull();
  });
});

describe("the Board filled first (ADR 0120)", () => {
  const cost = fuelCost(40);
  const on = (over: Partial<ShakerFillInputs> = {}): ShakerFillInputs => ({
    ...inputs({ board: parseBoard([". 47 ."]) }),
    fuel: 2 * cost,
    cookTier: 40,
    fuelOn: (_, fuel) => ({
      fuel,
      cap: 2 * cost,
      gen: cost / 10,
      shakeNBake: 10,
      overtuned: false,
    }),
    ...over,
  });

  it("judges Salt and Pepper on the Board the fuel fills, with the fuel that is left", () => {
    // At the cap a use waits for room; the two Cooks make it.
    const salt = shakerOnFilled("salt", on());
    expect(isUse(salt)).toBe(true);
    expect(salt.reason).toStartWith(
      "Salt (3 left) on the Board once 2 Cooks of Tier 40 fill it: 2 sushi"
    );
    expect(isUse(shakerOnFilled("pepper", on()))).toBe(true);
  });

  it("holds them when the fuel is a little short", () => {
    const salt = shakerOnFilled("salt", on({ fuel: 2 * cost - 1 }));
    expect(isUse(salt)).toBe(false);
    expect(salt.reason).toBe(
      "Salt waits for a full Board: the fuel is there for 1 of the 2 Cooks of Tier 40 that fill it"
    );
  });

  it("Saffron is judged on the Board as it is", () => {
    const none = on({
      fuelOn: (_, fuel) => ({ ...on().fuelOn(_, fuel), shakeNBake: 0 }),
    });
    expect(isUse(shakerOnFilled("saffron", none))).toBe(true);
    expect(
      isUse(
        shakerOnFilled("saffron", { ...none, board: parseBoard([". . ."]) })
      )
    ).toBe(false);
  });
});
