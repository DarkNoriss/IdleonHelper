import { describe, expect, it } from "bun:test";
import { parseBoard } from "./board";
import {
  type ShakerInputs,
  saffronAfterPark,
  saltCutTier,
  shakersAfterBursts,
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

describe("Shakers after the Bursts", () => {
  it("uses Salt, then Pepper, on a full Board, one each", () => {
    const got = shakersAfterBursts(inputs());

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
    const got = shakersAfterBursts(inputs({ board: parseBoard(["40 . 47"]) }));

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual([
      "Salt waits for a full Board: 1 Slot empty",
      "Pepper waits for a full Board: 1 Slot empty",
    ]);
  });

  it("holds Salt when no lift is likely and Pepper when every Tier on the Board is Perfecto", () => {
    const got = shakersAfterBursts(
      inputs({ board: parseBoard(["60 61 64"]), discovery: discovery(64, 64) })
    );

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual([
      "Salt waits: under 1 lift expected, as no sushi on the Board is at or below Tier 46",
      "Pepper waits: every Tier on the Board is Perfecto already",
    ]);
  });

  it("skips a Shaker not owned and one with no use left", () => {
    const got = shakersAfterBursts(
      inputs({
        owned: { salt: false, pepper: true, saffron: true },
        uses: { salt: 3, pepper: 0, saffron: 1 },
      })
    );

    expect(got.uses).toEqual([]);
    expect(got.held.map((h) => h.reason)).toEqual(["no Pepper use left"]);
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
    const held = shakersAfterBursts(inputs({ fuel }));
    expect(held.uses).toEqual([]);
    expect(held.held[0]!.reason).toBe(
      "Salt waits: Shake N' Bake adds 1 h of fuel (10 h at 10 %) and the cap has room for 8.0 h (60 of 100); Overtuned Fuel is not owned"
    );

    // Room for 10 h: Salt, then the fuel it adds (1.9 h expected) leaves no room for Pepper.
    const room = shakersAfterBursts(inputs({ fuel: { ...fuel, fuel: 45 } }));
    expect(room.uses.map((u) => u.kind)).toEqual(["salt"]);
    expect(room.fuel).toBeCloseTo(45 + 5 * 1.9, 9);

    // Overtuned Fuel catches the overflow.
    expect(
      shakersAfterBursts(inputs({ fuel: { ...fuel, overtuned: true } })).uses
    ).toHaveLength(2);
    // A cap that never holds 10 h: waiting would never end.
    expect(
      shakersAfterBursts(inputs({ fuel: { ...fuel, cap: 49, fuel: 49 } })).uses
    ).toHaveLength(2);
    // A backlog of a week spends anyway.
    expect(
      shakersAfterBursts(
        inputs({ fuel, uses: { salt: 7, pepper: 7, saffron: 7 } })
      ).uses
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
