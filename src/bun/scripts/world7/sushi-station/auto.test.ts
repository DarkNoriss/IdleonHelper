// Auto's Cycle on Recordings (#241, ADR 0012): a full Cycle, a Cycle
// without Tier Vision (shop only), a Cook that comes out +1, and the
// next-run time each returns.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { idAt } from "@/shared/sushi/upgrades";
import type { SushiSettings } from "@/types/scripts";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import {
  COOK_BUTTON,
  COOK_TIER_SUSHI,
  COOK_WAIT_MS,
  cookTierClicks,
  createAutoMemory,
  type AutoRun,
  runAutoCycle,
  summaryLine,
} from "./auto";
import { SALT_WAIT_MS, SHAKER_BUTTON } from "./shakers";
import { scrollPoint } from "./shop";
import { MAP_BUTTON, PAPER_STACK } from "./station";
import {
  bannerLook,
  boardLook,
  firesLook,
  gloveLook,
  panelConfirmLook,
  panelLook,
  readyLooks,
  recording,
  type SaveSpec,
  SUSHI_TAB_POINT,
  saveRead,
  slotPoint,
  stationLook,
  UPGRADE_TAB_POINT,
  verifyLook,
} from "./sushi-recording";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";

const dir = mkdtempSync(join(tmpdir(), "sushi-auto-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const ESCAPE: RecordedInput = { op: "key", key: 27 };
const MIN = 60_000;

const run = async (
  rec: Recording,
  settings: SushiSettings = {},
  recentCycles?: AutoRun["recentCycles"]
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const cycle = await runAutoCycle({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    settings,
    overlay: createUpgradeOverlay(),
    memory: createAutoMemory(),
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
    ...(recentCycles === undefined ? {} : { recentCycles }),
  });
  return { replay, lines, cycle };
};

const drag = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
  options: SUSHI_DRAG_OPTIONS,
});

const click = (point: { x: number; y: number }, times = 1): RecordedInput => ({
  op: "click",
  point,
  options:
    times === 1 ? SUSHI_CLICK_OPTIONS : { ...SUSHI_CLICK_OPTIONS, times },
});

/** Shop rows 0-8 bought once; Research 40 opens rows 0-17; Tier Vision (row 9) not owned. */
const noTierVision: SaveSpec = {
  rows: [". . . . . . . . . ."],
  upgrades: Object.fromEntries(
    Array.from({ length: 9 }, (_, p) => [idAt(p), 1]).filter(([id]) => id !== 0)
  ),
  research: 40,
  bucks: 100,
};

describe("cookTierClicks", () => {
  test("steps +1 per click and wraps from the max to 1", () => {
    expect(cookTierClicks(8, 10, 12)).toBe(2);
    expect(cookTierClicks(11, 3, 12)).toBe(4);
    expect(cookTierClicks(5, 5, 12)).toBe(0);
  });
});

describe("summaryLine", () => {
  test("renders every part a summary holds", () => {
    expect(
      summaryLine({
        start: 0,
        end: 125_000,
        result: "refused",
        progressBefore: 2e6,
        progressAfter: 3e6,
        highestTier: 31,
        newTiers: [30, 31],
        bestComboBefore: 692,
        bestComboAfter: 810,
        cycleCombo: 810,
        bucks: 1234.4,
        bucksPerHour: 99.6,
        fuel: 12,
        bottleneck: "slots",
        cooks: 4,
        merges: 1,
        windLifts: 2,
        saltLifts: 3,
        creations: [
          { tier: 29, count: 4 },
          { tier: 31, count: 1 },
        ],
        upgradesBought: [{ id: 6, level: 4 }],
        fireChanges: [{ column: 2, from: 1, to: 3 }],
        slotMoves: { done: 2, deferred: 1 },
        shakersUsed: [{ shaker: "salt", count: 1 }],
        unreadable: [{ position: 5, frame: "f.png" }],
        knowledgeLevels: [{ tier: 60, levels: 2 }],
        recordHold: { plannedCombo: 900, record: 810 },
        nextCycleAt: new Date(2026, 0, 1, 9, 5).getTime(),
        nextCycleWhy: "fuel",
      })
    ).toBe(
      "Cycle refused in 2 min 5 s; Progress 2.00e+6 -> 3.00e+6, highest Tier 31; bucks 1234 (100/h), 1 upgrade bought; fuel 12 (Slots is the Bottleneck); 4 Cooks, 1 Merge, 2 Wind lifts, 3 Salt lifts; Creations T29 x4 T31 x1; new Tiers T30 T31; best Combo 810 (record 692 -> 810); Record hold: planned Combo 900 against 810; Knowledge T60 +2; 1 Fire changed; 2 Slot moves, 1 deferred; Shakers salt x1; Unreadable Slots r0c5 (f.png); next Cycle at 09:05 — fuel"
    );
  });
});

describe("a Cycle without Tier Vision", () => {
  test("only shops: no Board read, no Cook, no drag; MOVE off; the next Cycle at the 60 min ceiling", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              gloveLook("off"),
              stationLook("sushi-tab"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [stationLook("upgrade-tab")],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [bannerLook([1]), stationLook("upgrade-tab")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [stationLook("sushi-tab"), gloveLook("off")] },
        ],
        [saveRead(dir, noTierVision)]
      )
    );

    expect(replay.input).toEqual([
      { op: "click", point: UPGRADE_TAB_POINT },
      { op: "click", point: scrollPoint(17) },
      { op: "click", point: SUSHI_TAB_POINT },
    ]);
    expect(cycle.nextRunAt).toBe(NOW + 60 * MIN);
    expect(cycle.summary.result).toBe("done");
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-auto: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      "sushi-auto: shop — saving for Must-have Sushi Tier Vision: 1808 bucks, 100 spendable; nothing else is bought until then",
      "sushi-auto: sleep 60 min — the next useful action: 60 min at most; Sushi Tier Vision is not owned, so Auto only shops until it is",
      expect.stringMatching(
        /^sushi-auto: Cycle done in 0 s; Progress 0 -> 0, highest Tier 0; bucks 100 \(0\/h\), 0 upgrades bought; fuel not reached; 0 Cooks, 0 Merges, 0 Wind lifts; no Creation; no new Tier; no Combo Meter; no Unreadable Slot; next Cycle at \d\d:\d\d — 60 min at most; Sushi Tier Vision is not owned, so Auto only shops until it is$/
      ),
    ]);
  });

  test("the Knowledge rate reads the Cycle summaries of the last 24 h", async () => {
    const asked: number[] = [];
    await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              gloveLook("off"),
              stationLook("sushi-tab"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [stationLook("upgrade-tab")],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [bannerLook([1]), stationLook("upgrade-tab")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [stationLook("sushi-tab"), gloveLook("off")] },
        ],
        [saveRead(dir, noTierVision)]
      ),
      {},
      (since) => {
        asked.push(since);
        return [];
      }
    );
    expect(asked).toEqual([NOW - 24 * 60 * MIN]);
  });
});

/** The read after a Cook: waits on the first empty Slot `at` to show a sushi. */
const cookLook = (
  previous: readonly string[],
  at: number,
  rows: readonly string[]
) => verifyLook(previous, [at], COOK_WAIT_MS, rows, rows === previous);

/** A merge's first verify read waits 1 250 + 1 500 ms with no lifts. */
const VERIFY = 2750;

/** Tier Vision owned, max Cook tier 4 (Superior Sushi Skillz 3): Tier 4 costs 52.3 fuel, cap 200. */
const playing = (spec: Partial<SaveSpec> & { rows: string[] }): SaveSpec => ({
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 5,
  cookTier: 2,
  ...spec,
});

/** Settings that keep the shop and the Fires out of a Recording. */
const noShop: SushiSettings = {
  letAutoBuyUpgrades: false,
  letAutoSetFires: false,
};

describe("a full Cycle", () => {
  test("Cook tier set, Cooks read, a Burst that frees a Slot for the last Cook, park, MOVE off; the next Cycle at the ceiling with the Board full", async () => {
    const b0 = ["4 4 . ."];
    const b1 = ["4 4 4 ."];
    const b2 = ["4 4 4 4"];
    const b3 = ["5 . 4 4"];
    const b4 = ["5 4 4 4"];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: click(COOK_TIER_SUSHI, 2),
          },
          { looks: [], input: click(COOK_BUTTON) },
          { looks: [cookLook(b0, 2, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 3, b2)], input: drag(1, 0) },
          {
            looks: [verifyLook(b2, [1, 0], VERIFY, b3)],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b3, 1, b4), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 160 }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([
      click(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(cycle.nextRunAt).toBe(NOW + 60 * MIN);
    expect(cycle.summary).toMatchObject({
      start: NOW,
      end: NOW,
      result: "done",
      progressBefore: 16,
      progressAfter: 40,
      highestTier: 5,
      newTiers: [],
      bestComboBefore: 0,
      bestComboAfter: 0,
      cycleCombo: null,
      bucks: 0,
      bottleneck: "fuel",
      cooks: 3,
      merges: 1,
      windLifts: 0,
      saltLifts: 0,
      // Three Cooks of Tier 4, one Merge onto a Tier 5.
      creations: [
        { tier: 4, count: 3 },
        { tier: 5, count: 1 },
      ],
      upgradesBought: [],
      fireChanges: [],
      slotMoves: { done: 0, deferred: 0 },
      shakersUsed: [],
      unreadable: [],
      knowledgeLevels: [],
      recordHold: null,
      nextCycleAt: NOW + 60 * MIN,
      nextCycleWhy: "60 min at most",
    });
    // 160 fuel less three Tier-4 Cooks of 52.28 each.
    expect(cycle.summary.fuel).toBeCloseTo(3.2, 0);
    expect(lines.at(-1)!.msg).toBe(`sushi-auto: ${summaryLine(cycle.summary)}`);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-auto: Fires left as they are — Let Auto set Fires is off",
      "sushi-auto: set the Cook tier to Tier 4 — Tier 4 is the highest at or below the max Cook tier (Tier 4) whose cost, 52 fuel, fits under the cap of 200; the fuel bar shows Tier 2; 2 clicks on the fuel bar's sushi",
      "sushi-auto: Cook Tier 4 into 2 empty Slots — nothing holds the next Cook: an empty Slot and 160 fuel of 52; each Cook's Tier is read, never predicted",
      "sushi-auto: Burst of 1 Merge — Priority Auto: the Merges worth the most Progress, Knowledge counted: 1 Slot freed for Cooks; Heat of the East Wind is not owned, so no Wind chains",
      "sushi-auto: cook — 2 Cooks of Tier 4, read: r0c2 T4, r0c3 T4",
      "sushi-auto: plan — 1 Merge: 1 Slot freed for Cooks",
      "sushi-auto: cook — 1 Cook of Tier 4, read: r0c1 T4",
      "sushi-auto: sleep 60 min — the next useful action: 60 min at most",
      expect.stringMatching(
        /^sushi-auto: Cycle done in 0 s; Progress 16 -> 40, highest Tier 5; bucks 0 \(164\/h\), 0 upgrades bought; fuel 3 \(fuel is the Bottleneck\); 3 Cooks, 1 Merge, 0 Wind lifts; Creations T4 x3 T5 x1; no new Tier; no Combo Meter; no Unreadable Slot; next Cycle at \d\d:\d\d — 60 min at most$/
      ),
    ]);
  });
});

describe("Cooks", () => {
  test("a Cook that comes out +1: the read Tier is what the Burst plans with, so the bonus sushi pairs up and frees a Slot", async () => {
    const b0 = ["5 . ."];
    const bonus = ["5 5 ."];
    const b2 = ["5 5 4"];
    const b3 = ["6 . 4"];
    const b4 = ["6 4 4"];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 1, bonus)], input: click(COOK_BUTTON) },
          { looks: [cookLook(bonus, 2, b2)], input: drag(1, 0) },
          {
            looks: [verifyLook(b2, [1, 0], VERIFY, b3)],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b3, 1, b4), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: cook — 2 Cooks of Tier 4, read: r0c1 T5, r0c2 T4 (1 came out higher: the Cook bonus, read, never predicted)"
    );
  });

  test("a Cook the screen does not show: one warn line, no more Cooks this Cycle", async () => {
    const b0 = ["5 . ."];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 1, b0), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52; no more Cooks this Cycle",
    ]);
  });
});

describe("Shakers", () => {
  // Salt and Saffron owned (Pepper not): every Tier made, so Salt lifts
  // every sushi at or below Tier 46 for sure. Three Slots, full, no pair:
  // no Cook (no fuel), no Burst.
  const b0 = ["46 40 5"];
  const b1 = ["47 41 6"];
  const shakerSave = playing({
    rows: b0,
    cookTier: 4,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 17: 1, 19: 1 },
    shakers: [3, 0, 2],
  });

  test("a Cycle with Salt, park and Saffron: each use confirmed by its count, the Board read after Salt matches its Prediction", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              firesLook(),
              panelLook([3, null, 2]),
            ],
            input: click(SHAKER_BUTTON.salt),
          },
          {
            looks: [
              panelConfirmLook([3, null, 2], 0, [2, null, 2]),
              verifyLook(b0, [0, 1, 2], SALT_WAIT_MS, b1),
              panelLook([2, null, 2]),
            ],
            input: click(SHAKER_BUTTON.saffron),
          },
          {
            looks: [
              panelConfirmLook([2, null, 2], 2, [2, null, 1]),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, shakerSave)]
      ),
      noShop
    );

    expect(replay.input).toEqual([
      click(SHAKER_BUTTON.salt),
      click(SHAKER_BUTTON.saffron),
    ]);
    const shakerLines = lines
      .map((l) => l.msg)
      .filter((m) => /^sushi-auto: (use |no )?(Salt|Pepper|Saffron)/.test(m));
    expect(shakerLines).toEqual([
      "sushi-auto: use Salt — Salt (3 left) on the full Board: 3 sushi at or below Tier 46 lift for sure, 3.0 lifts expected, one Combo of its own worth about 94",
      "sushi-auto: Salt — count 3 -> 2; read 3 lifts: 3 of 3 sure, 0 of 0 by chance (3.0 expected); its Combo 94",
      "sushi-auto: use Saffron — Saffron (2 left) on the parked Board: it pays hours of bucks at the parked Board's rate",
      "sushi-auto: Saffron — count 2 -> 1",
    ]);
    expect(lines.filter((l) => l.level !== "info")).toEqual([]);
    expect(cycle.summary).toMatchObject({
      result: "done",
      progressAfter: 2 ** 46 + 2 ** 40 + 2 ** 5,
      saltLifts: 3,
      shakersUsed: [
        { shaker: "salt", count: 1 },
        { shaker: "saffron", count: 1 },
      ],
    });
  });

  test("a free Saffron: the count stays, the bucks change", async () => {
    const { lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              firesLook(),
              panelLook([0, null, 2]),
              panelLook([0, null, 2]),
            ],
            input: click(SHAKER_BUTTON.saffron),
          },
          {
            looks: [
              panelConfirmLook([0, null, 2], 2, [0, null, 2], {
                before: 1,
                after: 2,
              }),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, shakerSave)]
      ),
      noShop
    );

    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: no Salt — no Salt use left"
    );
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: Saffron — a free use, the count stayed 2; the bucks changed"
    );
  });

  test("a Salt that changes nothing: one warn line, no more Shakers this Cycle", async () => {
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              firesLook(),
              panelLook([3, null, 2]),
            ],
            input: click(SHAKER_BUTTON.salt),
          },
          {
            looks: [
              panelConfirmLook([3, null, 2], 0, [3, null, 2]),
              verifyLook(b0, [0, 1, 2], SALT_WAIT_MS, b0, true),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, shakerSave)]
      ),
      noShop
    );

    expect(replay.input).toEqual([click(SHAKER_BUTTON.salt)]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: Salt — clicked, but neither its count (3) nor the Board changed: no more Shakers this Cycle",
    ]);
  });

  test("'Let Auto use Shakers' off: the panel is not read and no Shaker is clicked", async () => {
    const { replay } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, shakerSave)]
      ),
      { ...noShop, letAutoUseShakers: false }
    );

    expect(replay.input).toEqual([]);
  });
});

describe("the next-run time", () => {
  test("a Slot left empty and fuel short: the next Cycle when fuel reaches the Cook's cost", async () => {
    // 60 fuel (+4 s at 50/h) less one Tier-4 Cook (52.28) leaves 7.77;
    // 44.51 more at 50/h is 53.4 min, so 54 min.
    const b0 = ["5 . ."];
    const b1 = ["5 4 ."];
    const { cycle, lines } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 1, b1), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 60, cookTier: 4 }))]
      ),
      noShop
    );

    expect(cycle.nextRunAt).toBe(NOW + 54 * MIN);
    expect(lines.at(-2)!.msg).toBe(
      "sushi-auto: sleep 54 min — the next useful action: fuel for the next Cook of Tier 4 in 53 min"
    );
  });

  test("a Cycle that fails: one error line, the next Cycle in 5 min", async () => {
    const { replay, cycle, lines } = await run(
      recording(
        [
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: PAPER_STACK, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
            ],
            input: ESCAPE,
          },
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: PAPER_STACK, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
            ],
            input: ESCAPE,
          },
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: PAPER_STACK, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
            ],
            input: ESCAPE,
          },
          { looks: [] },
        ],
        [saveRead(dir, playing({ rows: ["5 . ."] }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([ESCAPE, ESCAPE, ESCAPE]);
    expect(cycle.nextRunAt).toBe(NOW + 5 * MIN);
    expect(cycle.summary.result).toBe("failed");
    expect(lines.at(-1)).toEqual({
      level: "error",
      msg: expect.stringMatching(
        /^sushi-auto: Cycle failed in 0 s; .*; next Cycle at \d\d:\d\d — the Cycle failed, so it is tried again in 5 min$/
      ),
    });
  });

  test("no Save: the Cycle fails before any input and comes back in 5 min", async () => {
    const { replay, cycle, lines } = await run(recording([{ looks: [] }]));

    expect(replay.input).toEqual([]);
    expect(cycle.nextRunAt).toBe(NOW + 5 * MIN);
    expect(lines[0]!.msg).toStartWith("sushi-auto: stop — no Save yet");
  });

  test("cancelled mid-Cycle: the cancel goes through, no next-run time", async () => {
    const token = createCancellationToken();
    const b0 = ["5 . ."];
    const replay = createReplayGame(
      recording(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 1, ["5 4 ."]), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 60, cookTier: 4 }))]
      ),
      { token }
    );
    const cycle = runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: noShop,
      overlay: createUpgradeOverlay(),
      memory: createAutoMemory(),
      log: () => {},
      now: () => NOW,
    });
    token.cancel();

    await expect(cycle).rejects.toBeInstanceOf(OperationCancelledError);
  });
});
