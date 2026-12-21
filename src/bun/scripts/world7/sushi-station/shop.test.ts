// The `upgrade` mode on Recordings (#239): a confirmed purchase, a click
// that changes nothing, and doubler mode on.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { idAt, researchGateFromBanner } from "@/shared/sushi/upgrades";
import type { SushiUpgradeBuy } from "@/types/scripts";
import type { Target } from "../../../game/game";
import type { Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  SHOP_GATE_REFRESH_MS,
  SHOP_MAX_TOP_ROW,
  SHOP_VISIT_MS,
  type ShopRun,
  scrollPoint,
  shopAt,
  shopPreCheck,
  shopVisit,
  topRowAtHandle,
  upgradeButton,
} from "./shop";
import { runSushiMode } from "./sushi-modes";
import {
  bannerLook,
  DOUBLER_POINT,
  doublerLook,
  handleLook,
  lvConfirmLook,
  lvLook,
  readyLooks,
  recording,
  type SaveSpec,
  SUSHI_TAB_POINT,
  saveRead,
  tabLateLook,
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
    looks: [tabWaitLook("sushi", "upgrade"), handleLook(0), ...extra],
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

describe("topRowAtHandle", () => {
  test("the handle's Sightings on the #244 Frames (#276, offline): y 83 showed top row 0, 126 row 5, 422 (the bottom) row 40", () => {
    expect([83, 126, 422].map(topRowAtHandle)).toEqual([0, 5, 40]);
  });

  test("reads back every top row a scroll click aims at", () => {
    for (let top = 0; top <= SHOP_MAX_TOP_ROW; top++) {
      expect(topRowAtHandle(scrollPoint(top).y)).toBe(top);
    }
  });
});

describe("the Shop a visit and Auto's pre-check build (#305)", () => {
  const station = parseSushiStation(
    JSON.parse(
      readFileSync(saveRead(dir, { ...SAVE, bucks: 100 }).answer!.file, "utf8")
    )
  )!;
  const shopRun = (
    game: ShopRun["game"],
    extra: Partial<ShopRun> = {}
  ): ShopRun => ({
    game,
    token: createCancellationToken(),
    log: () => {},
    now: () => 5_000,
    station,
    receivedAt: 1_000,
    overlay: createUpgradeOverlay(),
    reserveHours: 0,
    doubler: null,
    ...extra,
  });
  const fresh = { firstLocked: 18, saveResearch: 40, at: 5_000 };

  test("shopAt lays the overlay over the Save's levels, takes the spent bucks off and holds the gate given", () => {
    const run = shopRun(createReplayGame(recording([]), {}).game);
    run.overlay.record(COMBO_METER.id, 1, 2_000);
    const gate = researchGateFromBanner(18);
    const shop = shopAt(run, gate, 30);
    expect(shop.levels[COMBO_METER.id]).toBe(1);
    expect(shop.bucks).toBe(70);
    expect(shop.gate).toEqual(gate);
    expect(shopAt(run, gate)).toEqual({ ...shop, bucks: 100 });
  });

  test("a visit returns the gate its banner showed", async () => {
    const replay = createReplayGame(
      recording([
        {
          looks: [tabLook("sushi")],
          input: { op: "click", point: UPGRADE_TAB_POINT },
        },
        {
          looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
          input: { op: "click", point: scrollPoint(17) },
        },
        ...backToSushi([handleLook(17), bannerLook([1])]),
      ]),
      {}
    );
    const result = await shopVisit(shopRun(replay.game));
    expect(result.gateRead).toEqual({ firstLocked: 18 });
    expect(result.purchases).toBe(0);
  });

  test("the pre-check skips on a fresh gate with nothing to buy, with the visit's own reason", () => {
    const run = shopRun(createReplayGame(recording([]), {}).game);
    expect(shopPreCheck(run, fresh)).toEqual({
      visit: false,
      why: expect.stringMatching(
        /; Research gate read 0 min ago, the UPGRADE tab stays shut$/
      ),
    });
  });

  test("the pre-check visits for a buy-list, an unknown gate, a Save whose Research rose, or a pick the bucks can buy", () => {
    const game = createReplayGame(recording([]), {}).game;
    const run = shopRun(game);
    const visits = (r: ShopRun, gate: typeof fresh | null) =>
      shopPreCheck(r, gate).visit;
    expect(visits(shopRun(game, { list: [COMBO_METER] }), fresh)).toBe(true);
    expect(visits(run, null)).toBe(true);
    expect(shopPreCheck(run, { ...fresh, saveResearch: 39 }).why).toBe(
      "the Save's Research rose from 39 to 40 since the gate was read 0 min ago"
    );
    expect(
      shopPreCheck(
        shopRun(game, { station: { ...station, bucks: 1e9 } }),
        fresh
      )
    ).toEqual({
      visit: true,
      why: expect.stringMatching(
        /, on the Research gate read 0 min ago \(1\.00e\+9 bucks counted\)$/
      ),
    });
  });

  test("a stale gate whose locked rows the bucks cannot buy stays shut (#318 live: 4.32e+36 for the best pick, 1.49e+34 bucks)", () => {
    const run = shopRun(createReplayGame(recording([]), {}).game);
    const stale = { ...fresh, at: 5_000 - SHOP_GATE_REFRESH_MS };
    expect(shopPreCheck(run, stale)).toEqual({
      visit: false,
      why: expect.stringMatching(
        /; Research gate read 60 min ago, and no row it locks would be bought either: the UPGRADE tab stays shut$/
      ),
    });
  });

  test("a stale gate is read again when a row it locks would be bought, and only then", () => {
    // Fastburn Fuel I (row 1) is dear; Fastburn Fuel II (row 5) Lv 2 costs
    // 47 bucks. The remembered gate locks rows from 5.
    const dear = parseSushiStation(
      JSON.parse(
        readFileSync(
          saveRead(dir, {
            ...SAVE,
            upgrades: { ...SAVE.upgrades, [idAt(1)]: 60 },
            bucks: 100,
          }).answer!.file,
          "utf8"
        )
      )
    )!;
    const run = shopRun(createReplayGame(recording([]), {}).game, {
      station: dear,
    });
    const low = { firstLocked: 5, saveResearch: 40 };
    expect(shopPreCheck(run, { ...low, at: 5_000 }).visit).toBe(false);
    expect(
      shopPreCheck(run, { ...low, at: 5_000 - SHOP_GATE_REFRESH_MS })
    ).toEqual({
      visit: true,
      why: expect.stringMatching(
        /^Research gate read 60 min ago, and Research \d+ would open a buy: Fastburn Fuel II Lv 2: .*; the gate is read again$/
      ),
    });
  });
});

describe("upgrade mode", () => {
  test("a confirmed purchase: one click on UPGRADE, the row's Lv changes, the overlay holds the new level", async () => {
    const { replay, lines, overlay } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(12), lvLook(0, 11)],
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
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(12), lvLook(0, 11)],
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
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(12), lvLook(0, 11)],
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

  test("a scroll the list does not follow (#276 live: the list stayed on row 0 and a click bought Fastburn Fuel I): clicked again, then the visit stops with no click on UPGRADE", async () => {
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), tabLook("sushi")],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          ...backToSushi([handleLook(0)]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [COMBO_METER]
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(17),
      scrollPoint(17),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => [l.level, l.msg])).toContainEqual([
      "error",
      "sushi-upgrade: stop shopping — the list shows row 0 on top after 3 clicks on the scrollbar for row 17; no UPGRADE is clicked on a list whose rows are not known",
    ]);
  });

  test("a purchase whose row the list will not show: no click on UPGRADE, the visit stops", async () => {
    const { replay, lines } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(null)],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(null)],
            input: { op: "click", point: scrollPoint(12) },
          },
          ...backToSushi([handleLook(null)]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [COMBO_METER]
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(12),
      scrollPoint(12),
      scrollPoint(12),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => [l.level, l.msg])).toContainEqual([
      "error",
      "sushi-upgrade: stop shopping — the list shows no scrollbar handle after 3 clicks on the scrollbar for row 12; no UPGRADE is clicked on a list whose rows are not known",
    ]);
  });

  test("a scroll the list follows only on the second click is logged, and the purchase goes on", async () => {
    const { replay, lines } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(17)],
            input: { op: "click", point: scrollPoint(12) },
          },
          {
            looks: [handleLook(12), lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 11, 12)]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [COMBO_METER]
    );

    expect(clicks(replay)).toContainEqual(upgradeButton(0));
    expect(lines.map((l) => [l.level, l.msg])).toContainEqual([
      "warn",
      "sushi-upgrade: row 12 on top after 2 clicks on the scrollbar — the list did not follow the first",
    ]);
  });

  test("the row on top is read from the handle before every click on UPGRADE, never remembered: a list that moved is scrolled back first", async () => {
    const SURCHARGE = { position: 11, id: idAt(11) };
    const { replay, lines } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(11) },
          },
          {
            looks: [handleLook(11), lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          {
            looks: [lvConfirmLook(0, 11, 12), handleLook(0)],
            input: { op: "click", point: scrollPoint(11) },
          },
          {
            looks: [handleLook(11), lvLook(0, 12)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 12, 13)]),
        ],
        [saveRead(dir, { ...SAVE, bucks: 1e12 })]
      ),
      [SURCHARGE, SURCHARGE]
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(11),
      upgradeButton(0),
      scrollPoint(11),
      upgradeButton(0),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.at(-1)!.msg).toBe(
      "sushi-upgrade: done — 2 purchases of 2 listed levels"
    );
  });

  test("no RESEARCH banner on the last page opens no row the Save keeps locked (#276 live: it opened every row, and No Tax on Tips was planned at Research 68)", async () => {
    const { replay, lines } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([])],
            input: { op: "click", point: scrollPoint(SHOP_MAX_TOP_ROW) },
          },
          ...backToSushi([handleLook(SHOP_MAX_TOP_ROW), bannerLook([])]),
        ],
        [saveRead(dir, SAVE)]
      ),
      [{ position: 20, id: idAt(20) }]
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(SHOP_MAX_TOP_ROW),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => [l.level, l.msg])).toEqual([
      [
        "warn",
        "sushi-upgrade: Research gate from the Save (40) — no RESEARCH banner on the last page, and the Save keeps rows from 18 locked",
      ],
      ["info", "sushi-upgrade: skip Shake N' Bake — row 20 needs Research 43"],
      ["info", "sushi-upgrade: done — 0 purchases of 1 listed level"],
    ]);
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
            looks: [doublerLook(DOUBLER, false), handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          ...backToSushi([handleLook(17), bannerLook([1])]),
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

// #314 live: a game slowed by CPU load opened the UPGRADE tab after the
// visit gave up on it, and Auto played the Cycle on that tab.
describe("an UPGRADE tab slow to open (#314)", () => {
  /** Row 20 needs Research 43: the visit reads the gate and clicks no row. */
  const LOCKED_ROW = [{ position: 20, id: idAt(20) }];
  const clickUpgrade: Recording["steps"][number] = {
    looks: [...readyLooks(), tabLook("sushi")],
    input: { op: "click", point: UPGRADE_TAB_POINT },
  };

  test("it opens after the first wait: the longer wait sees it, and the visit shops", async () => {
    const { replay, lines } = await run(
      recording(
        [
          clickUpgrade,
          {
            looks: [
              tabWaitLook("sushi", "sushi", "upgrade"),
              tabLateLook("sushi", "upgrade"),
              handleLook(0),
            ],
            input: { op: "click", point: scrollPoint(17) },
          },
          ...backToSushi([handleLook(17), bannerLook([1])]),
        ],
        [saveRead(dir, SAVE)]
      ),
      LOCKED_ROW
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      "sushi-upgrade: skip Shake N' Bake — row 20 needs Research 43",
      "sushi-upgrade: done — 0 purchases of 1 listed level",
    ]);
  });

  test("it never opens: no shop click, the SUSHI tab confirmed by its icon", async () => {
    const { replay, lines } = await run(
      recording(
        [
          clickUpgrade,
          {
            looks: [
              tabWaitLook("sushi", "sushi", "upgrade"),
              tabLateLook("sushi", "sushi", "upgrade"),
              tabLook("sushi"),
            ],
          },
        ],
        [saveRead(dir, SAVE)]
      ),
      LOCKED_ROW
    );

    expect(clicks(replay)).toEqual([UPGRADE_TAB_POINT]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-upgrade: stop shopping — the UPGRADE tab did not open",
      "sushi-upgrade: done — 0 purchases of 1 listed level",
    ]);
  });

  test("it opens after the visit gave up on it: the visit clicks the SUSHI tab back", async () => {
    const { replay } = await run(
      recording(
        [
          clickUpgrade,
          {
            looks: [
              tabWaitLook("sushi", "sushi", "upgrade"),
              tabLateLook("sushi", "sushi", "upgrade"),
              tabLook("upgrade"),
            ],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi")] },
        ],
        [saveRead(dir, SAVE)]
      ),
      LOCKED_ROW
    );

    expect(clicks(replay)).toEqual([UPGRADE_TAB_POINT, SUSHI_TAB_POINT]);
  });
});
