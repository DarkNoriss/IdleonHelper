import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { SaveSnapshot } from "../../../save/save-holder";
import { accountNow, type MineheadAccountNow } from "./minehead-account";

type Data = Record<string, unknown>;
const sample = JSON.parse(
  readFileSync(
    path.resolve(
      import.meta.dir,
      "../../../../../docs/game-data/sample-save.json"
    ),
    "utf8"
  )
) as { data: Data };

const withData = (data: Data): SaveSnapshot =>
  ({
    save: { ...sample, data: { ...sample.data, ...data } },
    receivedAt: 1,
  }) as unknown as SaveSnapshot;

const known = (data: Data = {}): MineheadAccountNow => {
  const account = accountNow(withData(data));
  if (typeof account === "string") {
    throw new Error(account);
  }
  return account;
};

const Sailing = JSON.stringify([
  [],
  [],
  [],
  Array.from({ length: 39 }, (_, i) => (i === 38 ? 5 : 0)),
]);

describe("what the Script takes from the Save", () => {
  test("the grid, the next Opponent and base damage", () => {
    const account = known({ Sailing });
    expect(account.opponent).toBe(12);
    expect(account.setup(12).kit.tiles).toBe(
      account.setup(12).grid.columns * account.setup(12).grid.rows
    );
    expect(Math.round(account.baseDamage!)).toBe(5870);
  });

  test("no base damage while a part of it is not in the Save", () => {
    expect(known().baseDamage).toBeNull();
  });

  test("a cut of Depth Charges that is not known counts as not there", () => {
    const { assumed, setup } = known();
    expect(assumed.cuts).toBe(true);
    // The Frame of that Opponent's tab shows 3, with the cut that is not known
    expect(setup(12).kit.depthCharges).toBeGreaterThanOrEqual(3);
  });

  test("says why when there is no Save, or not enough of one", () => {
    expect(accountNow(null)).toContain("no Save");
    const lists = JSON.parse(sample.data.Research as string) as unknown[];
    expect(
      accountNow(withData({ Research: JSON.stringify(lists.with(8, [])) }))
    ).toContain("every Minehead upgrade");
  });
});
