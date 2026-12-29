// The Upgrade Script's Run on Recordings (#239, ADR 0119): a confirmed
// purchase, a click that changes nothing, and doubler mode on.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { idAt, researchGateFromBanner } from "@/shared/sushi/upgrades";
import type { Target } from "../../../game/game";
import type { Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createCookMemory } from "./cook";
import {
  SHOP_MAX_TOP_ROW,
  SHOP_VISIT_MS,
  type ShopRun,
  scrollPoint,
  shopAt,
  shopVisit,
  topRowAtHandle,
  upgradeButton,
} from "./shop";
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
import { runUpgrade } from "./upgrade";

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
  // Combo Meter, a Must-have, is the pick at 45 189 bucks: 11 stay.
  bucks: 45_200,
};

/** Too few bucks for the pick: the visit reads the gate and buys nothing. */
const POOR: SaveSpec = { ...SAVE, bucks: 100 };
/** The row picked after Combo Meter with bucks to spare. */
const NEXT = 13;
const SAVING =
  "sushi-upgrade: shop — saving for Must-have Combo Meter: 45189 bucks, 100 spendable; nothing else is bought until then";
const FROM_SAVE =
  "sushi-upgrade: bucks — the line on screen does not read: counted from the Save";
const BUY =
  "sushi-upgrade: buy — Must-have Combo Meter for 45189 of 45200 bucks";

const DOUBLER: Target = { image: "test/doubler_mode_on" };

const run = async (
  rec: Recording,
  doubler: Target | null = null,
  /** The time, by how many inputs were sent. */
  now: (sent: number) => number = () => 5_000
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const overlay = createUpgradeOverlay();
  const sent: number[] = [];
  await runUpgrade({
    onSend: (at) => sent.push(at),
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    memory: createCookMemory(),
    overlay,
    doubler,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => now(replay.input.length),
  });
  return { replay, lines, overlay, sent };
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

describe("the Shop a visit builds", () => {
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

  test("a visit with too few bucks reads the gate, buys nothing and goes back", async () => {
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
    expect(result.purchases).toBe(0);
  });
});

describe("an Upgrade Run", () => {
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
      )
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(12),
      upgradeButton(0),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      FROM_SAVE,
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      BUY,
      expect.stringMatching(
        /^sushi-upgrade: bought Combo Meter Lv 1 — row 12's Lv changed on screen; \d+ bucks by the Save's prices$/
      ),
      expect.stringMatching(/^sushi-upgrade: shop — /),
      "sushi-upgrade: done — 1 purchase",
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
        [saveRead(dir, SAVE)]
      )
    );

    expect(
      clicks(replay).filter(
        (p) => JSON.stringify(p) === JSON.stringify(upgradeButton(0))
      )
    ).toHaveLength(1);
    expect(lines.map((l) => [l.level, l.msg])).toContainEqual([
      "warn",
      expect.stringMatching(
        /^sushi-upgrade: re-plan — Combo Meter Lv 1: one click on row 12's UPGRADE changed nothing in 1000 ms; no banner or max seen, so the bucks are below its cost: .*; not clicked again this visit$/
      ),
    ]);
    expect(lines.at(-1)).toEqual({
      level: "warn",
      msg: "sushi-upgrade: bought nothing, 1 row took no click",
    });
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
        [saveRead(dir, { ...SAVE, bucks: 1e6 })]
      ),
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
      )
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
      )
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
      )
    );

    expect(clicks(replay)).toContainEqual(upgradeButton(0));
    expect(lines.map((l) => [l.level, l.msg])).toContainEqual([
      "warn",
      "sushi-upgrade: row 12 on top after 2 clicks on the scrollbar — the list did not follow the first",
    ]);
  });

  test("the row on top is read from the handle before every click on UPGRADE, never remembered: a list that moved is scrolled to the next row first", async () => {
    // The visit's time is up after the second pick.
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
          // The list shows row 0 on top now, where it stood on row 12.
          {
            looks: [lvConfirmLook(0, 11, 12), handleLook(0)],
            input: { op: "click", point: scrollPoint(NEXT) },
          },
          {
            looks: [handleLook(NEXT), lvLook(0, 12)],
            input: { op: "click", point: upgradeButton(0) },
          },
          // The same pick's next row.
          {
            looks: [lvConfirmLook(0, 12, 13), handleLook(NEXT)],
            input: { op: "click", point: scrollPoint(NEXT + 1) },
          },
          {
            looks: [handleLook(NEXT + 1), lvLook(0, 11)],
            input: { op: "click", point: upgradeButton(0) },
          },
          ...backToSushi([lvConfirmLook(0, 11, 12)]),
        ],
        [saveRead(dir, { ...SAVE, bucks: 1e6 })]
      ),
      null,
      (sent) => (sent < 6 ? 0 : SHOP_VISIT_MS)
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(12),
      upgradeButton(0),
      scrollPoint(NEXT),
      upgradeButton(0),
      scrollPoint(NEXT + 1),
      upgradeButton(0),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.at(-1)!.msg).toBe("sushi-upgrade: done — 3 purchases");
  });

  test("no RESEARCH banner on the last page opens no row the Save keeps locked (#276 live: it opened every row, and No Tax on Tips was planned at Research 68)", async () => {
    const { replay, lines, sent } = await run(
      recording(
        [
          ...toShop(),
          {
            looks: [handleLook(17), bannerLook([])],
            input: { op: "click", point: scrollPoint(SHOP_MAX_TOP_ROW) },
          },
          ...backToSushi([handleLook(SHOP_MAX_TOP_ROW), bannerLook([])]),
        ],
        [saveRead(dir, POOR)]
      )
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      scrollPoint(SHOP_MAX_TOP_ROW),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => [l.level, l.msg])).toEqual([
      ["info", FROM_SAVE],
      [
        "warn",
        "sushi-upgrade: Research gate from the Save (40) — no RESEARCH banner on the last page, and the Save keeps rows from 18 locked",
      ],
      ["info", SAVING],
      ["info", "sushi-upgrade: bought nothing"],
    ]);
    // It sent input all the same, before the shop and by its end (#822).
    expect(sent).toEqual([5_000, 5_000]);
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
        [saveRead(dir, POOR)]
      ),
      DOUBLER
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      DOUBLER_POINT,
      scrollPoint(17),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      FROM_SAVE,
      "sushi-upgrade: doubler mode off — it was on, and a click would place a doubler",
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      SAVING,
      "sushi-upgrade: bought nothing",
    ]);
  });
});

// #314 live: a game slowed by CPU load opened the UPGRADE tab after the
// visit gave up on it, and the Cook Script played the Cycle on that tab.
describe("an UPGRADE tab slow to open (#314)", () => {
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
        [saveRead(dir, POOR)]
      )
    );

    expect(clicks(replay)).toEqual([
      UPGRADE_TAB_POINT,
      scrollPoint(17),
      SUSHI_TAB_POINT,
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      FROM_SAVE,
      "sushi-upgrade: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      SAVING,
      "sushi-upgrade: bought nothing",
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
        [saveRead(dir, POOR)]
      )
    );

    expect(clicks(replay)).toEqual([UPGRADE_TAB_POINT]);
    expect(lines.map((l) => l.msg)).toEqual([
      FROM_SAVE,
      "sushi-upgrade: stop shopping — the UPGRADE tab did not open",
      "sushi-upgrade: bought nothing",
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
        [saveRead(dir, POOR)]
      )
    );

    expect(clicks(replay)).toEqual([UPGRADE_TAB_POINT, SUSHI_TAB_POINT]);
  });
});
