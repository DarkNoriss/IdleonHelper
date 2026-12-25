// Auto's Cycle on Recordings (#241, ADR 0012): a full Cycle, a Cycle
// without Tier Vision (shop only), a Cook that comes out +1, and the
// next-run time each returns.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/save-lag";
import type { ArrangementPick } from "@/shared/sushi/arrange";
import { formatBoard, parseBoard } from "@/shared/sushi/board";
import type { BurstStop } from "@/shared/sushi/burst-stop";
import {
  fuelCost,
  fuelGen,
  stationModelFromSave,
} from "@/shared/sushi/optimizer";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type {
  PlanningAnswer,
  PlanningRequest,
  PlanRequest,
} from "@/shared/sushi/planning";
import { comboMulti } from "@/shared/sushi/rules";
import { idAt, shopMetrics } from "@/shared/sushi/upgrades";
import type { SushiSettings } from "@/types/scripts";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  type CancellationToken,
  createCancellationToken,
  delay,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import {
  STATION_LABEL,
  TOWN_STATION,
  STEP_BACK_MS,
  STEP_OFF_MS,
} from "../../game-nav/world-7-town";
import { GAME_MENU, MAP_BUTTON } from "../../game-nav/world-map";
import {
  COOK_BUTTON,
  COOK_TIER_SUSHI,
  COOK_CHECK_READS,
  STALE_FUEL_DRIFT,
  COOK_FUEL_MARGIN,
  COOK_WAIT_MS,
  comboRecord,
  cookTierClicks,
  createAutoMemory,
  fuelAtMissedClick,
  GAME_PAUSE_MS,
  type AutoMemory,
  type AutoRun,
  runAutoCycle,
  shownCreations,
  summaryLine,
} from "./auto";
import {
  createSushiPlanning,
  inPlacePlanning,
  type SushiPlanning,
} from "./planning-thread";
import { SALT_SETTLE_MS, SALT_WAIT_MS, SHAKER_BUTTON } from "./shakers";
import { scrollPoint, upgradeButton } from "./shop";
import { SUSHI_TAB_LOOKS } from "./station";
import { settleTimeoutOf, VERIFY_TIMEOUT_MS } from "./sushi-modes";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";
import {
  bannerLook,
  boardLook,
  bucksTextLook,
  firesLook,
  fuelBarLook,
  fuelBarWaitLook,
  fuelTextLook,
  gloveLook,
  handleLook,
  lvConfirmLook,
  lvLook,
  panelConfirmLook,
  panelLook,
  readyLooks,
  recording,
  type SaveSpec,
  SUSHI_TAB_POINT,
  saveRead,
  slotPoint,
  stationLook,
  tabLateLook,
  tabLook,
  tabWaitLook,
  UPGRADE_TAB_POINT,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-auto-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const ESCAPE: RecordedInput = { op: "key", key: 27 };
const STEP_OFF: RecordedInput = {
  op: "key",
  key: 0x25,
  options: { holdTime: STEP_OFF_MS },
};
const MIN = 60_000;

const run = async (
  rec: Recording,
  settings: SushiSettings = {},
  recentCycles?: AutoRun["recentCycles"],
  memory = createAutoMemory(),
  planning?: SushiPlanning,
  extra: Partial<AutoRun> = {}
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
    memory,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
    ...(recentCycles === undefined ? {} : { recentCycles }),
    ...(planning === undefined ? {} : { planning }),
    ...extra,
  });
  return { replay, lines, cycle };
};

/**
 * In-place planning that keeps every request; `stand` may answer the n-th
 * plan request (from 1) in the planner's place.
 */
const keptPlanning = (
  stand?: (
    request: PlanRequest,
    n: number,
    token: CancellationToken
  ) => Promise<PlanningAnswer<PlanRequest>> | undefined
) => {
  const requests: PlanningRequest[] = [];
  let plans = 0;
  const planning: SushiPlanning = {
    answer: (request, token) => {
      requests.push(request);
      const instead =
        request.kind === "plan" ? stand?.(request, ++plans, token) : undefined;
      return (instead ?? inPlacePlanning.answer(request, token)) as never;
    },
    dispose: () => {},
  };
  /** The Priority and `held` of each plan's and Arrangement's objective. */
  const objectives = () =>
    requests.flatMap((r) =>
      (r.kind === "plan" || r.kind === "arrange") &&
      r.objective.kind === "priority"
        ? [
            {
              kind: r.kind,
              priority: r.objective.priority,
              held: r.objective.held,
            },
          ]
        : []
    );
  return { planning, requests, objectives };
};

/**
 * In-place planning whose held Bursts and Arrangements are planned with
 * Priority Auto's objective, as before ADR 0039: for the tests of the
 * Consolidation and the Arrangement's Swaps, recorded on those plans. Combo
 * first merges every pair a Burst can reach, the Stranded 10s included.
 */
const priorityAutoPlanning: SushiPlanning = {
  answer: (request, token) =>
    inPlacePlanning.answer(
      (request.kind === "plan" || request.kind === "arrange") &&
        request.objective.kind === "priority"
        ? { ...request, objective: { ...request.objective, priority: "auto" } }
        : request,
      token
    ) as never,
  dispose: () => {},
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

/** A click Auto sends with a count, even of 1 (the Cook-tier clicks). */
const clickTimes = (
  point: { x: number; y: number },
  times: number
): RecordedInput => ({
  op: "click",
  point,
  options: { ...SUSHI_CLICK_OPTIONS, times },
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

/** A Save with only the stats `comboRecord` reads. */
const recordSave = (record: number, receivedAt: number) =>
  ({ stats: [0, 0, 0, 0, 1, 0, 0, 0, record], receivedAt }) as never;

describe("shownCreations", () => {
  // #244 live pass 2: 87 Merges, about 40 of them re-planned at a Wind lift
  // the read did not show; counting their predicted lifts put the Combo at
  // 14570 where the game kept 13123, and T39-T41 at 8-10 Creations each
  // over the Save's Knowledge EXP.
  test("a mismatched Merge counts the Creations the read shows: the target and the lifts at or above their Tier, not a predicted lift the read lacks", () => {
    const step = {
      kind: "merge" as const,
      creations: [
        { tier: 40, position: 1 },
        { tier: 39, position: 2 },
        { tier: 38, position: 3 },
      ],
    };
    // r0c2 lifted one more than predicted (still made); r0c3 not lifted.
    const read = parseBoard([". 40 40 37"]);
    expect(shownCreations(step, read)).toEqual([
      { tier: 40, position: 1 },
      { tier: 39, position: 2 },
    ]);
    expect(shownCreations({ kind: "move" }, read)).toEqual([]);
    expect(shownCreations(step, parseBoard([". ? 39 38"]))).toEqual([
      { tier: 39, position: 2 },
      { tier: 38, position: 3 },
    ]);
  });
});

describe("comboRecord", () => {
  const save = recordSave;

  test("Auto's own record wins over an older Save's, and is dropped once a Save shows it", () => {
    const memory = createAutoMemory();
    memory.combo = { combo: 900, at: 2_000 };
    expect(comboRecord(save(692, 1_000), memory)).toBe(900);
    expect(memory.combo).not.toBeNull();
    expect(comboRecord(save(900, 3_000), memory)).toBe(900);
    expect(memory.combo).toBeNull();
  });

  test("a Save a cloud-write interval later that still does not show it wins", () => {
    const memory = createAutoMemory();
    memory.combo = { combo: 900, at: 2_000 };
    expect(comboRecord(save(692, 2_000 + 60 * MIN), memory)).toBe(692);
    expect(memory.combo).toBeNull();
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
        hold: {
          kind: "record",
          holding: true,
          filled: 45,
          owned: 100,
          plannedCombo: 900,
          record: 810,
        },
        cookTier: 36,
        longestWindChain: { predicted: 9, read: 7 },
        nextCycleAt: new Date(2026, 0, 1, 9, 5).getTime(),
        nextCycleWhy: "fuel",
      })
    ).toBe(
      "Cycle refused in 2 min 5 s; Progress 2.00e+6 -> 3.00e+6, highest Tier 31; bucks 1234 (100/h), 1 upgrade bought; fuel 12 (Slots is the Bottleneck); 4 Cooks, 1 Merge, 2 Wind lifts, 3 Salt lifts; Creations T29 x4 T31 x1; new Tiers T30 T31; best Combo 810 (record 692 -> 810); Record hold on: 45 of 100 Slots, planned Combo 900 against 810; longest Wind chain 9 predicted, 7 read; Knowledge T60 +2; 1 Fire changed; 2 Slot moves, 1 deferred; Shakers salt x1; Unreadable Slots r0c5 (f.png); next Cycle at 09:05 — fuel"
    );
  });
});

describe("a Cycle without Tier Vision", () => {
  test("no Board read: the Cycle summary's bucks per hour are the Save's Board's (#277)", async () => {
    const spec = { ...noTierVision, rows: ["5 4 . . . . . . . ."] };
    const save = saveRead(dir, spec);
    const { cycle } = await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("off"),
              tabLook("sushi"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [tabWaitLook("sushi", "upgrade")],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [bannerLook([1]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
        ],
        [save]
      )
    );

    const station = stationOf(save);
    expect(cycle.summary.bucksPerHour).toBeGreaterThan(0);
    expect(cycle.summary.bucksPerHour).toBeCloseTo(
      shopMetrics(station).bucksPerHour(station.upgradeLevels),
      9
    );
  });

  test("a shop visit that cannot get the SUSHI tab back fails the Cycle: no input after it, the next Cycle in 5 min (#314 live: the UPGRADE tab opened late and Auto played the Cycle on it)", async () => {
    /** Each try: the UPGRADE tab shows, a click on SUSHI, its icon never turns. */
    const sushiWaits = [
      tabWaitLook("upgrade", "upgrade", "sushi"),
      tabLateLook("upgrade", "upgrade", "sushi"),
    ];
    const stuckOnUpgrade: Recording["steps"] = Array.from(
      { length: SUSHI_TAB_LOOKS },
      (_, i) => ({
        looks: [...(i === 0 ? [] : sushiWaits), tabLook("upgrade")],
        input: { op: "click", point: SUSHI_TAB_POINT },
      })
    );
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("off"),
              tabLook("sushi"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [
              tabWaitLook("sushi", "sushi", "upgrade"),
              tabLateLook("sushi", "sushi", "upgrade"),
              tabLook("upgrade"),
            ],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          ...stuckOnUpgrade.slice(1),
          { looks: sushiWaits },
        ],
        [saveRead(dir, noTierVision)]
      ),
      {},
      undefined,
      createAutoMemory(),
      undefined,
      { pause: async () => {} }
    );

    expect(replay.input).toEqual([
      { op: "click", point: UPGRADE_TAB_POINT },
      ...Array.from({ length: SUSHI_TAB_LOOKS }, (): RecordedInput => ({
        op: "click",
        point: SUSHI_TAB_POINT,
      })),
    ]);
    expect(cycle.summary.result).toBe("failed");
    expect(cycle.nextRunAt).toBe(NOW + 5 * MIN);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: the SUSHI tab did not come back after shopping"
    );
    expect(cycle.work).toEqual({
      kind: "failed",
      why: "the SUSHI tab did not come back after shopping",
      mayTryAgain: true,
    });
  });

  test("the bucks on screen win over the Save's (ADR 0047): the shop spends from the read, the summary and memory keep the end read", async () => {
    const memory = createAutoMemory();
    const { lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("off"),
              tabLook("sushi"),
              bucksTextLook("1.5e3"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [handleLook(17), bannerLook([1]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          {
            looks: [
              tabWaitLook("upgrade", "sushi"),
              gloveLook("off"),
              bucksTextLook("1.51e3"),
            ],
          },
        ],
        [saveRead(dir, noTierVision)]
      ),
      {},
      undefined,
      memory
    );

    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: bucks — the screen shows 1.5e3 before the shop; Auto had counted 100: the count starts from the screen"
    );
    // At least the number shown less its third digit's place.
    expect(msgs).toContain(
      "sushi-auto: shop — saving for Must-have Sushi Tier Vision: 1808 bucks, 1490 spendable; nothing else is bought until then"
    );
    expect(msgs).toContain(
      "sushi-auto: bucks — the screen shows 1.51e3 at the Cycle's end; Auto had counted 1490: the count starts from the screen"
    );
    expect(cycle.summary.bucks).toBe(1500);
    expect(memory.bucks).toEqual({ bucks: 1500, at: NOW });
  });

  test("only shops: no Board read, no Cook, no drag; MOVE off; the next Cycle at the 60 min ceiling", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("off"),
              tabLook("sushi"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [handleLook(17), bannerLook([1]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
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
    expect(cycle.work).toEqual({ kind: "done" });
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-auto: shop — no Research gate remembered: the UPGRADE tab opens",
      "sushi-auto: Research gate — rows from 18 (Fastburn Fuel III) show a RESEARCH LV 41 banner",
      "sushi-auto: shop — saving for Must-have Sushi Tier Vision: 1808 bucks, 100 spendable; nothing else is bought until then",
      "sushi-auto: sleep 60 min — the next useful action: 60 min at most; Sushi Tier Vision is not owned, so Auto only shops until it is",
      expect.stringMatching(
        /^sushi-auto: Cycle done in 0 s; Progress 0 -> 0, highest Tier 0; bucks 100 \(0\/h\), 0 upgrades bought; fuel not reached; 0 Cooks, 0 Merges, 0 Wind lifts; no Creation; no new Tier; no Combo Meter; no Unreadable Slot; next Cycle at \d\d:\d\d — 60 min at most; Sushi Tier Vision is not owned, so Auto only shops until it is$/
      ),
    ]);
  });

  test("a click the count could pay for that changes nothing lowers the count below its cost, for this visit and the next Cycle on the same Save (#244 live: a trailing Save, 16 refused clicks a Cycle for five Cycles)", async () => {
    const shopSteps = (): Recording["steps"] => [
      {
        looks: [
          stationLook("sushi-tab"),
          tabLook("sushi"),
          gloveLook("off"),
          tabLook("sushi"),
        ],
        input: { op: "click", point: UPGRADE_TAB_POINT },
      },
      {
        looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
        input: { op: "click", point: scrollPoint(17) },
      },
    ];
    const memory = createAutoMemory();
    const first = await run(
      recording(
        [
          ...shopSteps(),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(9) },
          },
          {
            looks: [handleLook(9), lvLook(0, 0)],
            input: { op: "click", point: upgradeButton(0) },
          },
          {
            looks: [lvConfirmLook(0, 0, 0), bannerLook([]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, { ...noTierVision, bucks: 2000 })]
      ),
      {},
      undefined,
      memory
    );

    expect(first.lines.map((l) => l.msg).slice(2, 5)).toEqual([
      "sushi-auto: buy — Must-have Sushi Tier Vision for 1808 of 2000 bucks",
      "sushi-auto: re-plan — Sushi Tier Vision Lv 1: one click on row 9's UPGRADE changed nothing in 1000 ms; no banner or max seen, so the bucks are below its cost: Auto counts 1806 until a newer Save (the Save trails the game); not clicked again this visit",
      "sushi-auto: shop — saving for Must-have Combo Meter (with Sushi Tier Vision, Salt Shaker, Customer Surcharge II first): 72001 bucks, 1806 spendable; nothing else is bought until then",
    ]);
    expect(first.cycle.summary.bucks).toBeLessThan(1808);

    // The next Cycle on the same Save does not click the row again.
    const again = await run(
      recording(
        [
          ...shopSteps(),
          {
            looks: [handleLook(17), bannerLook([1]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, { ...noTierVision, bucks: 2000 })]
      ),
      {},
      undefined,
      memory
    );
    expect(again.replay.input).not.toContainEqual({
      op: "click",
      point: upgradeButton(0),
    });
    expect(again.cycle.summary.bucks).toBeLessThan(1808);
    // A Cycle that changes nothing keeps the count's time: its change's,
    // not the Cycle's end (#318).
    const noVisit = (): Recording["steps"] => [
      {
        looks: [
          stationLook("sushi-tab"),
          tabLook("sushi"),
          gloveLook("off"),
          gloveLook("off"),
        ],
      },
    ];
    await run(
      recording(noVisit(), [saveRead(dir, { ...noTierVision, bucks: 2000 })]),
      {},
      undefined,
      memory,
      undefined,
      { now: () => NOW + 10 * MIN }
    );
    expect(memory.bucks).toEqual({ bucks: expect.any(Number), at: NOW });

    // A Save received a cloud-write interval after that change wins, though
    // it came during a later Cycle: the count would otherwise never hear of
    // the bucks the Board earns (#318 live: 1.49e+34 for an hour of
    // back-to-back Cycles).
    const later = await run(
      recording(noVisit(), [
        saveRead(dir, {
          ...noTierVision,
          bucks: 100,
          receivedAt: NOW + CLOUD_WRITE_INTERVAL_MS + 1,
        }),
      ]),
      {},
      undefined,
      memory,
      undefined,
      { now: () => NOW + 11 * MIN }
    );
    expect(later.replay.input).toEqual([]);
    expect(later.cycle.summary.bucks).toBe(100);
    expect(memory.bucks).toBeNull();
  });

  test("the Knowledge rate reads the Cycle summaries of the last 24 h", async () => {
    const asked: number[] = [];
    await run(
      recording(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("off"),
              tabLook("sushi"),
            ],
            input: { op: "click", point: UPGRADE_TAB_POINT },
          },
          {
            looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
            input: { op: "click", point: scrollPoint(17) },
          },
          {
            looks: [handleLook(17), bannerLook([1]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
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

describe("the shop visit skipped on the remembered Research gate (#305)", () => {
  /** A visit that reads the banner on row 18 (Research 41) and buys nothing. */
  const visit = (): Recording["steps"] => [
    {
      looks: [
        stationLook("sushi-tab"),
        tabLook("sushi"),
        gloveLook("off"),
        tabLook("sushi"),
      ],
      input: { op: "click", point: UPGRADE_TAB_POINT },
    },
    {
      looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
      input: { op: "click", point: scrollPoint(17) },
    },
    {
      looks: [handleLook(17), bannerLook([1]), tabLook("upgrade")],
      input: { op: "click", point: SUSHI_TAB_POINT },
    },
    { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
  ];
  /** A Cycle that does not open the tab: the station, MOVE off, MOVE off again. */
  const noVisit = (): Recording["steps"] => [
    {
      looks: [
        stationLook("sushi-tab"),
        tabLook("sushi"),
        gloveLook("off"),
        gloveLook("off"),
      ],
    },
  ];
  const gate = (at: number, research = 40) => ({
    firstLocked: 18,
    saveResearch: research,
    at,
  });
  const opened = (input: readonly RecordedInput[]) =>
    input.some(
      (i) =>
        i.op === "click" &&
        i.point.x === UPGRADE_TAB_POINT.x &&
        i.point.y === UPGRADE_TAB_POINT.y
    );

  test("no gate remembered: the Cycle visits and remembers the banner's gate; the next Cycle on the same Save, with too few bucks, leaves the tab shut", async () => {
    const memory = createAutoMemory();
    const first = await run(
      recording(visit(), [saveRead(dir, noTierVision)]),
      {},
      undefined,
      memory
    );
    expect(opened(first.replay.input)).toBe(true);
    expect(memory.shopGate).toEqual(gate(NOW));

    const again = await run(
      recording(noVisit(), [saveRead(dir, noTierVision)]),
      {},
      undefined,
      memory,
      undefined,
      { now: () => NOW + 59 * MIN }
    );
    expect(again.replay.input).toEqual([]);
    expect(again.lines.map((l) => l.msg).slice(0, 1)).toEqual([
      "sushi-auto: shop skipped — saving for Must-have Sushi Tier Vision: 1808 bucks, 100 spendable; nothing else is bought until then; Research gate read 59 min ago, the UPGRADE tab stays shut",
    ]);
    expect(again.cycle.summary.result).toBe("done");
    expect(memory.shopGate).toEqual(gate(NOW));
  });

  test("a remembered gate and bucks that fit the pick: the Cycle visits and clicks it", async () => {
    const memory = createAutoMemory();
    memory.shopGate = gate(NOW);
    const { replay } = await run(
      recording(
        [
          ...visit().slice(0, 2),
          {
            looks: [handleLook(17), bannerLook([1])],
            input: { op: "click", point: scrollPoint(9) },
          },
          {
            looks: [handleLook(9), lvLook(0, 0)],
            input: { op: "click", point: upgradeButton(0) },
          },
          {
            looks: [lvConfirmLook(0, 0, 0), bannerLook([]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, { ...noTierVision, bucks: 2000 })]
      ),
      {},
      undefined,
      memory
    );
    expect(replay.input).toContainEqual({
      op: "click",
      point: upgradeButton(0),
    });
  });

  test("the gate may have changed: a Save with higher Research makes the Cycle visit", async () => {
    const memory = createAutoMemory();
    memory.shopGate = gate(NOW, 39);
    const { replay, lines } = await run(
      recording(visit(), [saveRead(dir, noTierVision)]),
      {},
      undefined,
      memory
    );
    expect(opened(replay.input)).toBe(true);
    expect(lines[0]?.msg).toBe(
      "sushi-auto: shop — the Save's Research rose from 39 to 40 since the gate was read 0 min ago: the UPGRADE tab opens"
    );
    expect(memory.shopGate).toEqual(gate(NOW));
  });

  test("a gate 60 min old stays shut when no row it locks would be bought (#318 live: the refresh opened the tab and did nothing)", async () => {
    const memory = createAutoMemory();
    memory.shopGate = gate(NOW - 60 * MIN);
    const { replay, lines } = await run(
      recording(noVisit(), [saveRead(dir, noTierVision)]),
      {},
      undefined,
      memory
    );
    expect(replay.input).toEqual([]);
    expect(lines[0]?.msg).toBe(
      "sushi-auto: shop skipped — saving for Must-have Sushi Tier Vision: 1808 bucks, 100 spendable; nothing else is bought until then; Research gate read 60 min ago, and no row it locks would be bought either: the UPGRADE tab stays shut"
    );
    expect(memory.shopGate).toEqual(gate(NOW - 60 * MIN));
  });

  test("a visit whose gate came from the Save leaves no gate remembered, so the next Cycle visits", async () => {
    const memory = createAutoMemory();
    memory.shopGate = gate(NOW, 39);
    const { replay } = await run(
      recording(
        [
          ...visit().slice(0, 2),
          {
            // No banner where the Save puts one, nor on the last page.
            looks: [handleLook(17), bannerLook([])],
            input: { op: "click", point: scrollPoint(40) },
          },
          {
            looks: [handleLook(40), bannerLook([]), tabLook("upgrade")],
            input: { op: "click", point: SUSHI_TAB_POINT },
          },
          { looks: [tabWaitLook("upgrade", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, noTierVision)]
      ),
      {},
      undefined,
      memory
    );
    expect(opened(replay.input)).toBe(true);
    expect(memory.shopGate).toBeNull();
  });
});

/** The read after a Cook: waits on the first empty Slot `at` to show a sushi. */
const cookLook = (
  previous: readonly string[],
  at: number,
  rows: readonly string[]
) => verifyLook(previous, [at], COOK_WAIT_MS, rows, rows === previous);

/** A merge's first verify read waits 1 250 + 1 500 ms with no lifts. */
const VERIFY = VERIFY_TIMEOUT_MS;

/** Tier Vision owned, max Cook tier 4 (Superior Sushi Skillz 3): Tier 4 costs 52.3 fuel, cap 200. */
const playing = (spec: Partial<SaveSpec> & { rows: string[] }): SaveSpec => ({
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 5,
  cookTier: 2,
  ...spec,
});

/** The station a recorded Save holds. */
const stationOf = (save: ReturnType<typeof saveRead>) =>
  parseSushiStation(JSON.parse(readFileSync(save.answer!.file, "utf8")))!;

/** Settings that keep the shop and the Fires out of a Recording. */
const noShop: SushiSettings = {
  letAutoBuyUpgrades: false,
  letAutoSetFires: false,
};

describe("a full Cycle", () => {
  test("a Board read with most sushi unlabelled while the UPGRADE tab shows ends the Cycle before any input (#314 live: 13 Fires, 2 Cooks and a Saffron went to the UPGRADE tab)", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(["? ? . ."]),
              tabLook("upgrade"),
            ],
          },
        ],
        [saveRead(dir, playing({ rows: ["5 4 . ."] }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([]);
    expect(cycle.summary.result).toBe("failed");
    expect(cycle.nextRunAt).toBe(NOW + 5 * MIN);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: stop — the Board read came from the UPGRADE tab, not the SUSHI tab"
    );
  });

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
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(2),
              firesLook(),
            ],
            input: click(COOK_TIER_SUSHI, 2),
          },
          { looks: [fuelBarLook(4)], input: click(COOK_BUTTON) },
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
    expect(cycle.work).toEqual({ kind: "done" });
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
      hold: null,
      nextCycleAt: NOW + 60 * MIN,
      nextCycleWhy: "60 min at most",
    });
    // The bucks per hour of the Board read last, not the Save's (#277).
    expect(cycle.summary.bucksPerHour).toBeCloseTo(
      shopMetrics(stationOf(saveRead(dir, playing({ rows: b4 })))).bucksPerHour(
        stationOf(saveRead(dir, playing({ rows: b0 }))).upgradeLevels
      ),
      9
    );
    // 160 fuel less three Tier-4 Cooks of 52.28 each.
    expect(cycle.summary.fuel).toBeCloseTo(3.2, 0);
    expect(lines.at(-1)!.msg).toBe(`sushi-auto: ${summaryLine(cycle.summary)}`);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-auto: Fires left as they are — Let Auto set Fires is off",
      "sushi-auto: set the Cook tier to Tier 4 — Tier 4 is the highest at or below the max Cook tier (Tier 4) whose cost, 52 fuel, fits under the cap of 200; the fuel bar shows Tier 2; 2 clicks on the fuel bar's sushi",
      "sushi-auto: Cook Tier 4 into 2 empty Slots — nothing holds the next Cook: an empty Slot and 160 fuel of 52; each Cook's Tier is read, never predicted",
      "sushi-auto: Burst of 1 Merge — Priority Auto: the Merges worth the most Progress, Knowledge counted: 1 Slot freed for Cooks; Heat of the East Wind is not owned, so no Wind chains",
      "sushi-auto: cook — 2 Cooks of Tier 4, read: r0c2 T4, r0c3 T4",
      "sushi-auto: plan — 1 Merge: 1 Slot freed for Cooks; steps 1. merge r0c1 onto r0c0, 0 lifts",
      "sushi-auto: Burst — 1 Merge",
      "sushi-auto: cook — 1 Cook of Tier 4, read: r0c1 T4",
      "sushi-auto: sleep 60 min — the next useful action: 60 min at most",
      expect.stringMatching(
        /^sushi-auto: Cycle done in 0 s; Progress 16 -> 40, highest Tier 5; bucks 0 \(452\/h\), 0 upgrades bought; fuel 3 \(fuel is the Bottleneck\); 3 Cooks, 1 Merge, 0 Wind lifts; Creations T4 x3 T5 x1; no new Tier; no Combo Meter; no Unreadable Slot; next Cycle at \d\d:\d\d — 60 min at most$/
      ),
    ]);
  });
});

describe("planning off the Bun main thread (#258, ADR 0014)", () => {
  /** The full Cycle's Recording: Cooks, one Burst, park. */
  const fullCycle = () => {
    const b0 = ["4 4 . ."];
    const b1 = ["4 4 4 ."];
    const b2 = ["4 4 4 4"];
    const b3 = ["5 . 4 4"];
    const b4 = ["5 4 4 4"];
    return recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(2), firesLook()],
          input: click(COOK_TIER_SUSHI, 2),
        },
        { looks: [fuelBarLook(4)], input: click(COOK_BUTTON) },
        { looks: [cookLook(b0, 2, b1)], input: click(COOK_BUTTON) },
        { looks: [cookLook(b1, 3, b2)], input: drag(1, 0) },
        {
          looks: [verifyLook(b2, [1, 0], VERIFY, b3)],
          input: click(COOK_BUTTON),
        },
        { looks: [cookLook(b3, 1, b4), gloveLook("off")] },
      ],
      [saveRead(dir, playing({ rows: b0, fuel: 160 }))]
    );
  };

  test("the planning worker plays the Cycle the thread plays: the same input, summary and lines, and every plan asked of it", async () => {
    const here = await run(fullCycle(), noShop);
    const kinds: string[] = [];
    const worker = createSushiPlanning({
      workerPath: new URL(
        "../../../workers/sushi-planning.worker.ts",
        import.meta.url
      ),
      log: (_, msg) => kinds.push(`warn ${msg}`),
    });
    const counted: SushiPlanning = {
      answer: (request, token) => {
        kinds.push(request.kind);
        return worker.answer(request, token);
      },
      dispose: worker.dispose,
    };
    try {
      const off = await run(
        fullCycle(),
        noShop,
        undefined,
        createAutoMemory(),
        counted
      );
      expect(off.replay.input).toEqual(here.replay.input);
      expect(off.cycle).toEqual(here.cycle);
      expect(off.lines).toEqual(here.lines);
    } finally {
      worker.dispose();
    }
    // The next steps at the start, the hold (null: no Wind, no Combo Meter),
    // the Bursts' plans, the next steps at the end.
    expect(kinds).toEqual([
      "next-steps",
      "hold",
      "plan",
      "plan",
      "plan",
      "next-steps",
    ]);
  });

  test("a Stop while a plan is pending ends the Cycle at once: the cancel goes through", async () => {
    const token = createCancellationToken();
    const replay = createReplayGame(fullCycle(), { token });
    /** A plan that is never answered: only the cancel ends the wait. */
    const stuck: SushiPlanning = {
      answer: (_, t) =>
        new Promise((_resolve, reject) => {
          t.onCancel(() => reject(new OperationCancelledError()));
        }),
      dispose: () => {},
    };
    const cycle = runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: noShop,
      overlay: createUpgradeOverlay(),
      memory: createAutoMemory(),
      log: () => {},
      now: () => NOW,
      planning: stuck,
    });
    await Bun.sleep(50);
    // At once, without a clock (ADR 0043): the Run ends before any timer due
    // at the cancel gets to run.
    const order: string[] = [];
    setTimeout(() => order.push("a timer"), 0);
    token.cancel();
    await expect(cycle).rejects.toBeInstanceOf(OperationCancelledError);
    order.push("the end");
    expect(order[0]).toBe("the end");
  });
});

describe("Cooks", () => {
  test("a Cook that comes out +1 (Quality Freshness owned): the read Tier is what the Burst plans with, so the bonus sushi pairs up and frees a Slot", async () => {
    const b0 = ["5 . ."];
    const bonus = ["5 5 ."];
    const b2 = ["5 5 4"];
    const b3 = ["6 . 4"];
    const b4 = ["6 4 4"];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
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
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 165,
              cookTier: 4,
              upgrades: { 43: 1, 6: 3, 7: 1 },
            })
          ),
        ]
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

  test("a Cook above the Cook tier plus the Cook bonus: the fuel bar is not on the Tier Auto set, one warn line with the Tier the bar shows, kept for the next Cycle, no more Cooks this Cycle", async () => {
    // No Quality Freshness, no Knowledge: a Tier-4 Cook makes Tier 4 only.
    const b0 = ["5 . ."];
    const memory = createAutoMemory();
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 1, ["5 6 ."]), fuelBarLook(6)],
            input: drag(0, 1),
          },
          // The park puts the Tier 6 first.
          {
            looks: [
              verifyLook(["5 6 ."], [0, 1], 1500, ["6 5 ."]),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      noShop,
      undefined,
      memory
    );

    expect(replay.input).toEqual([click(COOK_BUTTON), drag(0, 1)]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — Tier 6 came out at r0c1, above the Cook tier 4 and its Cook bonus of 0 Tiers: the fuel bar shows Tier 6; no more Cooks this Cycle",
    ]);
    // #244 pass 6: the Cook's info line does not call it the Cook bonus.
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: cook — 1 Cook of Tier 4, read: r0c1 T6 (1 off the Cook tier: the fuel bar was not on it)"
    );
    // #244 pass 4: the next Cycle counts from the bar, not the trailing Save's 4.
    expect(memory.cookTier).toEqual({ tier: 6, at: NOW });
  });

  test("a Cook the screen does not show: one warn line, no more Cooks this Cycle", async () => {
    const b0 = ["5 . ."];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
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
      "sushi-auto: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52, 0 generated since the last fuel read; no more Cooks this Cycle",
    ]);
  });
});

describe("Shakers", () => {
  // Salt and Saffron owned (Pepper not): every Tier made, so Salt lifts
  // every sushi at or below Tier 46 for sure. Three Slots, full, no pair:
  // no Cook (no fuel), no Burst.
  const b0 = ["46 40 5"];
  const b1 = ["47 41 6"];
  /** Salt's wait for its 3 sure lifts: one engine step, then the pop-in. */
  const SALT_CHAIN_WAIT = SALT_SETTLE_MS;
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
              fuelBarLook(4),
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
      `sushi-auto: Salt — count 3 -> 2; read 3 lifts: 3 of 3 sure, 0 of 0 by chance (3.0 expected); its Combo 94; Salt wait ${SALT_CHAIN_WAIT} ms for 3 lifts, ended after 0 ms with 3 seen`,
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

  test("Salt's lifts that land after its first read are waited out before the next action (#205)", async () => {
    // The first read answers on r0c0's lift; the wait read on the last
    // sure lift, r0c2, sees the rest land.
    const partly = ["47 40 5"];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
              panelLook([3, null, 2]),
            ],
            input: click(SHAKER_BUTTON.salt),
          },
          {
            looks: [
              panelConfirmLook([3, null, 2], 0, [2, null, 2]),
              verifyLook(b0, [0, 1, 2], SALT_WAIT_MS, partly),
              verifyLook(partly, [2], SALT_CHAIN_WAIT, b1),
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
    expect(lines.map((l) => l.msg)).toContain(
      `sushi-auto: Salt — count 3 -> 2; read 3 lifts: 3 of 3 sure, 0 of 0 by chance (3.0 expected); its Combo 94; Salt wait ${SALT_CHAIN_WAIT} ms for 3 lifts, ended after 0 ms with 3 seen`
    );
  });

  test("Saffron's bucks count for the shop (#244 live: 2e35 bucks sat unspent for 60 min): round(1 + Sasaphrax) hours at the bucks/hr, carried to the next Cycle on the same Save", async () => {
    const memory = createAutoMemory();
    const first = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
              panelLook([0, null, 2]),
              panelLook([0, null, 2]),
            ],
            input: click(SHAKER_BUTTON.saffron),
          },
          {
            looks: [
              panelConfirmLook([0, null, 2], 2, [0, null, 1]),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, { ...shakerSave, bucks: 1000 })]
      ),
      noShop,
      undefined,
      memory
    );
    const { bucks, bucksPerHour } = first.cycle.summary;
    expect(bucksPerHour).toBeGreaterThan(0);
    // No Sasaphrax Saffron level: one hour of bucks.
    expect(bucks / (1000 + bucksPerHour)).toBeCloseTo(1, 9);

    const again = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, { ...shakerSave, bucks: 1000 })]
      ),
      { ...noShop, letAutoUseShakers: false },
      undefined,
      memory
    );
    expect(again.cycle.summary.bucks / bucks).toBeCloseTo(1, 9);
  });

  test("Saffron's bucks are rated on the parked Board on screen, not the Save's Board (ADR 0047: the game pays by the Board it holds)", async () => {
    const { cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b1),
              fuelBarLook(4),
              firesLook(),
              panelLook([0, null, 2]),
              panelLook([0, null, 2]),
            ],
            input: click(SHAKER_BUTTON.saffron),
          },
          {
            looks: [
              panelConfirmLook([0, null, 2], 2, [0, null, 1]),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, { ...shakerSave, bucks: 1000 })]
      ),
      noShop
    );
    const station = stationOf(saveRead(dir, { ...shakerSave, bucks: 1000 }));
    const saveRate = shopMetrics(station).bucksPerHour(station.upgradeLevels);
    const { bucks, bucksPerHour } = cycle.summary;
    // The summary's rate is the Board on screen's; it is not the Save's.
    expect(bucksPerHour / saveRate).not.toBeCloseTo(1, 3);
    expect(bucks / (1000 + bucksPerHour)).toBeCloseTo(1, 9);
  });

  test("Shake N' Bake's fuel stops at the fuel cap (#244 live: Auto counted 4e12 fuel under a 4.3e10 cap, so the Advisor filled the Board on paper and slept 60 min)", async () => {
    const saffronCycle = (upgrades: Record<number, number>) =>
      run(
        recording(
          [
            {
              looks: [
                ...readyLooks(),
                boardLook(b0),
                fuelBarLook(4),
                firesLook(),
                panelLook([0, null, 2]),
                panelLook([0, null, 2]),
              ],
              input: click(SHAKER_BUTTON.saffron),
            },
            {
              looks: [
                panelConfirmLook([0, null, 2], 2, [0, null, 1]),
                gloveLook("off"),
              ],
            },
          ],
          [saveRead(dir, { ...shakerSave, fuel: 1e30, upgrades })]
        ),
        noShop
      );
    const plain = await saffronCycle(shakerSave.upgrades!);
    const baked = await saffronCycle({ ...shakerSave.upgrades, 20: 100 });

    expect(plain.cycle.summary.fuel).toBeLessThan(1e30);
    expect(baked.cycle.summary.fuel).toBe(plain.cycle.summary.fuel);
  });

  test("a free Saffron: the count stays, the bucks change", async () => {
    const { lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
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
              fuelBarLook(4),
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
              fuelBarLook(4),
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
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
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
              { op: "look", target: STATION_LABEL, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
              { op: "look", target: GAME_MENU, sightings: [] },
            ],
            input: ESCAPE,
          },
          {
            looks: [
              { op: "waitFor", target: GAME_MENU, sightings: [] },
              {
                op: "look",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
            ],
            input: STEP_OFF,
          },
          {
            looks: [
              {
                op: "waitFor",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
            ],
            input: {
              op: "key",
              key: 0x27,
              options: { holdTime: STEP_BACK_MS },
            },
          },
          {
            looks: [
              {
                op: "waitFor",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
            ],
            input: {
              op: "key",
              key: 0x25,
              options: { holdTime: STEP_OFF_MS },
            },
          },
          {
            looks: [
              { op: "waitFor", target: GAME_MENU, sightings: [] },
              {
                op: "look",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
              stationLook("closed"),
              { op: "look", target: STATION_LABEL, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
              { op: "look", target: GAME_MENU, sightings: [] },
            ],
            input: ESCAPE,
          },
          {
            looks: [
              { op: "waitFor", target: GAME_MENU, sightings: [] },
              {
                op: "look",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
              stationLook("closed"),
              { op: "look", target: STATION_LABEL, sightings: [] },
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
              { op: "look", target: GAME_MENU, sightings: [] },
            ],
            input: ESCAPE,
          },
          {
            looks: [
              { op: "waitFor", target: GAME_MENU, sightings: [] },
              {
                op: "look",
                targets: TOWN_STATION,
                sightings: { label: [], stack: [] },
              },
            ],
          },
        ],
        [saveRead(dir, playing({ rows: ["5 . ."] }))]
      ),
      noShop
    );

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      { op: "key", key: 0x27, options: { holdTime: STEP_BACK_MS } },
      { op: "key", key: 0x25, options: { holdTime: STEP_OFF_MS } },
      ESCAPE,
      ESCAPE,
    ]);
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
    expect(cycle.work).toEqual({
      kind: "failed",
      why: expect.stringContaining("no Save yet"),
      mayTryAgain: true,
    });
  });

  test("a Priority the station cannot play leaves the Bursts out, and the rest of the Cycle is done", async () => {
    const { cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(["5 . ."]),
              fuelBarLook(2),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, playing({ rows: ["5 . ."], fuel: 1 }))]
      ),
      { ...noShop, letScriptPickCookTier: false, priority: "combo-record" }
    );
    expect(cycle.summary.result).toBe("refused");
    expect(cycle.work).toEqual({ kind: "done" });
  });

  test("cancelled mid-Cycle: the cancel goes through, no next-run time", async () => {
    const token = createCancellationToken();
    const b0 = ["5 . ."];
    const replay = createReplayGame(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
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

describe("the Combo window", () => {
  test("a re-plan after the Combo window ran out starts a new Combo: the two Merges' Combos are not added up into a false record", async () => {
    // Combo Meter owned, Priority Push tier (no Record hold), no fuel to Cook.
    // The first Merge reads +1, so the Board is planned again: 10 s later,
    // past the 5.6 s Combo window. The 3 + 3 Merge (Combo 4) only paid while
    // it was counted onto the first Merge's 6 for a record past 7; on its own
    // it frees a Slot no fuel can fill, so the Board is parked.
    const b0 = ["5 5 3 3 ."];
    const bumped = ["7 . 3 3 ."];
    const parked = ["7 3 3 . ."];
    const token = createCancellationToken();
    const replay = createReplayGame(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: drag(1, 0),
          },
          {
            looks: [
              verifyLook(b0, [1, 0], VERIFY, bumped),
              verifyLook(bumped, [0], 1250, bumped, true),
            ],
            input: drag(3, 1),
          },
          {
            looks: [verifyLook(bumped, [3, 1], 1500, parked), gloveLook("off")],
          },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 0,
              cookTier: 4,
              upgrades: { 43: 1, 6: 3, 39: 1 },
              bestCombo: 7,
            })
          ),
        ]
      ),
      { token }
    );
    let t = NOW;
    let dragged = false;
    const game = new Proxy(replay.game, {
      get(target, prop) {
        const value = Reflect.get(target, prop) as unknown;
        if (typeof value !== "function") {
          return value;
        }
        return async (...args: unknown[]) => {
          if (prop === "readSlots" && dragged) {
            dragged = false;
            t += 10_000;
          }
          const result = await (value as (...a: unknown[]) => unknown).apply(
            target,
            args
          );
          if (prop === "drag") {
            dragged = true;
          }
          return result;
        };
      },
    });
    const memory = createAutoMemory();
    const lines: string[] = [];
    const cycle = await runAutoCycle({
      game,
      save: bindSave(replay.save, token),
      token,
      settings: { ...noShop, priority: "push-tier" },
      overlay: createUpgradeOverlay(),
      memory,
      log: (_, msg) => lines.push(msg),
      now: () => t,
    });

    expect(replay.input).toEqual([drag(1, 0), drag(3, 1)]);
    // The first Merge's Combo (6) on its own, never added up with a later
    // Merge's: the record 7 stands and Auto remembers no record of its own.
    expect(lines).toContain(
      "sushi-auto: Burst ended — the Combo window ran out before the re-plan"
    );
    // Each Burst's line (map #323): the first Burst's Merge and its Combo.
    expect(lines).toContain("sushi-auto: Burst — 1 Merge, Combo 6");
    expect(cycle.summary).toMatchObject({
      bestComboBefore: 7,
      bestComboAfter: 7,
      cycleCombo: 6,
      merges: 1,
    });
    expect(memory.combo).toBeNull();
  });
});

describe("a record Auto just made (#264)", () => {
  test("counts at once: the Cycle summary's bucks per hour carry the new record's Combo multi, and the summary keeps the fuel bar's Tier", async () => {
    // Combo Meter owned, Priority Push tier (no hold), no fuel to Cook: one
    // Merge of 5 + 5 makes a Combo of 6, past the Save's best of 3.
    const b0 = ["5 5 . . ."];
    const b1 = ["6 . . . ."];
    const save = saveRead(
      dir,
      playing({
        rows: b0,
        fuel: 0,
        cookTier: 4,
        upgrades: { 43: 1, 6: 3, 39: 1 },
        bestCombo: 3,
      })
    );
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: drag(1, 0),
          },
          { looks: [verifyLook(b0, [1, 0], VERIFY, b1), gloveLook("off")] },
        ],
        [save]
      ),
      { ...noShop, priority: "push-tier" }
    );

    expect(replay.input).toEqual([drag(1, 0)]);
    expect(cycle.summary).toMatchObject({
      bestComboBefore: 3,
      bestComboAfter: 6,
      cycleCombo: 6,
      cookTier: 4,
    });
    // The bucks are the read Board's (#277): the 6 the Merge made, a Tier
    // past the Save's highest 5.
    const station = stationOf(
      saveRead(
        dir,
        playing({
          rows: b1,
          upgrades: { 43: 1, 6: 3, 39: 1 },
          highestTierEver: 6,
          bestCombo: 3,
        })
      )
    );
    const levels = station.upgradeLevels;
    expect(cycle.summary.bucksPerHour).toBeCloseTo(
      shopMetrics(station, 6).bucksPerHour(levels),
      9
    );
    expect(
      cycle.summary.bucksPerHour / shopMetrics(station).bucksPerHour(levels)
    ).toBeCloseTo(comboMulti(6) / comboMulti(3), 9);
  });
});

describe("the bucks per hour of a Save that trails the screen (#277)", () => {
  test("the Cycle summary's bucks per hour are the read Board's, not the Save's (pass 6: 3.2e34/h shown, 1.42e35/hr in the game)", async () => {
    // No fuel: one Merge of 5 + 5 leaves a 6 the Save never shows this
    // Cycle (its Combo of 6 is under the best of 700).
    const b0 = ["5 5 . . ."];
    const b1 = ["6 . . . ."];
    const spec = {
      fuel: 0,
      cookTier: 4,
      upgrades: { 43: 1, 6: 3, 39: 1 },
      bestCombo: 700,
    };
    const save = saveRead(dir, playing({ rows: b0, ...spec }));
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: drag(1, 0),
          },
          { looks: [verifyLook(b0, [1, 0], VERIFY, b1), gloveLook("off")] },
        ],
        [save]
      ),
      { ...noShop, priority: "push-tier" }
    );

    expect(replay.input).toEqual([drag(1, 0)]);
    const trailing = stationOf(save);
    const shown = stationOf(
      saveRead(dir, playing({ rows: b1, ...spec, highestTierEver: 6 }))
    );
    const levels = trailing.upgradeLevels;
    expect(cycle.summary.bucksPerHour).toBeCloseTo(
      shopMetrics(shown).bucksPerHour(levels),
      9
    );
    expect(cycle.summary.bucksPerHour).not.toBeCloseTo(
      shopMetrics(trailing).bucksPerHour(levels),
      9
    );
  });
});

describe("the Record hold (#252)", () => {
  // Combo Meter owned (no Wind): the Board cooked full with Tier 4 plans a
  // Burst of Combo 11 or more, past the best Combo of 3.
  test("a hold Cycle: one Cook leaves a Slot empty, so the pairs wait unmerged for the full-Board Burst", async () => {
    const b0 = ["4 4 4 . ."];
    const b1 = ["4 4 4 4 ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 3, b1), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              upgrades: { 43: 1, 6: 3, 39: 1 },
              bestCombo: 3,
            })
          ),
        ]
      ),
      noShop
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-auto: Record hold: 3 of 5 Slots, planned \d+ vs best 3 — /
      )
    );
    expect(msgs).toContain(
      "sushi-auto: Record hold — 1 Slot still empty: no Burst this Cycle, the Board fills for a Combo record"
    );
    expect(cycle.summary.hold).toEqual({
      kind: "record",
      holding: true,
      filled: 4,
      owned: 5,
      plannedCombo: expect.any(Number),
      record: 3,
    });
    expect(cycle.summary.hold!.plannedCombo!).toBeGreaterThan(3);
    expect(cycle.summary.merges).toBe(0);
    expect(msgs.at(-1)).toContain(
      "; Record hold on: 4 of 5 Slots, planned Combo"
    );
  });

  test("an unreachable record: Auto Bursts as before and keeps no hold", async () => {
    // Fuel for three Cooks: two fill the Board, a Merge frees a Slot for the third.
    const b0 = ["4 4 4 . ."];
    const b1 = ["4 4 4 4 ."];
    const b2 = ["4 4 4 4 4"];
    const b3 = ["5 . 4 4 4"];
    const b4 = ["5 4 4 4 4"];
    const kept = keptPlanning();
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 4, b2)], input: drag(1, 0) },
          {
            looks: [verifyLook(b2, [1, 0], VERIFY, b3)],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b3, 1, b4), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 165,
              cookTier: 4,
              upgrades: { 43: 1, 6: 3, 39: 1 },
              bestCombo: 1000,
            })
          ),
        ]
      ),
      noShop,
      undefined,
      createAutoMemory(),
      kept.planning
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(cycle.summary.hold).toMatchObject({
      kind: "record",
      holding: false,
      record: 1000,
    });
    // No hold: the Bursts keep Priority Auto's objective (ADR 0039).
    const objectives = kept.objectives();
    expect(objectives.length).toBeGreaterThan(0);
    for (const o of objectives) {
      expect(o).toMatchObject({ kind: "plan", priority: "auto", held: false });
    }
  });

  test("the record Burst: the last Cook fills the Board, Salt goes first, then one Burst; Auto keeps the new best Combo", async () => {
    const b0 = ["40 40 5 5 ."];
    const full = ["40 40 5 5 4"];
    const salted = ["41 41 6 6 5"];
    const b3 = ["42 . 6 6 5"];
    const b4 = ["42 . 7 . 5"];
    const b5 = ["42 . 5 . 7"];
    const parked = ["42 7 5 . ."];
    const memory = createAutoMemory();
    const token = createCancellationToken();
    const replay = createReplayGame(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 4, full), panelLook([3, null, null])],
            input: click(SHAKER_BUTTON.salt),
          },
          {
            looks: [
              panelConfirmLook([3, null, null], 0, [2, null, null]),
              verifyLook(full, [0, 1, 2, 3, 4], SALT_WAIT_MS, salted),
            ],
            input: drag(1, 0),
          },
          {
            looks: [verifyLook(salted, [1, 0], VERIFY, b3)],
            input: drag(3, 2),
          },
          // Pepper is not owned, Salt went: the panel read finds nothing to use; then the park.
          {
            looks: [
              verifyLook(b3, [3, 2], VERIFY, b4),
              panelLook([2, null, null]),
            ],
            input: drag(4, 2),
          },
          { looks: [verifyLook(b4, [4, 2], VERIFY, b5)], input: drag(4, 1) },
          {
            looks: [
              verifyLook(b5, [4, 1], VERIFY, parked),
              panelLook([2, null, null]),
              gloveLook("off"),
            ],
          },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: { 43: 1, 6: 3, 17: 1, 39: 1 },
              shakers: [3, 0, 0],
              bestCombo: 10,
            })
          ),
        ]
      ),
      { token }
    );
    const lines: string[] = [];
    const kept = keptPlanning();
    const cycle = await runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: noShop,
      overlay: createUpgradeOverlay(),
      memory,
      log: (_, msg) => lines.push(msg),
      now: () => NOW,
      planning: kept.planning,
    });

    // The Record hold's one Burst is played Combo first, as before ADR 0039;
    // the round after it, no longer held, with Priority Auto's objective.
    const objectives = kept.objectives();
    expect(objectives[0]).toMatchObject({
      kind: "plan",
      priority: "combo-record",
    });
    expect(objectives.at(-1)).toMatchObject({ kind: "plan", priority: "auto" });
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(SHAKER_BUTTON.salt),
      drag(1, 0),
      drag(3, 2),
      drag(4, 2),
      drag(4, 1),
    ]);
    expect(lines).toContain(
      "sushi-auto: Burst for a Combo record — the Board is full: Salt first, then one Burst, Combo score first"
    );
    // Salt's own Combo (41 + 41 + 6 + 6 + 5) beats the Burst's (42 + 7).
    expect(cycle.summary).toMatchObject({
      bestComboBefore: 10,
      bestComboAfter: 99,
      cycleCombo: 99,
      merges: 2,
      saltLifts: 5,
      hold: { kind: "record", holding: false, filled: 3, owned: 5, record: 10 },
    });
    expect(memory.combo).toEqual({ combo: 99, at: NOW });
  });
});

describe("the Fill hold and the Wind's Cook tier (#261, ADR 0015)", () => {
  /** Heat of the East Wind owned (id 29), Combo Meter not. */
  const WIND = { 43: 1, 6: 3, 29: 1 };
  /** The player's Cook tier on the bar: the Fill hold alone. */
  const barTier: SushiSettings = { ...noShop, letScriptPickCookTier: false };

  test("a held Cycle: the Cook leaves a Slot empty, so the pair of 4s waits unmerged for the full Board", async () => {
    const b0 = ["4 4 4 . ."];
    const b1 = ["4 4 4 4 ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 3, b1), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, fuel: 60, cookTier: 4, upgrades: WIND })
          ),
        ]
      ),
      barTier
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-auto: Fill hold: 3 of 5 Slots — with Heat of the East Wind owned, a Burst on a full Board has no empty Slot to cut a Wind chain/
      )
    );
    expect(msgs).toContain(
      "sushi-auto: Fill hold — 1 Slot still empty: no Burst until the Board is full, so the Wind chains run on a Board with no gaps"
    );
    expect(cycle.summary).toMatchObject({
      cooks: 1,
      merges: 0,
      hold: {
        kind: "fill",
        holding: true,
        filled: 4,
        owned: 5,
        plannedCombo: null,
        record: 0,
      },
    });
    // 60 - 52.28 fuel left, 50 an hour: the fuel for the last empty Slot comes
    // before 90% of the cap of 200.
    expect(cycle.nextRunAt).toBe(NOW + 54 * MIN);
    // With no Cook rate budget (#267) the next Cycle comes for the next
    // Cook's fuel; past the 1-minute floor the Cycle did not stay for it.
    expect(cycle.summary.nextCycleWhy).toBe(
      "fuel for the next Cook of Tier 4 in 53 min"
    );
    expect(msgs.at(-1)).toContain("; Fill hold on: 4 of 5 Slots; ");
  });

  /** The held Cycle below, its Burst played to its end and parked. */
  const heldCycle = () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const b4 = ["8 . 6 7 ."];
    const parked = ["8 7 6 . ."];
    return recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(4), firesLook()],
          input: click(COOK_BUTTON),
        },
        { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
        { looks: [verifyLook(full, [4, 3], VERIFY, b2)], input: drag(1, 2) },
        {
          looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
          input: drag(3, 2),
        },
        { looks: [verifyLook(b3, [3, 2], VERIFY, b4)], input: drag(3, 1) },
        { looks: [verifyLook(b4, [3, 1], VERIFY, parked), gloveLook("off")] },
      ],
      [
        saveRead(
          dir,
          playing({
            rows: b0,
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: WIND,
          })
        ),
      ]
    );
  };
  const HELD_INPUT = [
    click(COOK_BUTTON),
    drag(4, 3),
    drag(1, 2),
    drag(3, 2),
    drag(3, 1),
  ];

  test("the Cook fills the Board: the Bursts play with the Priority's objective, the Wind lifts, then the Cycle holds again", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const b4 = ["8 . 6 7 ."];
    const parked = ["8 7 6 . ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          // The park: the 7 and the 6 move left.
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(3, 2),
          },
          { looks: [verifyLook(b3, [3, 2], VERIFY, b4)], input: drag(3, 1) },
          { looks: [verifyLook(b4, [3, 1], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(3, 2),
      drag(3, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: Burst on the full Board — Fill hold: Bursts Combo score first, the Priority's objective as the tie-break"
    );
    expect(msgs).toContain(
      "sushi-auto: Fill hold — 2 Slots still empty: no Burst until the Board is full, so the Wind chains run on a Board with no gaps"
    );
    expect(cycle.summary).toMatchObject({
      cooks: 1,
      merges: 2,
      windLifts: 1,
      hold: { kind: "fill", holding: true, filled: 3, owned: 5 },
    });
  });

  describe("the two-Burst stop (ADR 0048)", () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const save = () =>
      saveRead(
        dir,
        playing({
          rows: b0,
          fuel: 60,
          cookTier: 4,
          highestTierEver: 63,
          upgrades: WIND,
        })
      );
    /** A forecasting worker that answers each held Burst's stop with `stop`. */
    const forecastingWith = (stop: BurstStop | null) => {
      const asked: PlanningRequest[] = [];
      const forecasting: SushiPlanning = {
        answer: (request) => {
          asked.push(request);
          return Promise.resolve(stop) as never;
        },
        dispose: () => {},
      };
      return { asked, forecasting };
    };
    /** The Burst's first plan is its first Merge alone, so it has a second. */
    const firstMergeAlone = () =>
      keptPlanning((request, n, token) =>
        n === 1
          ? inPlacePlanning
              .answer(request, token)
              .then((r) =>
                r.kind === "plan" ? { ...r, steps: r.steps.slice(0, 1) } : r
              )
          : undefined
      ).planning;
    const stopAt = (plans: number, of: number): BurstStop => ({
      plans,
      of,
      picked: { plans, now: 1.15e18, next: 1.7e18 },
      full: { plans: of, now: 1.16e18, next: 5e15 },
    });

    test("the held Burst stops after the plan its stop picked: the sushi it leaves are kept for the next Burst", async () => {
      const { asked, forecasting } = forecastingWith(stopAt(1, 2));
      const planning = firstMergeAlone();
      const { replay, lines, cycle } = await run(
        recording(
          [
            {
              looks: [
                ...readyLooks(),
                boardLook(b0),
                fuelBarLook(4),
                firesLook(),
              ],
              input: click(COOK_BUTTON),
            },
            { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
            { looks: [verifyLook(full, [4, 3], VERIFY, b2), gloveLook("off")] },
          ],
          [save()]
        ),
        barTier,
        undefined,
        createAutoMemory(),
        planning,
        { forecasting }
      );

      // The pair of 6s the whole Burst would Merge stays on the Board.
      expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3)]);
      // Asked once, as the Burst started, on the Arrangement's forecast.
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({
        kind: "burst-stop",
        cookTier: 4,
        burst: { kind: "ends" },
      });
      const msgs = lines.map((l) => l.msg);
      expect(msgs).toContainEqual(
        expect.stringMatching(
          /^sushi-auto: Burst — 1 Merge, \d+ Wind lifts?; stopped after plan 1 of 2: \+1\.15e\+18 now and \+1\.70e\+18 forecast next, against \+1\.16e\+18 and \+5\.00e\+15 played to the end; \d+ sushi left unlifted at or under the Cook band \(Tier 5\), kept for the next Burst$/
        )
      );
      expect(cycle.summary.burstStops).toEqual([
        {
          played: 1,
          plans: 1,
          of: 2,
          now: 1.15e18,
          next: 1.7e18,
          fullNow: 1.16e18,
          fullNext: 5e15,
        },
      ]);
      expect(msgs.at(-1)).toContain(
        "; held Burst stopped after plan 1 of 2: +1.15e+18 now and +1.70e+18 forecast next, against +1.16e+18 and +5.00e+15 played to the end; "
      );
    });

    test("a stop still forecast at a plan end it weighs: the Burst waits for it rather than play past it", async () => {
      const forecasting: SushiPlanning = {
        answer: () =>
          new Promise((resolve) =>
            setTimeout(() => resolve(stopAt(1, 2) as never), 20)
          ),
        dispose: () => {},
      };
      const { replay, cycle } = await run(
        recording(
          [
            {
              looks: [
                ...readyLooks(),
                boardLook(b0),
                fuelBarLook(4),
                firesLook(),
              ],
              input: click(COOK_BUTTON),
            },
            { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
            {
              looks: [verifyLook(full, [4, 3], VERIFY, b2), gloveLook("off")],
            },
          ],
          [save()]
        ),
        barTier,
        undefined,
        createAutoMemory(),
        firstMergeAlone(),
        { forecasting }
      );
      expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3)]);
      expect(cycle.summary.burstStops).toMatchObject([
        { played: 1, plans: 1, of: 2 },
      ]);
    });

    test("a stop at the forecast's last plan end cuts nothing: the Burst plays on while its plans Merge", async () => {
      const { forecasting } = forecastingWith(stopAt(1, 1));
      const { replay, lines, cycle } = await run(
        heldCycle(),
        barTier,
        undefined,
        createAutoMemory(),
        firstMergeAlone(),
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines.map((l) => l.msg)).toContainEqual(
        expect.stringContaining(
          "; played to its end, plan 1 of 1: +1.15e+18 now and +1.70e+18 forecast next, more than a stop after any of the plans before"
        )
      );
      expect(cycle.summary.burstStops).toMatchObject([
        { played: 2, plans: 1, of: 1 },
      ]);
    });

    test("no stop (a forecast of one plan): the Burst plays to its end, as before", async () => {
      const { forecasting } = forecastingWith(null);
      const { replay, cycle } = await run(
        heldCycle(),
        barTier,
        undefined,
        createAutoMemory(),
        undefined,
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(cycle.summary.burstStops).toEqual([]);
    });

    test("a forecast that fails: the Burst plays to its end and says so", async () => {
      const forecasting: SushiPlanning = {
        answer: () => Promise.reject(new Error("worker gone")),
        dispose: () => {},
      };
      const { replay, lines } = await run(
        heldCycle(),
        barTier,
        undefined,
        createAutoMemory(),
        undefined,
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines).toContainEqual({
        level: "warn",
        msg: "sushi-auto: Burst stop — the next Burst's forecast failed (worker gone): the Burst plays to its end",
      });
    });

    test("the stop's forecasts go to the forecasting worker, never the Burst's planning (ADR 0014)", async () => {
      const { planning, requests } = keptPlanning();
      const { forecasting, asked } = forecastingWith(null);
      await run(heldCycle(), barTier, undefined, createAutoMemory(), planning, {
        forecasting,
      });
      expect(requests.map((r) => r.kind)).not.toContain("burst-stop");
      expect(asked.map((r) => r.kind)).toEqual(["burst-stop"]);
    });
  });

  describe("the second staircase's start (ADR 0060)", () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const save = (rows: string[]) =>
      saveRead(
        dir,
        playing({
          rows,
          fuel: 60,
          cookTier: 4,
          highestTierEver: 63,
          upgrades: WIND,
        })
      );
    /** Planning whose Arrangement moved the staircase: its Burst is `drags`, one plan. */
    const movedTo = (drags: readonly (readonly [number, number])[]) => {
      const kept: PlanningRequest[] = [];
      const planning: SushiPlanning = {
        answer: async (request, token) => {
          kept.push(request);
          const answer = await inPlacePlanning.answer(request, token);
          if (request.kind !== "arrange") {
            return answer as never;
          }
          const pick = answer as ArrangementPick;
          const steps = drags.map(([from, to]) => ({
            ...pick.picked.forecast.steps[0]!,
            from,
            to,
          }));
          return {
            ...pick,
            picked: {
              ...pick.picked,
              forecast: {
                ...pick.picked.forecast,
                steps,
                planEnds: [steps.length],
              },
            },
            staircase: {
              planned: 3,
              start: 2,
              progress: 1.73e18,
              plannedProgress: 1.42e18,
            },
          } as never;
        },
        dispose: () => {},
      };
      return { planning, kept };
    };
    const noStop: SushiPlanning = {
      answer: () => Promise.resolve(null) as never,
      dispose: () => {},
    };
    const play = (
      rec: Recording,
      planning: SushiPlanning,
      forecasting = noStop
    ) =>
      run(rec, barTier, undefined, createAutoMemory(), planning, {
        forecasting,
      });
    const plansAsked = (kept: readonly PlanningRequest[]) =>
      kept.flatMap((r) => (r.kind === "plan" ? [formatBoard(r.board)] : []));

    test("a moved start: the held Burst plays the forecast's Merges, not the planner's, and says why", async () => {
      // The planner Merges the 4s first; the forecast only the 6s.
      const b2 = ["8 . 7 5 4"];
      const { planning, kept } = movedTo([[1, 2]]);
      const { replay, lines } = await play(
        recording(
          [
            {
              looks: [
                ...readyLooks(),
                boardLook(b0),
                fuelBarLook(4),
                firesLook(),
              ],
              input: click(COOK_BUTTON),
            },
            { looks: [cookLook(b0, 4, full)], input: drag(1, 2) },
            {
              looks: [verifyLook(full, [1, 2, 3, 4], VERIFY, b2)],
              input: drag(2, 1),
            },
            {
              looks: [verifyLook(b2, [2, 1], VERIFY, ["8 7 . 5 4"])],
              input: drag(3, 2),
            },
            {
              looks: [verifyLook(["8 7 . 5 4"], [3, 2], VERIFY, ["8 7 5 . 4"])],
              input: drag(4, 3),
            },
            {
              looks: [
                verifyLook(["8 7 5 . 4"], [4, 3], VERIFY, ["8 7 5 4 ."]),
                gloveLook("off"),
              ],
            },
          ],
          [save(b0)]
        ),
        planning
      );
      expect(replay.input[1]).toEqual(drag(1, 2));
      // The planner is asked only once the forecast's Merges are made.
      expect(plansAsked(kept)[0]).toEqual(formatBoard(parseBoard(b2)));
      expect(lines.map((l) => l.msg)).toContain(
        "sushi-auto: arrange — the second staircase starts at r0c2, not r0c3: +1.73e+18 Progress over the whole Burst, against +1.42e+18"
      );
    });

    test("a read that differs from the forecast: the rest of its Merges is played on the Board as read, and the stop counts them as one plan", async () => {
      const { planning, kept } = movedTo([
        [4, 3],
        [1, 2],
      ]);
      // The first Merge shows a 9 where the 8 was: a mismatch, not a drop.
      const b2 = ["9 6 6 5 ."];
      const b3 = ["9 . 7 6 ."];
      const { replay, lines, cycle } = await play(
        recording(
          [
            {
              looks: [
                ...readyLooks(),
                boardLook(b0),
                fuelBarLook(4),
                firesLook(),
              ],
              input: click(COOK_BUTTON),
            },
            { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
            {
              looks: [
                verifyLook(full, [4, 3], VERIFY, b2),
                verifyLook(b2, [0], settleTimeoutOf({ lifts: [] }), b2, true),
              ],
              input: drag(1, 2),
            },
            {
              looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
              input: drag(3, 2),
            },
            {
              looks: [verifyLook(b3, [3, 2], VERIFY, ["9 . 6 7 ."])],
              input: drag(3, 1),
            },
            {
              looks: [
                verifyLook(["9 . 6 7 ."], [3, 1], VERIFY, ["9 7 6 . ."]),
                gloveLook("off"),
              ],
            },
          ],
          [save(b0)]
        ),
        planning,
        {
          answer: () =>
            Promise.resolve({
              plans: 1,
              of: 2,
              picked: { plans: 1, now: 1.15e18, next: 1.7e18 },
              full: { plans: 2, now: 1.16e18, next: 5e15 },
            } satisfies BurstStop) as never,
          dispose: () => {},
        }
      );
      expect(replay.input.slice(1, 3)).toEqual([drag(4, 3), drag(1, 2)]);
      expect(lines.map((l) => l.msg)).toContainEqual(
        expect.stringContaining("the read differs from the Prediction at r0c0")
      );
      // Stopped after the forecast's first plan, both its Merges made.
      expect(plansAsked(kept)).toEqual([]);
      expect(cycle.summary.burstStops).toMatchObject([
        { played: 1, plans: 1, of: 2 },
      ]);
    });

    test("a forecast the Board no longer takes: the planner plays the Burst, as before", async () => {
      const { planning } = movedTo([[0, 1]]);
      const { replay, lines } = await play(heldCycle(), planning);
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines.map((l) => l.msg)).toContain(
        "sushi-auto: Burst — the Board as read no longer takes the forecast's next Merges: the planner plays the rest of the Burst"
      );
    });

    test("only Priority Auto asks for it: the Combo record Priority keeps the planner's own Burst", async () => {
      const asked = async (settings: SushiSettings) => {
        const { planning, requests } = keptPlanning();
        await heldFull(planning, settings);
        return requests.filter((r) => r.kind === "arrange");
      };
      expect(await asked(barTier)).toMatchObject([
        { staircase: { cookTier: 4 } },
      ]);
      const [record] = await asked({ ...barTier, priority: "combo-record" });
      expect(record).toBeDefined();
      expect(record).not.toHaveProperty("staircase");
    });
  });

  test("Pepper goes on the held full Board before its Burst (#244: a Fill-hold Cycle never ends on a full Board, so Pepper after the Bursts never went)", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const b4 = ["8 . 6 7 ."];
    const parked = ["8 7 6 . ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 4, full), panelLook([null, 2, null])],
            input: click(SHAKER_BUTTON.pepper),
          },
          {
            looks: [panelConfirmLook([null, 2, null], 1, [null, 1, null])],
            input: drag(4, 3),
          },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(3, 2),
          },
          { looks: [verifyLook(b3, [3, 2], VERIFY, b4)], input: drag(3, 1) },
          { looks: [verifyLook(b4, [3, 1], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: { ...WIND, 18: 1 },
              shakers: [0, 2, 0],
            })
          ),
        ]
      ),
      barTier
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(SHAKER_BUTTON.pepper),
      drag(4, 3),
      drag(1, 2),
      drag(3, 2),
      drag(3, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(/^sushi-auto: use Pepper — Pepper \(2 left\)/)
    );
    expect(msgs).toContain("sushi-auto: Pepper — count 2 -> 1");
    expect(cycle.summary).toMatchObject({
      shakersUsed: [{ shaker: "pepper", count: 1 }],
    });
  });

  test("the Consolidation (#275, ADR 0019): after the held Burst, the pair of Stranded 10s Merges (no chain) before the park", async () => {
    // As above, with the highest Tier ever 14 (limit 8) and a pair of 10s
    // the Burst leaves alone: a Merge of them frees a Slot no fuel fills.
    const b0 = ["8 6 6 4 . 10 10"];
    const full = ["8 6 6 4 4 10 10"];
    const b2 = ["8 6 6 5 . 10 10"];
    const b3 = ["8 . 7 6 . 10 10"];
    const b4 = ["8 . 7 6 . 11 ."];
    const b5 = ["11 . 7 6 . 8 ."];
    const parked = ["11 8 7 6 . . ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(6, 5),
          },
          // The park after it: the 11 goes first, the 8 next to it.
          { looks: [verifyLook(b3, [6, 5], VERIFY, b4)], input: drag(5, 0) },
          { looks: [verifyLook(b4, [5, 0], VERIFY, b5)], input: drag(5, 1) },
          { looks: [verifyLook(b5, [5, 1], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 14,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      priorityAutoPlanning
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(6, 5),
      drag(5, 0),
      drag(5, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: Consolidation — 1 Merge of Stranded sushi: r0c6 T10 onto r0c5; 1 Slot freed; Tier limit 8 -> 8"
    );
    const consolidated = msgs.findIndex((m) =>
      m.startsWith("sushi-auto: Consolidation")
    );
    // Right after the held Burst and its line, which counts the sushi it left
    // unlifted at or under the Cook band (map #323); no fuel for a Cook, so
    // the hold, then the park.
    expect(msgs[consolidated - 1]).toBe(
      "sushi-auto: Burst — 2 Merges, 1 Wind lift; 0 sushi left unlifted at or under the Cook band (Tier 5)"
    );
    expect(msgs[consolidated - 2]).toStartWith("sushi-auto: Wind chain —");
    expect(msgs[consolidated + 1]).toBe(
      "sushi-auto: Fill hold — 3 Slots still empty: no Burst until the Board is full, so the Wind chains run on a Board with no gaps"
    );
    expect(msgs[consolidated + 2]).toStartWith("sushi-auto: park —");
    expect(cycle.summary).toMatchObject({
      result: "done",
      merges: 3,
      windLifts: 1,
      consolidation: { merges: 1, limitBefore: 8, limitAfter: 8 },
    });
  });

  test("a Consolidation Merge the read shows did not take is not counted: the summary and the line count only the Merges that took", async () => {
    // As the Consolidation above, but the read after the drag shows the 10
    // gone from r0c6 and r0c5 still a 10: no 11 was made.
    const b0 = ["8 6 6 4 . 10 10"];
    const full = ["8 6 6 4 4 10 10"];
    const b2 = ["8 6 6 5 . 10 10"];
    const b3 = ["8 . 7 6 . 10 10"];
    const b4 = ["8 . 7 6 . 10 ."];
    const b5 = ["10 . 7 6 . 8 ."];
    const parked = ["10 8 7 6 . . ."];
    /** The Consolidation's step: a Merge with no Wind chain. */
    const noLift = { lifts: [] };
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(6, 5),
          },
          {
            looks: [
              verifyLook(b3, [6, 5], VERIFY, b4),
              // The settle read on r0c5, where the read differs: no change.
              verifyLook(b4, [5], settleTimeoutOf(noLift), b4, true),
            ],
            input: drag(5, 0),
          },
          { looks: [verifyLook(b4, [5, 0], VERIFY, b5)], input: drag(5, 1) },
          { looks: [verifyLook(b5, [5, 1], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 14,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      priorityAutoPlanning
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(6, 5),
      drag(5, 0),
      drag(5, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: Consolidation — no Merge of Stranded sushi took: the read after 1 drag differs from the Prediction; Tier limit 8 -> 8"
    );
    expect(cycle.summary).toMatchObject({
      result: "done",
      consolidation: { merges: 0, limitBefore: 8, limitAfter: 8 },
    });
    expect(summaryLine(cycle.summary)).toContain(
      "; Consolidation 0 Merges, Tier limit 8; "
    );
  });

  test("the Consolidation comes right after the held Burst, before any Cook: the fuel left Cooks into the Slots the Burst and the Consolidation freed (#275, ADR 0019)", async () => {
    // As above, with fuel for one more Cook after the Board is cooked full.
    const b0 = ["8 6 6 4 . 10 10"];
    const full = ["8 6 6 4 4 10 10"];
    const b2 = ["8 6 6 5 . 10 10"];
    const b3 = ["8 . 7 6 . 10 10"];
    const b4 = ["8 . 7 6 . 11 ."];
    const b5 = ["8 4 7 6 . 11 ."];
    const p1 = ["11 4 7 6 . 8 ."];
    const p2 = ["11 8 7 6 . 4 ."];
    const parked = ["11 8 7 6 4 . ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(6, 5),
          },
          {
            looks: [verifyLook(b3, [6, 5], VERIFY, b4)],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b4, 1, b5)], input: drag(5, 0) },
          { looks: [verifyLook(b5, [5, 0], VERIFY, p1)], input: drag(5, 1) },
          { looks: [verifyLook(p1, [5, 1], VERIFY, p2)], input: drag(5, 4) },
          { looks: [verifyLook(p2, [5, 4], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 120,
              cookTier: 4,
              highestTierEver: 14,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      priorityAutoPlanning
    );

    // No Cook between the last held Burst's Merge and the Consolidation's;
    // the Cook after it goes into the Slot the Burst freed, then the park.
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(6, 5),
      click(COOK_BUTTON),
      drag(5, 0),
      drag(5, 1),
      drag(5, 4),
    ]);
    const msgs = lines.map((l) => l.msg);
    const consolidated = msgs.findIndex((m) =>
      m.startsWith("sushi-auto: Consolidation —")
    );
    const cookedAfter = msgs.findIndex((m) =>
      m.startsWith("sushi-auto: cook — 1 Cook of Tier 4, read: r0c1 T4")
    );
    expect(consolidated).toBeGreaterThan(-1);
    expect(cookedAfter).toBeGreaterThan(consolidated);
    expect(cycle.summary).toMatchObject({
      result: "done",
      cooks: 2,
      merges: 3,
      consolidation: { merges: 1, limitBefore: 8, limitAfter: 8 },
    });
  });

  /**
   * As above, with Combo Meter owned and a best Combo of 3, which the Fill
   * hold's forecast on the Board cooked full beats; `planning` answers.
   */
  const heldFull = (
    planning: SushiPlanning,
    settings: SushiSettings = barTier
  ) => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const b4 = ["8 . 6 7 ."];
    const parked = ["8 7 6 . ."];
    return run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
          {
            looks: [verifyLook(full, [4, 3], VERIFY, b2)],
            input: drag(1, 2),
          },
          {
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
            input: drag(3, 2),
          },
          { looks: [verifyLook(b3, [3, 2], VERIFY, b4)], input: drag(3, 1) },
          { looks: [verifyLook(b4, [3, 1], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: { ...WIND, 39: 1 },
              bestCombo: 3,
            })
          ),
        ]
      ),
      settings,
      undefined,
      createAutoMemory(),
      planning
    );
  };

  test("every held Burst is played Combo first (ADR 0039): its plans and its Arrangement's forecast with the Combo record Priority's objective, held, whatever the forecast against the record", async () => {
    const kept = keptPlanning();
    const { replay, lines, cycle } = await heldFull(kept.planning);

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(3, 2),
      drag(3, 1),
    ]);
    const objectives = kept.objectives();
    expect(objectives.map((o) => o.kind)).toContain("arrange");
    expect(objectives.map((o) => o.kind)).toContain("plan");
    for (const o of objectives) {
      expect(o).toMatchObject({ priority: "combo-record", held: true });
    }
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: Burst on the full Board — Fill hold: Bursts Combo score first, the Priority's objective as the tie-break"
    );
    // The forecast no longer switches the Burst to the record's one Burst.
    expect(msgs.filter((m) => m.includes("Burst for a Combo record"))).toEqual(
      []
    );
    expect(cycle.summary).toMatchObject({ merges: 2, windLifts: 1 });
  });

  test('a held Burst plays on past a "Burst ended" re-plan: it is not cut to the record Burst\'s one Burst (ADR 0039)', async () => {
    // The first plan makes one Merge; the next plan says the Burst ended.
    const kept = keptPlanning((request, n, token) =>
      n === 1
        ? inPlacePlanning
            .answer(request, token)
            .then((first) =>
              first.kind === "plan"
                ? { ...first, steps: first.steps.slice(0, 1) }
                : first
            )
        : n === 2
          ? Promise.resolve({
              kind: "burst-ended",
              reason: "the Combo window ran out",
            })
          : undefined
    );
    const { replay, lines, cycle } = await heldFull(kept.planning);

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(3, 2),
      drag(3, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: Burst ended — the Combo window ran out"
    );
    // The re-plan after it is still Combo first, from a Combo of 0.
    const plans = kept.requests.filter((r) => r.kind === "plan");
    expect(plans[2]!.objective).toMatchObject({
      priority: "combo-record",
      held: true,
      comboRecord: { comboSoFar: 0 },
    });
    expect(cycle.summary).toMatchObject({ merges: 2, windLifts: 1 });
  });

  /** Fastburn Fuel IV Lv 2 (id 11): the fuel for a Tier 4 Cook comes in about half a minute. */
  const FAST = { ...WIND, 11: 2 };

  test("no Cook rate budget (#267): the fuel for the next Cook comes inside the 1-minute floor, so the Cycle stays in the station, waits for it on the Run's cancel and Cooks the Board full, then Bursts", async () => {
    const { replay, lines, cycle, waits, end: t } = await timed(twoCooks(), 0);

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
      drag(3, 2),
      drag(3, 1),
    ]);
    // One wait, for the 44.6 fuel the second Cook lacks, inside the floor.
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeGreaterThan(0);
    expect(waits[0]!).toBeLessThanOrEqual(60_000);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-auto: Fill hold — fuel for the next Cook of Tier 4 in \d+ s, inside the 1 min floor: the Cycle stays in the station and waits for it$/
      )
    );
    expect(msgs).toContain(
      "sushi-auto: Burst on the full Board — Fill hold: Bursts Combo score first, the Priority's objective as the tie-break"
    );
    expect(cycle.summary).toMatchObject({ cooks: 2, merges: 2, windLifts: 1 });
    // The next Cycle comes with the next Cook's fuel: no 1-minute floor.
    expect(cycle.nextRunAt).toBeGreaterThan(t());
    expect(cycle.nextRunAt).toBeLessThan(t() + 1 * MIN);
    expect(cycle.summary.nextCycleWhy).toMatch(
      /^fuel for the next Cook of Tier 4 in \d+ s$/
    );
  });

  /** One empty Slot, a Tier 4 Cook of 52.3 fuel, and `fuel` in the Save. */
  const oneEmpty = (fuel: number) =>
    saveRead(
      dir,
      playing({
        rows: ["8 6 6 4 ."],
        fuel,
        cookTier: 4,
        highestTierEver: 63,
        upgrades: FAST,
      })
    );

  /**
   * Auto's Cycle on a Recording where each click and drag takes `stepMs` of
   * the clock and each wait its own length (#257).
   */
  const timed = async (
    rec: Recording,
    stepMs: number,
    memory: AutoMemory = createAutoMemory()
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(rec, { token });
    let t = NOW;
    const waits: number[] = [];
    const lines: { level: string; msg: string }[] = [];
    const game = {
      ...replay.game,
      click: async (...args: Parameters<typeof replay.game.click>) => {
        t += stepMs;
        return replay.game.click(...args);
      },
      drag: async (...args: Parameters<typeof replay.game.drag>) => {
        t += stepMs;
        return replay.game.drag(...args);
      },
    };
    const cycle = await runAutoCycle({
      game,
      save: bindSave(replay.save, token),
      token,
      settings: barTier,
      overlay: createUpgradeOverlay(),
      memory,
      log: (level, msg) => lines.push({ level, msg }),
      now: () => t,
      wait: async (ms) => {
        waits.push(ms);
        t += ms;
      },
    });
    return { replay, lines, cycle, waits, end: () => t };
  };

  /** The Recording of the #267 test: two Cooks fill the Board, then its Bursts. */
  const twoCooks = (fires?: readonly number[]) => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const b4 = ["8 . 6 7 ."];
    const parked = ["8 7 6 . ."];
    return recording(
      [
        {
          looks: [
            ...readyLooks(),
            boardLook(b0),
            fuelBarLook(4),
            firesLook(fires),
          ],
          input: click(COOK_BUTTON),
        },
        { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
        { looks: [cookLook(b1, 4, full)], input: drag(4, 3) },
        {
          looks: [verifyLook(full, [4, 3], VERIFY, b2)],
          input: drag(1, 2),
        },
        {
          looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3)],
          input: drag(3, 2),
        },
        { looks: [verifyLook(b3, [3, 2], VERIFY, b4)], input: drag(3, 1) },
        { looks: [verifyLook(b4, [3, 1], VERIFY, parked), gloveLook("off")] },
      ],
      [
        saveRead(
          dir,
          playing({
            rows: b0,
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
            ...(fires === undefined ? {} : { fires }),
          })
        ),
      ]
    );
  };

  test("the fuel is counted by the clock (#257): the time a Cook's click and read take counts toward the next Cook's fuel, so the Fill hold waits only the rest", async () => {
    const still = await timed(twoCooks(), 0);
    const clicking = await timed(twoCooks(), 4_000);

    expect(still.waits).toHaveLength(1);
    expect(clicking.waits).toHaveLength(1);
    // The first Cook's click took 4 s of the clock: 4 s less to wait.
    expect(
      Math.abs(clicking.waits[0]! - (still.waits[0]! - 4_000))
    ).toBeLessThanOrEqual(1);
    expect(clicking.replay.input).toEqual(still.replay.input);
  });

  test("the fuel is counted by the clock (#257): the Cycle's time is in the fuel Auto keeps for the next Cycle", async () => {
    const memory = createAutoMemory();
    const token = createCancellationToken();
    const replay = createReplayGame(twoCooks(), { token });
    let t = NOW;
    await runAutoCycle({
      game: {
        ...replay.game,
        drag: async (...args: Parameters<typeof replay.game.drag>) => {
          t += 1_000;
          return replay.game.drag(...args);
        },
      },
      save: bindSave(replay.save, token),
      token,
      settings: barTier,
      overlay: createUpgradeOverlay(),
      memory,
      log: () => {},
      now: () => t,
      wait: async (ms) => {
        t += ms;
      },
    });
    // The second Cook waited for its cost and the margin (#293), and the
    // margin stays in the clock; the 4 drags after it took 4 s, and the
    // fuel of those 4 s is kept too.
    const kept = memory.fuel!.fuel;
    expect(memory.fuel!.at).toBe(t);
    const margin = COOK_FUEL_MARGIN * fuelCost(4);
    expect(COOK_FUEL_MARGIN).toBe(0.3);
    // FAST makes a Tier 4 Cook's 52.3 fuel in about half a minute: 4 s of
    // it is about 7, on top of the margin's 15.7.
    expect(kept - margin).toBeGreaterThan(5);
    expect(kept - margin).toBeLessThan(10);
  });

  // #293: a Burst changes the Charcoal of the orange columns with each
  // Merge. The clock took the generation of the Board at its last count, the
  // full Board's, for the whole Burst. Live, the Merges lower the Charcoal,
  // so the clock ran ahead of the game by about one Cook a Cycle.
  test("the fuel clock follows the Board through a Burst (#293): each drag's time counts at the generation of the Board read before it", async () => {
    const ORANGE = Array.from({ length: 15 }, (_, c) => (c === 3 ? 0 : 1));
    const memory = createAutoMemory();
    const token = createCancellationToken();
    const replay = createReplayGame(twoCooks(ORANGE), { token });
    let t = NOW;
    await runAutoCycle({
      game: {
        ...replay.game,
        drag: async (...args: Parameters<typeof replay.game.drag>) => {
          t += 5_000;
          return replay.game.drag(...args);
        },
      },
      save: bindSave(replay.save, token),
      token,
      settings: barTier,
      overlay: createUpgradeOverlay(),
      memory,
      log: () => {},
      now: () => t,
      wait: async (ms) => {
        t += ms;
      },
    });
    const model = stationModelFromSave(
      parseSushiStation(replay.save.latest()!.save)!
    );
    const gen = (rows: string[]): number =>
      fuelGen(model, { ...parseBoard(rows), fires: ORANGE });
    // The drags Burst the full Board: 8 6 6 4 4, 8 6 6 5, 8 7 6, 8 6 7.
    const perHour =
      gen(["8 6 6 4 4"]) +
      gen(["8 6 6 5 ."]) +
      gen(["8 . 7 6 ."]) +
      gen(["8 . 6 7 ."]);
    // Column 3, the orange one, holds a 4, a 5, a 6 and a 7 in turn.
    expect(gen(["8 . 6 7 ."])).toBeGreaterThan(gen(["8 6 6 4 4"]));
    // Within the Fill hold's last wait, rounded up to the ms, on top of the
    // margin the second Cook's wait left in the clock (#293).
    expect(memory.fuel!.fuel).toBeCloseTo(
      COOK_FUEL_MARGIN * fuelCost(4) + (perHour * 5_000) / 3_600_000,
      2
    );
  });

  test("a Cook with no sushi under the Fill hold's stay (#257): the fuel is counted from 0 at that Cook, the Fill hold waits a Cook's fuel and Cooks again", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          // No sushi: the fuel on screen was under the cost.
          { looks: [cookLook(b0, 4, b0)], input: click(COOK_BUTTON) },
          // The Board is full: what the Bursts do is not this test's.
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      0
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // One wait, for a whole Cook's fuel from 0.
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeGreaterThan(20_000);
    expect(waits[0]!).toBeLessThanOrEqual(60_000);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the fuel is counted from 0 at this Cook and the Fill hold waits for a Cook's fuel",
    ]);
  });

  test("the fuel on screen wins where a Cycle starts (#293, ADR 0041): the clock counts from it, not from the Save", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
              // At the Cycle's start, before the Cook, and after its wait.
              fuelTextLook("20"),
              fuelTextLook("20"),
              fuelTextLook("55"),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      0
    );

    expect(replay.input[0]).toEqual(click(COOK_BUTTON));
    expect(lines.map((l) => l.msg)).toContainEqual(
      expect.stringMatching(
        /^sushi-auto: fuel — the screen shows 20; the Save and the fuel clock counted 6\d: the clock counts from the screen$/
      )
    );
    // The Save's 60 covered the Cook at once; the screen's 20 (at least 19)
    // waits for the cost and the read's margin: about 36 fuel at FAST's
    // 52.3 a half minute.
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeGreaterThan(15_000);
    expect(waits[0]!).toBeLessThan(30_000);
  });

  test("a Cook the clock says must wait reads the fuel on screen first (ADR 0041): enough there, it goes at once", async () => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 3, b1), fuelTextLook("55")],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b1, 4, full)] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: FAST,
            })
          ),
        ]
      ),
      0
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // By the clock 8 fuel was left; the screen's 55 covers the cost.
    expect(waits).toEqual([]);
  });

  test("a miss reads the fuel on screen (ADR 0041): under the cost, the clock counts from it and the Cook goes when the fuel covers its cost", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            // At the miss, before the Cook again, and after its wait.
            looks: [
              cookLook(b0, 4, b0),
              fuelTextLook("30"),
              fuelTextLook("30"),
              fuelTextLook("55"),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      0
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // From the screen's 30 (at least 29) to the cost and the read's margin:
    // under half a Cook's time, where a count from 0 waits a whole one.
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeGreaterThan(5_000);
    expect(waits[0]!).toBeLessThan(20_000);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the screen shows 30 fuel, and the Cook is tried again when the fuel covers its cost",
    ]);
  });

  test("a miss with the fuel on screen over the cost (ADR 0041): the click was lost, and the Cook is tried again at once", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 4, b0), fuelTextLook("60")],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      0
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    expect(waits).toEqual([]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms, though the screen shows 60 fuel, at least 59 at the click, for a cost of 52: the click was lost or the sushi came late; the Cook is tried again at once",
    ]);
  });

  test("a miss whose fuel on screen came after the click (ADR 0044): the generation since is taken off the read, and the miss is a short Cook, not a lost click", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    // Each click takes 10 s: about 17 fuel at FAST's 52.3 a half minute.
    const { lines } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 4, b0), fuelTextLook("60")],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      10_000
    );

    const warns = lines.filter((l) => l.level === "warn").map((l) => l.msg);
    expect(warns).toHaveLength(1);
    expect(warns[0]).toMatch(
      /^sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, .*; the screen shows 60 fuel, and the Cook is tried again when the fuel covers its cost$/
    );
  });

  test("a miss whose read cannot tell a lost click from a short Cook (ADR 0049): it is filed as neither, and the Cook goes again on the screen's fuel", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    // Each click takes 3 s: about 5 fuel, of which the game's pause may
    // have taken a third. From 55 on screen the click had about 49-50 to 53-54.
    const { replay, lines } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(b0, 4, b0), fuelTextLook("55")],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)] },
        ],
        [oneEmpty(60)]
      ),
      3_000
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const warns = lines.filter((l) => l.level === "warn").map((l) => l.msg);
    expect(warns).toHaveLength(1);
    expect(warns[0]).toMatch(
      /^sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms, and the screen shows 55 fuel, (4[89]|50) to 5[34] at the click for a cost of 52: a lost click or a short Cook, the read cannot tell; the Save and generation counted \d+(\.\d+)?, \d+(\.\d+)? generated since the last fuel read; the clock counts from the screen, and the Cook is tried again when the fuel covers its cost$/
    );
  });

  test("the fuel at a missed click (ADR 0049): soak 10's miss, 13.5B two seconds after a click of 4.58e9, cannot tell", () => {
    expect(GAME_PAUSE_MS).toBe(1000);
    const shown = { fuel: 13.5e9, step: 0.1e9, text: "13.5B" };
    // About 4.45e9 a second over the 2 s from the click to the read.
    const soak10 = fuelAtMissedClick({
      shown,
      since: 8.9e9,
      spanMs: 2000,
      pace: 1,
    });
    expect(soak10.low).toBeCloseTo(4.5e9, -7);
    expect(soak10.low).toBeLessThan(4.58e9);
    expect(soak10.high).toBeGreaterThan(4.58e9);
    // With little generation since the click, the read tells either way.
    expect(
      fuelAtMissedClick({ shown, since: 1e9, spanMs: 2000, pace: 1 }).low
    ).toBeGreaterThan(4.58e9);
    expect(
      fuelAtMissedClick({
        shown: { fuel: 3e9, step: 0.1e9, text: "3B" },
        since: 1e9,
        spanMs: 2000,
        pace: 1,
      }).high
    ).toBeLessThan(4.58e9);
    // No span: the game may have given nothing since the click.
    expect(
      fuelAtMissedClick({ shown, since: 8.9e9, spanMs: 0, pace: 1 }).high
    ).toBeCloseTo(13.6e9, -7);
  });

  /**
   * A Cook into `b0`'s Slot 3, then one into Slot 4 that waits on the fuel:
   * `reads` are the fuel lines read after the first Cook, `then` the steps
   * after the second Cook's click.
   */
  const waitedCook = (
    reads: readonly string[],
    then: Recording["steps"] = [
      { looks: [cookLook(["8 6 6 4 ."], 4, ["8 6 6 4 4"])] },
    ]
  ) => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    return recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(4), firesLook()],
          input: click(COOK_BUTTON),
        },
        {
          looks: [cookLook(b0, 3, b1), ...reads.map((r) => fuelTextLook(r))],
          input: click(COOK_BUTTON),
        },
        ...then,
      ],
      [
        saveRead(
          dir,
          playing({
            rows: b0,
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
          })
        ),
      ]
    );
  };

  test("a Cook that waited on the fuel reads it again before its click (ADR 0044): short of the cost there, the clock waits the rest and reads again, and the click goes on the read that shows the cost", async () => {
    // 8 after the first Cook; after the wait the game paused, and shows 40.
    const { replay, lines, waits } = await timed(
      waitedCook(["8", "40", "55"]),
      0
    );

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // A Cook's fuel from 7, then from 39 the rest of the cost and margin.
    expect(waits).toHaveLength(2);
    expect(waits[1]!).toBeGreaterThan(0);
    expect(waits[1]!).toBeLessThan(waits[0]! / 2);
    expect(lines.filter((l) => l.level === "warn")).toEqual([]);
  });

  test("a Cook that waited reads again at most COOK_CHECK_READS times (ADR 0044): then the clock alone decides", async () => {
    const { replay, waits } = await timed(waitedCook(["8", "40"]), 0);

    expect(COOK_CHECK_READS).toBe(3);
    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // The first wait, then one after each of the 3 reads that showed 40.
    expect(waits).toHaveLength(1 + COOK_CHECK_READS);
  });

  test("a miss on a click whose read showed the cost (ADR 0044): the click was lost, and the Cook is tried again at once", async () => {
    const b1 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timed(
      waitedCook(
        ["8", "55"],
        [
          {
            looks: [cookLook(b1, 4, b1), fuelTextLook("58")],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b1, 4, ["8 6 6 4 4"])] },
        ]
      ),
      0
    );

    expect(replay.input.slice(0, 3)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    expect(waits).toHaveLength(1);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms, though the screen showed 55 fuel at the click for a cost of 52: the click was lost or the sushi came late; the Cook is tried again at once",
    ]);
  });

  /**
   * Nine Cooks into an empty row, each click taking 37 s: about a Cook's
   * generation, so the clock's lead over the
   * cost stays where the Save put it while the span since the Cycle's start
   * read grows. `reads` are the fuel lines in the step of Cook `at`.
   */
  const staleCooks = (at: number, reads: readonly string[]) => {
    const row = (filled: number) => [
      `8 ${Array.from({ length: 9 }, (_, i) => (i < filled ? "4" : ".")).join(" ")}`,
    ];
    return recording(
      [
        {
          looks: [
            ...readyLooks(),
            boardLook(row(0)),
            fuelBarLook(4),
            firesLook(),
          ],
          input: click(COOK_BUTTON),
        },
        ...Array.from({ length: 8 }, (_, i) => ({
          looks: [
            cookLook(row(i), i + 1, row(i + 1)),
            ...(i + 2 === at ? reads.map((r) => fuelTextLook(r)) : []),
          ],
          input: click(COOK_BUTTON),
        })),
        { looks: [cookLook(row(8), 9, row(9))] },
      ],
      [
        saveRead(
          dir,
          playing({
            rows: row(0),
            fuel: 75,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
          })
        ),
      ]
    );
  };

  test("a Cook the clock covers reads the fuel first when its lead over the cost is under STALE_FUEL_DRIFT of the generation since the last read (ADR 0046): short there, it waits", async () => {
    expect(STALE_FUEL_DRIFT).toBe(0.1);
    const { replay, lines, waits } = await timed(
      staleCooks(8, ["20", "55"]),
      37_000
    );

    expect(replay.input.slice(0, 9)).toEqual(Array(9).fill(click(COOK_BUTTON)));
    // The clock keeps a lead of about 29-33 over the cost. Cooks 1-7 go on
    // it; at the 8th, a tenth of the 7 Cooks' generation since the start
    // read (about 37) passes it, so it reads 20, waits, and reads 55.
    expect(waits).toHaveLength(1);
    expect(lines.filter((l) => l.level === "warn")).toEqual([]);
    // The read says how far the clock ran over its span (ADR 0049).
    expect(
      lines.filter((l) => l.msg.includes("a stale count read first"))
    ).toEqual([
      {
        level: "info",
        msg: expect.stringMatching(
          /^sushi-auto: fuel — a stale count read first: the fuel clock counted \d+(\.\d+)? with \d+(\.\d+)? generated since the last fuel read; the screen shows 20, the clock over it by \d+(\.\d+)?, \d+\.\d % of that generation \(STALE_FUEL_DRIFT 10 %\)$/
        ),
      },
    ]);
  });

  test("a Cook the clock covers goes without a read while the span since the last read is short (ADR 0046)", async () => {
    const { replay, waits } = await timed(staleCooks(7, ["20", "55"]), 37_000);

    // At the 7th, a tenth of 6 Cooks' generation (about 32) is under the lead.
    expect(replay.input.slice(0, 9)).toEqual(Array(9).fill(click(COOK_BUTTON)));
    expect(waits).toEqual([]);
  });

  test("two Cooks in a row with no sushi under the Fill hold's stay (#257): something other than fuel, no more Cooks this Cycle", async () => {
    const b0 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, b0)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b0, 4, b0), gloveLook("off")] },
        ],
        [oneEmpty(60)]
      ),
      0
    );

    expect(replay.input).toEqual([click(COOK_BUTTON), click(COOK_BUTTON)]);
    expect(waits).toHaveLength(1);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the fuel is counted from 0 at this Cook and the Fill hold waits for a Cook's fuel",
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 68 generated since the last fuel read; no more Cooks this Cycle",
    ]);
  });

  /** A Cook that lands into `b0`'s Slot 3, then the Cooks at Slot 4 with these results. */
  const missAfterCook = (
    results: readonly (readonly string[])[],
    end = false
  ) => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    return recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(4), firesLook()],
          input: click(COOK_BUTTON),
        },
        {
          looks: [cookLook(b0, 3, b1)],
          input: click(COOK_BUTTON),
        },
        ...results.map((rows, i) => ({
          looks: [
            cookLook(b1, 4, rows),
            ...(end && i === results.length - 1 ? [gloveLook("off")] : []),
          ],
          ...(i === results.length - 1 ? {} : { input: click(COOK_BUTTON) }),
        })),
      ],
      [
        saveRead(
          dir,
          playing({
            rows: b0,
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
          })
        ),
      ]
    );
  };

  test("a miss after a Cook that showed sushi (#293): the fuel is counted from what the generation since that Cook proves, and the Cook is tried again at its cost, not after a whole Cook's fuel", async () => {
    const b1 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timed(
      missAfterCook([b1, ["8 6 6 4 4"]]),
      0
    );

    expect(replay.input.slice(0, 3)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    // The wait for the cost and the margin, then a short one for the rest
    // of the cost: 0.05 of it, a twentieth of a Cook's time.
    expect(waits).toHaveLength(2);
    expect(waits[1]!).toBeGreaterThan(0);
    expect(waits[1]!).toBeLessThan(waits[0]! / 10);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 55 generated since the last fuel read; the fuel is counted from 50 at this Cook, what the generation since the last Cook that showed sushi proves, and the Cook is tried again at its cost",
    ]);
  });

  test("a miss when the Cook is tried again (#293): the fuel is counted from 0 and the Fill hold waits a Cook's fuel; a miss after that is something other than fuel", async () => {
    const b1 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timed(
      missAfterCook([b1, b1, b1], true),
      0
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    expect(waits).toHaveLength(3);
    // The third wait is a whole Cook's fuel and the margin from 0.
    expect(waits[2]!).toBeGreaterThan(waits[0]!);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 55 generated since the last fuel read; the fuel is counted from 50 at this Cook, what the generation since the last Cook that showed sushi proves, and the Cook is tried again at its cost",
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 52 for a cost of 52, 3 generated since the last fuel read; the fuel is counted from 0 at this Cook and the Fill hold waits for a Cook's fuel",
      "sushi-auto: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 68 generated since the last fuel read; no more Cooks this Cycle",
    ]);
  });

  test("a miss at the end of a long fill teaches the fuel clock the game's pace (#293): it is kept for the next Cycles, and the Cook is tried again at once", async () => {
    // 12 empty Slots: 11 Cooks show sushi, the 12th misses, the retry fills.
    const row = (filled: number): string[] => [
      [
        "8",
        "6",
        "6",
        ...Array.from({ length: 12 }, (_, i) => (i < filled ? "4" : ".")),
      ].join(" "),
    ];
    const steps = [
      {
        looks: [
          ...readyLooks(),
          boardLook(row(0)),
          fuelBarLook(4),
          firesLook(),
        ],
        input: click(COOK_BUTTON),
      },
      ...Array.from({ length: 11 }, (_, i) => ({
        looks: [cookLook(row(i), 3 + i, row(i + 1))],
        input: click(COOK_BUTTON),
      })),
      { looks: [cookLook(row(11), 14, row(11))], input: click(COOK_BUTTON) },
      { looks: [cookLook(row(11), 14, row(12))] },
    ];
    const memory = createAutoMemory();
    const { lines } = await timed(
      recording(steps, [
        saveRead(
          dir,
          playing({
            rows: row(0),
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
          })
        ),
      ]),
      0,
      memory
    );

    // The clock counted the margin, 0.3 of a Cook, over about 11.3 Cooks of
    // generation: the game gave about 2.7 % less.
    expect(memory.pace).not.toBeNull();
    expect(memory.pace!).toBeGreaterThan(0.97);
    expect(memory.pace!).toBeLessThan(0.98);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      expect.stringMatching(
        /^sushi-auto: cook — the Cook at r0c14 showed no sushi in 1500 ms: .*; the fuel is counted from \d+ at this Cook, .* and the Cook is tried again at its cost; the fuel clock now counts 97\.\d\d % of the formulas' generation$/
      ),
    ]);
  });

  test("the pace a miss taught counts in the next Cycle's clock (#293): its waits are longer by it", async () => {
    const plain = await timed(twoCooks(), 0);
    const memory = createAutoMemory();
    memory.pace = 0.9;
    const paced = await timed(twoCooks(), 0, memory);

    expect(paced.waits).toHaveLength(1);
    expect(
      Math.abs(paced.waits[0]! - plain.waits[0]! / 0.9)
    ).toBeLessThanOrEqual(2);
    expect(memory.pace).toBe(0.9);
  });

  test("the Fill hold's stay logs its wait once a round, not once a Cook (#257)", async () => {
    const { lines, waits } = await timed(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(["8 6 . . ."]),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(["8 6 . . ."], 2, ["8 6 4 . ."])],
            input: click(COOK_BUTTON),
          },
          {
            looks: [cookLook(["8 6 4 . ."], 3, ["8 6 4 4 ."])],
            input: click(COOK_BUTTON),
          },
          // The Board is full: what the Bursts do is not this test's.
          { looks: [cookLook(["8 6 4 4 ."], 4, ["8 6 4 4 4"])] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: ["8 6 . . ."],
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: FAST,
            })
          ),
        ]
      ),
      0
    );

    // 60 fuel: the first Cook at once, a wait for each of the other two.
    expect(waits).toHaveLength(2);
    expect(
      lines.filter((l) => l.msg.startsWith("sushi-auto: Fill hold — fuel for"))
    ).toHaveLength(1);
  });

  test("limited mode (#267): the Cycle gives the Game window back instead of waiting for the next Cook's fuel", async () => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    const waits: number[] = [];
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 3, b1), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: FAST,
            })
          ),
        ]
      ),
      { ...barTier, limitGameWindow: true },
      undefined,
      createAutoMemory(),
      undefined,
      {
        wait: async (ms) => {
          waits.push(ms);
        },
      }
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    expect(waits).toEqual([]);
    // The limited mode keeps ADR 0012's 1-minute floor.
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
  });

  test("no Cook rate budget: a Stop while the Cycle waits for fuel ends the Run at once", async () => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    const token = createCancellationToken();
    const rec = recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(4), firesLook()],
          input: click(COOK_BUTTON),
        },
        { looks: [cookLook(b0, 3, b1)] },
      ],
      [
        saveRead(
          dir,
          playing({
            rows: b0,
            fuel: 60,
            cookTier: 4,
            highestTierEver: 63,
            upgrades: FAST,
          })
        ),
      ]
    );
    const replay = createReplayGame(rec, { token });
    const cycle = runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: barTier,
      overlay: createUpgradeOverlay(),
      memory: createAutoMemory(),
      log: () => {},
      now: () => NOW,
      // The real wait: the Run's cancel ends it.
      wait: (ms) => {
        setTimeout(() => token.cancel(), 10);
        return delay(ms, token);
      },
    });
    const started = performance.now();
    expect(cycle).rejects.toThrow(OperationCancelledError);
    await cycle.catch(() => {});
    expect(performance.now() - started).toBeLessThan(1000);
    expect(replay.input).toEqual([click(COOK_BUTTON)]);
  });

  test("no Cook rate budget, a Cook tier on the bar whose cost the fuel cap cannot hold: the Cycle does not stay waiting for fuel it can never have", async () => {
    // Fastburn Fuel IV Lv 5: 15 813 fuel an hour, so the 140 fuel a Tier 7
    // Cook (340) lacks over the cap of 200 comes inside the 1-minute floor
    // every time; the fuel stops at the cap after each wait.
    const b0 = ["8 6 6 . ."];
    const waits: number[] = [];
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(7),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 190,
              cookTier: 7,
              highestTierEver: 63,
              upgrades: { ...WIND, 11: 5 },
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      undefined,
      {
        wait: async (ms) => {
          waits.push(ms);
          if (waits.length > 5) {
            throw new Error("still waiting for fuel the cap cannot hold");
          }
        },
      }
    );

    expect(waits).toEqual([]);
    expect(replay.input).toEqual([]);
    expect(cycle.summary).toMatchObject({ result: "done", cooks: 0 });
  });

  test("the Cook fills the Board: Auto Swaps it into the Arrangement whose Burst forecasts best, Bursts at once, then parks (#272, ADR 0018)", async () => {
    // As it is, the pair of 4s sits at the end of the row, with nothing to
    // its right for the Wind to lift. Descending puts the pair first and the
    // lower sushi after it, in the Wind's path: two Swaps.
    const b0 = ["1 2 3 4 ."];
    const full = ["1 2 3 4 4"];
    const arranged = ["4 4 3 2 1"];
    // The Merge 0 -> 1 makes a 5; the Wind lifts the 3, the 2 and the 1.
    const burst = [". 5 4 3 2"];
    const p1 = [". 5 4 2 3"];
    const p2 = [". 5 3 2 4"];
    const p3 = [". 4 3 2 5"];
    const parked = ["5 4 3 2 ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(0, 4) },
          // The Swaps go back to back, one read after the last (ADR 0021).
          { looks: [], input: drag(1, 3) },
          {
            looks: [verifyLook(full, [0, 4, 1, 3], VERIFY, arranged)],
            input: drag(0, 1),
          },
          {
            looks: [verifyLook(arranged, [0, 1, 2, 3, 4, 5], VERIFY, burst)],
            input: drag(4, 3),
          },
          // The park after it: the Parked layout is back.
          { looks: [verifyLook(burst, [4, 3], VERIFY, p1)], input: drag(4, 2) },
          { looks: [verifyLook(p1, [4, 2], VERIFY, p2)], input: drag(4, 1) },
          { looks: [verifyLook(p2, [4, 1], VERIFY, p3)], input: drag(4, 0) },
          { looks: [verifyLook(p3, [4, 0], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      priorityAutoPlanning
    );

    // The Swaps come between the Cook and the Burst's Merge; the park after.
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(0, 4),
      drag(1, 3),
      drag(0, 1),
      drag(4, 3),
      drag(4, 2),
      drag(4, 1),
      drag(4, 0),
    ]);
    const msgs = lines.map((l) => l.msg);
    const arrange = msgs.findIndex((m) =>
      m.startsWith(
        "sushi-auto: arrange — descending: forecast Burst +7 Progress, 1 Merge, against "
      )
    );
    expect(arrange).toBeGreaterThan(-1);
    expect(msgs[arrange]).toEndWith(" as it is; 2 Swaps");
    expect(msgs[arrange + 1]).toBe(
      "sushi-auto: arrange — 2 Swaps sent back to back, read 0.00 s after the first drag; 0 guard reads; 0 Swaps redone"
    );
    expect(cycle.summary).toMatchObject({
      result: "done",
      cooks: 1,
      merges: 1,
      windLifts: 3,
      arrangement: "descending",
    });
    expect(summaryLine(cycle.summary)).toContain("; Arrangement descending; ");
  });

  test("a Swap the game did not take: the end read shows it, and the sort towards the Arrangement is redone one read per drag (#279, ADR 0021)", async () => {
    const b0 = ["1 2 3 4 ."];
    const full = ["1 2 3 4 4"];
    const a1 = ["4 2 3 4 1"];
    const arranged = ["4 4 3 2 1"];
    const burst = [". 5 4 3 2"];
    const p1 = [". 5 4 2 3"];
    const p2 = [". 5 3 2 4"];
    const p3 = [". 4 3 2 5"];
    const parked = ["5 4 3 2 ."];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 4, full)], input: drag(0, 4) },
          { looks: [], input: drag(1, 3) },
          // The second Swap was not taken: the end read shows the first only,
          // and stays so.
          {
            looks: [
              verifyLook(full, [0, 4, 1, 3], VERIFY, a1),
              verifyLook(a1, [1, 3], settleTimeoutOf({}), a1, true),
            ],
            input: drag(1, 3),
          },
          {
            looks: [verifyLook(a1, [1, 3], VERIFY, arranged)],
            input: drag(0, 1),
          },
          {
            looks: [verifyLook(arranged, [0, 1, 2, 3, 4, 5], VERIFY, burst)],
            input: drag(4, 3),
          },
          { looks: [verifyLook(burst, [4, 3], VERIFY, p1)], input: drag(4, 2) },
          { looks: [verifyLook(p1, [4, 2], VERIFY, p2)], input: drag(4, 1) },
          { looks: [verifyLook(p2, [4, 1], VERIFY, p3)], input: drag(4, 0) },
          { looks: [verifyLook(p3, [4, 0], VERIFY, parked), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              cookTier: 4,
              highestTierEver: 63,
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      undefined,
      createAutoMemory(),
      priorityAutoPlanning
    );

    // The redo comes before the Burst's Merge; no Merge during the Arrangement.
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(0, 4),
      drag(1, 3),
      drag(1, 3),
      drag(0, 1),
      drag(4, 3),
      drag(4, 2),
      drag(4, 1),
      drag(4, 0),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-auto: re-plan — 2 Swaps of 2 sent with no read between them: the read differs from the Prediction at r0c1 T2/T4 r0c3 T4/T2 (read/predicted)"
    );
    expect(msgs).toContain(
      "sushi-auto: arrange — 2 Swaps sent back to back, read 0.00 s after the first drag; 0 guard reads; 1 Swap redone"
    );
  });

  test("limited mode, Let the script pick the Cook tier: c* - k within the Cook rate budget sets the fuel bar, and the Cooks are checked against it", async () => {
    // Max Cook tier 4 (c*), 50 fuel an hour: even Tier 1 (10 fuel) makes 5
    // Cooks an hour, so the pick goes down to Tier 1, one click from Tier 4.
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: clickTimes(COOK_TIER_SUSHI, 1),
          },
          { looks: [fuelBarLook(1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 4, b2), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, fuel: 25, cookTier: 4, upgrades: WIND })
          ),
        ]
      ),
      { ...noShop, limitGameWindow: true }
    );

    expect(replay.input).toEqual([
      clickTimes(COOK_TIER_SUSHI, 1),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-auto: set the fuel bar to Cook tier 1 \(c\* - 3\): 5 Cooks an hour within the budget of 120 — Tier 4 is the highest .*so Auto Cooks 3 Tiers lower.*; the fuel bar shows Tier 4; 1 click on the fuel bar's sushi$/
      )
    );
    expect(msgs).toContain(
      "sushi-auto: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
    expect(cycle.summary).toMatchObject({
      cooks: 2,
      merges: 0,
      hold: { kind: "fill", holding: true, filled: 5, owned: 6 },
    });
  });

  // #244 pass 4: the Save trailed at Tier 4 while the bar showed 3, and one
  // of the clicks was lost; counted, the bar went further off each Cycle.
  test("the fuel bar is set from the Tier it shows, not the trailing Save's, and a lost click is made up from the Tier read after", async () => {
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const memory = createAutoMemory();
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(3),
              firesLook(),
            ],
            // From the bar's 3: 3 -> 4 -> 1.
            input: clickTimes(COOK_TIER_SUSHI, 2),
          },
          // One click landed: the bar shows 4 and stays there; one more from there.
          {
            looks: [fuelBarLook(4), fuelBarWaitLook(4, 4)],
            input: clickTimes(COOK_TIER_SUSHI, 1),
          },
          { looks: [fuelBarLook(1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 4, b2), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, fuel: 25, cookTier: 4, upgrades: WIND })
          ),
        ]
      ),
      { ...noShop, limitGameWindow: true },
      undefined,
      memory
    );

    expect(replay.input).toEqual([
      clickTimes(COOK_TIER_SUSHI, 2),
      clickTimes(COOK_TIER_SUSHI, 1),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /; the fuel bar shows Tier 3; 2 clicks on the fuel bar's sushi$/
      )
    );
    expect(msgs).toContain(
      "sushi-auto: the fuel bar reached Tier 1 in 2 + 1 clicks: a click was lost and the read Tier set it right"
    );
    expect(msgs).toContain(
      "sushi-auto: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
    expect(memory.cookTier).toEqual({ tier: 1, at: NOW });
  });

  // #244 pass 5: 34 clicks from Tier 1 toward 35; the read right after showed
  // Tier 32 while the game still worked through the clicks, so 3 more clicks
  // went out and the bar wrapped to Tier 1.
  test("a read that trails the clicks still landing is waited out, and no click is made up while the label still moves", async () => {
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const memory = createAutoMemory();
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(3),
              firesLook(),
            ],
            // From the bar's 3: 3 -> 4 -> 1.
            input: clickTimes(COOK_TIER_SUSHI, 2),
          },
          // The first read trails: 4, then the label moves on to 1.
          {
            looks: [fuelBarLook(4), fuelBarWaitLook(4, 1)],
            input: click(COOK_BUTTON),
          },
          { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 4, b2), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, fuel: 25, cookTier: 4, upgrades: WIND })
          ),
        ]
      ),
      { ...noShop, limitGameWindow: true },
      undefined,
      memory
    );

    expect(replay.input).toEqual([
      clickTimes(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs.filter((m) => m.includes("a click was lost"))).toEqual([]);
    expect(msgs).toContain(
      "sushi-auto: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
    expect(memory.cookTier).toEqual({ tier: 1, at: NOW });
  });

  // #244 pass 6: the player clicked the bar from 35 to 37 between Runs. The
  // Save still said 35, the pick was 35, so Auto did not read the bar and
  // the first Cook came out Tier 38.
  test("a bar moved by hand since the Save is read before the first Cook, even when the Save shows the pick", async () => {
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const { replay, lines } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(3),
              firesLook(),
            ],
            // From the bar's 3: 3 -> 4 -> 1.
            input: clickTimes(COOK_TIER_SUSHI, 2),
          },
          { looks: [fuelBarLook(1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b0, 3, b1)], input: click(COOK_BUTTON) },
          { looks: [cookLook(b1, 4, b2), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, fuel: 25, cookTier: 1, upgrades: WIND })
          ),
        ]
      ),
      { ...noShop, limitGameWindow: true }
    );

    expect(replay.input).toEqual([
      clickTimes(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /; the fuel bar shows Tier 3; 2 clicks on the fuel bar's sushi$/
      )
    );
    expect(msgs).toContain(
      "sushi-auto: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
  });
});
