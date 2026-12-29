// What the Sushi Station's Dashboard alerts go by (ADR 0120), on the Sample
// Save: each alert on and off, and the page and the Run it names.

import { describe, expect, it } from "bun:test";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { sushiAlerts } from "./alerts";
import { sushiLook } from "./look";
import { SHAKER_KINDS, type ShakerKind } from "./shakers";
import type { Sushi } from "./testing/sample-next-steps";

const textOf = (edit: (sushi: Sushi) => void, data: object = {}): string => {
  const sushi = JSON.parse(sampleSave.data.Sushi) as Sushi;
  edit(sushi);
  return JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, Sushi: JSON.stringify(sushi), ...data },
  });
};

const look = (
  edit: (sushi: Sushi) => void = () => {},
  { reserveHours = 0, data = {} }: { reserveHours?: number; data?: object } = {}
) =>
  sushiLook({ kind: "look", text: textOf(edit, data), now: 1, reserveHours });

const alertsOf = (seen: ReturnType<typeof look>) =>
  sushiAlerts(seen, { isShown: () => true, settings: { reserveHours: 2 } });
const ids = (seen: ReturnType<typeof look>) => alertsOf(seen).map((a) => a.id);

const USES = { salt: 5, pepper: 6, saffron: 7 } as const;
const OWNED = { salt: 17, pepper: 18, saffron: 19 } as const;

/** Every Slot holds a sushi of a Tier Salt lifts and that is no Perfecto. */
const fullBoard = (sushi: Sushi): void => {
  sushi[0] = sushi[1]!.map((plate) => (Number(plate) < 0 ? -1 : 39));
  sushi[5]![39] = 0;
};
const poor = (sushi: Sushi): void => {
  sushi[4]![3] = 0;
};
const rich = (sushi: Sushi): void => {
  sushi[4]![3] = 1e60;
};

describe("the Upgrade alert", () => {
  it("is on while the Upgrade Script would buy, off when nothing is affordable", () => {
    expect(ids(look(rich))).toContain("sushi.upgrade");
    expect(ids(look(poor))).not.toContain("sushi.upgrade");
  });

  it("keeps the player's reserve, and its Run gets their settings", () => {
    expect(look(rich, { reserveHours: 1e60 }).upgrade).toBeNull();
    const alert = alertsOf(look(rich)).find((a) => a.id === "sushi.upgrade")!;
    expect(alert.page).toBe("world7/sushi-station");
    expect(alert.runs).toEqual([
      { scriptId: "world7.sushiStation.upgrade", args: [{ reserveHours: 2 }] },
    ]);
  });
});

describe("the alert of each Shaker", () => {
  const spices = (edit: (sushi: Sushi) => void) =>
    look((sushi) => {
      poor(sushi);
      fullBoard(sushi);
      edit(sushi);
    });

  it("is on for each that is held and gains something now, with its own Run", () => {
    const alerts = alertsOf(spices(() => {}));
    expect(alerts.map(({ id, page, runs }) => ({ id, page, runs }))).toEqual(
      SHAKER_KINDS.map((kind) => ({
        id: `sushi.${kind}`,
        page: "world7/sushi-station" as const,
        runs: [
          { scriptId: "world7.sushiStation.spice" as const, args: [kind] },
        ],
      }))
    );
    expect(alerts.at(-1)!.text).toMatch(/about \d\.\d\de\+\d+ bucks/);
  });

  it.each([...SHAKER_KINDS])(
    "%s: off with no use left or when not owned, the others stay",
    (kind: ShakerKind) => {
      const others = SHAKER_KINDS.filter((k) => k !== kind).map(
        (k) => `sushi.${k}`
      );
      expect(ids(spices((s) => (s[4]![USES[kind]] = 0)))).toEqual(others);
      expect(ids(spices((s) => (s[2]![OWNED[kind]] = 0)))).toEqual(others);
    }
  );

  it("Salt and Pepper are off with an empty Slot; Saffron is not", () => {
    const at = (s: Sushi) => s[1]!.findIndex((plate) => Number(plate) >= 0);
    expect(ids(spices((s) => (s[0]![at(s)] = -1)))).toEqual(["sushi.saffron"]);
  });

  it("Pepper is off when every Tier on the Board is Perfecto", () => {
    expect(ids(spices((s) => (s[5]![39] = 1)))).not.toContain("sushi.pepper");
  });

  it("Salt is off when no lift is likely", () => {
    expect(
      ids(spices((s) => (s[0] = s[1]!.map((p) => (Number(p) < 0 ? -1 : 63)))))
    ).not.toContain("sushi.salt");
  });

  it("Saffron is off on a Board with no sushi, which earns nothing", () => {
    expect(ids(spices((s) => (s[0] = s[1]!.map(() => -1))))).toEqual([]);
  });
});

it("there is no alert for Cook, also at the fuel cap", () => {
  const all = ids(
    look((sushi) => {
      rich(sushi);
      fullBoard(sushi);
      sushi[4]![0] = 1e60;
    })
  );
  expect(all).toEqual([
    "sushi.upgrade",
    "sushi.salt",
    "sushi.pepper",
    "sushi.saffron",
  ]);
});

it("an alert waits while the Save does not show what its Run sent", () => {
  const seen = look((sushi) => {
    rich(sushi);
    fullBoard(sushi);
  });
  expect(
    sushiAlerts(seen, { isShown: (of) => of !== "salt", settings: {} }).map(
      ({ id }) => id
    )
  ).toEqual(["sushi.upgrade", "sushi.pepper", "sushi.saffron"]);
});

it("says nothing without a Sushi Station or a way to its town", () => {
  const nothing = { upgrade: null, spices: [] };
  expect(look(rich, { data: { Sushi: null } })).toEqual(nothing);
  // The Sample Save's active character, with an item that stops a teleport.
  expect(
    look(rich, {
      data: { CurrentMap_2: 1, InventoryOrder_2: JSON.stringify(["Quest105"]) },
    })
  ).toEqual(nothing);
});
