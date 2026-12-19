// The `upgrade` mode on Recordings (#239): a confirmed purchase, a click
// that changes nothing, and doubler mode on.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { idAt } from "@/shared/sushi/upgrades";
import type { SushiUpgradeBuy } from "@/types/scripts";
import type { Target } from "../../../game/game";
import type { Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  SHOP_MAX_TOP_ROW,
  SHOP_VISIT_MS,
  scrollPoint,
  upgradeButton,
} from "./shop";
import { runSushiMode } from "./sushi-modes";
import {
  bannerLook,
  DOUBLER_POINT,
  doublerLook,
  lvConfirmLook,
  lvLook,
  readyLooks,
  recording,
  type SaveSpec,
  SUSHI_TAB_POINT,
  saveRead,
  tabLook,
  tabWaitLook,
  UPGRADE_TAB_POINT,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-shop-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const COMBO_METER = { position: 12, id: 39 } as const;

/** Rows 0-11 bought once, Combo Meter (row 12) not; Research 40 opens rows 0-17. */
const SAVE: SaveSpec = {
  rows: [". . . . . . . . . . ."],
  upgrades: Object.fromEntries(
    Array.from({ length: 12 }, (_, p) => [idAt(p), 1]).filter(
      ([id]) => id !== 0
    )
  ),
  research: 40,
  bucks: 1e6,
};

const DOUBLER: Target = { image: "test/doubler_mode_on" };

const run = async (
  rec: Recording,
  buys: SushiUpgradeBuy[],
  doubler: Target | null = null,
  now: () => number = () => 5_000
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const overlay = createUpgradeOverlay();
  await runSushiMode({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    mode: "upgrade",
    buys,
    overlay,
    doubler,
    log: (level, msg) => lines.push({ level, msg }),
    now,
  });
  return { replay, lines, overlay };
};

const clicks = (rec: { input: { op: string; point?: unknown }[] }) =>
  rec.input.flatMap((i) => (i.op === "click" ? [i.point] : []));

/** Open the UPGRADE tab, find the first banner on row 18 (Research 41), scroll to `top`. */
const toShop = (
  extra: Recording["steps"][number]["looks"] = []
): Recording["steps"] => [
  {
    looks: [...readyLooks(), tabLook("sushi")],
    input: { op: "click", point: UPGRADE_TAB_POINT },
  },
  {
    looks: [tabWaitLook("sushi", "upgrade"), ...extra],
    input: { op: "click", point: scrollPoint(17) },
  },
];

/** The last shop looks `before`, then back to the SUSHI tab. */
const backToSushi = (
  before: Recording["steps"][number]["looks"]
): Recording["steps"] => [
  {
    looks: [...before, tabLook("upgrade")],
    input: { op: "click", point: SUSHI_TAB_POINT },
  },
  { looks: [tabWaitLook("upgrade", "sushi")] },
];

/**
 * The game's own scroll (N.js, #244): while the mouse holds the scrollbar the
 * handle goes to game y `clamp(36, 379, mouseY - 11)` and the top row is
 * `floor(40 * (handle - 36) / 343)`; the Frame's y is the game's + 32.
 */
const topRowAt = (frameY: number): number => {
  const handle = Math.max(36, Math.min(379, Math.floor(frameY - 32 - 11)));
  return Math.floor((SHOP_MAX_TOP_ROW * (handle - 36)) / 343);
};

describe("scrollPoint", () => {
  test("the live clicks (#244): y 138 showed top row 6, 251 and 256 row 20, 300 row 25, 413 row 38", () => {
    expect([138, 251, 256, 300, 413].map(topRowAt)).toEqual([
      6, 20, 20, 25, 38,
    ]);
  });

  test("lands every top row 0..40 on that row, away from its edges", () => {
    for (let top = 0; top <= SHOP_MAX_TOP_ROW; top++) {
      const { y } = scrollPoint(top);
      expect(topRowAt(y)).toBe(top);
      expect(topRowAt(y - 2)).toBe(top);
      if (top < SHOP_MAX_TOP_ROW) {
        expect(topRowAt(y + 2)).toBe(top);
      }
    }
  });
});

describe("upgrade mode", () => {
  test("a confirmed purchase: one click on UPGRADE, the row's Lv changes, the overlay holds the new level", async () => {
    const { replay, lines, overlay } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 11, 12)]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [COMBO_METER]
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(12),
      upgradeButton(0),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      expect.stringMatching(
        /^sushi-upgrade: bought Combo Meter Lv 1 — row 12's Lv changed on screen; \d+ bucks by the Save's prices$/
      ),
      "sushi-upgrade: done — 1 purchase of 1 listed level",
    ]);
    expect(
      overlay.levels({
        levels: Array.from({ length: 46 }, () => 0),
        receivedAt: 1_000,
      })[COMBO_METER.id]
    ).toBe(1);
  });

  test("no change: the reason it can tell is logged, the row is never clicked twice blind", async () => {
    const { replay, lines, overlay } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 11, 11), bannerLook([1])]),
        ],
        [saveRead(dir, { ...SAVE, bucks: 100 })]
      ),
      [COMBO_METER, COMBO_METER]
    );

    expect(
      clicks(replay).filter(
        (p) => JSON.stringify(p) === JSON.stringify(upgradeButton(0))
      )
    ).toHaveLength(1);
    expect(lines.map((l) => [l.level, l.msg])).toEqual([
      [
        "info",
        "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      ],
      [
        "warn",
        expect.stringMatching(
          /^sushi-upgrade: re-plan — Combo Meter Lv 1: one click on row 12's UPGRADE changed nothing in 1000 ms; bucks below cost \(100 of \d+ by the Save\); not clicked again this visit$/
        ),
      ],
      [
        "info",
        "sushi-upgrade: skip Combo Meter — row 12 did not take a click this visit",
      ],
      [
        "warn",
        "sushi-upgrade: done — 0 purchases of 2 listed levels, 1 row took no click",
      ],
    ]);
    expect(overlay.size()).toBe(0);
  });

  test("a visit ends on its time bound, not on a click count (#244 live: a rich account stopped at 100 clicks): the purchase in progress finishes, the next is left for the next visit", async () => {
    let t = 0;
    const { replay, lines } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 11, 12)]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [COMBO_METER, { position: 13, id: idAt(13) }],
      null,
      () => (t += SHOP_VISIT_MS / 2)
    );

    expect(
      clicks(replay).filter(
        (p) => JSON.stringify(p) === JSON.stringify(upgradeButton(0))
      )
    ).toHaveLength(1);
    expect(lines.at(-2)!.msg).toBe(
      `sushi-upgrade: stop shopping — the visit's ${SHOP_VISIT_MS / 60_000} min are up; the rest waits for the next visit`
    );
  });

  test("doubler mode on: turned off before anything is bought", async () => {
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), tabLook("sushi")],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [
              tabWaitLook("sushi", "upgrade"),
              doublerLook(DOUBLER, true),
            ],
            input: { op: "click", point: DOUBLER_POINT },
          },
          {
            looks: [doublerLook(DOUBLER, false)],
            input: { op: "click", point: scrollPoint(17) },
          },
          ...backToSushi([bannerLook([1])]),
        ],
        [saveRead(dir, SAVE)]
      ),
      // Row 20 needs Research 43: skipped without a click.
      [{ position: 20, id: idAt(20) }],
      DOUBLER
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      DOUBLER_POINT,
      scrollPoint(17),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-upgrade: doubler mode off — it was on, and a click would place a doubler",
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      "sushi-upgrade: skip Shake N' Bake — row 20 needs Research 43",
      "sushi-upgrade: done — 0 purchases of 1 listed level",
    ]);
  });
});
