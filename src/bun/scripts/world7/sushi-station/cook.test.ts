// The Cook Script's Run (#241, ADR 0012, 0119), on Recordings and on a small
// stand-in station: the order of its steps, the Cooks and the fuel clock, the
// holds, the sort, the held Burst and the Consolidation.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { ArrangementPick } from "@/shared/sushi/arrange";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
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
import { settleTimeoutOf, VERIFY_TIMEOUT_MS } from "./carry-out";
import {
  COOK_BUTTON,
  COOK_TIER_SUSHI,
  COOK_CHECK_READS,
  STALE_FUEL_DRIFT,
  COOK_FUEL_MARGIN,
  COOK_WAIT_MS,
  comboRecord,
  cookTierClicks,
  createCookMemory,
  fuelAtMissedClick,
  GAME_PAUSE_MS,
  type CookMemory,
  type CookRun,
  runCookRound,
  shownCreations,
  summaryLine,
} from "./cook";
import {
  createSushiPlanning,
  inPlacePlanning,
  type SushiPlanning,
} from "./planning-thread";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";
import { stationSim } from "./testing/station-sim";
import {
  boardLook,
  firesLook,
  fuelBarLook,
  fuelBarWaitLook,
  fuelTextLook,
  gloveLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
  stationLook,
  tabLook,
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
  memory = createCookMemory(),
  planning?: SushiPlanning,
  extra: Partial<CookRun> = {}
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const summary = await runCookRound({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    settings,
    overlay: createUpgradeOverlay(),
    memory,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
    ...(planning === undefined ? {} : { planning }),
    ...extra,
  });
  return { replay, lines, summary };
};

/**
 * For a test of the Cooks alone: its Recording ends with them, and what Cook
 * does on the Board after that is not the test's.
 */
const cooksOnly = (error: unknown): null => {
  if (
    error instanceof Error &&
    /^Replay: step \d+ has no recorded/.test(error.message)
  ) {
    return null;
  }
  throw error;
};

/** The input and lines of a Run whose Recording ends with the Cooks. */
const runCooks = async (
  rec: Recording,
  settings: SushiSettings,
  memory = createCookMemory()
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  await runCookRound({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    settings,
    overlay: createUpgradeOverlay(),
    memory,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  }).catch(cooksOnly);
  return { replay, lines };
};

/** A Run that stops, and why. */
const fails = async (rec: Recording) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const why = await runCookRound({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    overlay: createUpgradeOverlay(),
    memory: createCookMemory(),
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  }).then(
    () => null,
    (error: Error) => error.message
  );
  return { replay, lines, why };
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

/** A click the Cook Script sends with a count, even of 1 (the Cook-tier clicks). */
const clickTimes = (
  point: { x: number; y: number },
  times: number
): RecordedInput => ({
  op: "click",
  point,
  options: { ...SUSHI_CLICK_OPTIONS, times },
});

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

  test("the Cook Script's own record wins over an older Save's, and is dropped once a Save shows it", () => {
    const memory = createCookMemory();
    memory.combo = { combo: 900, at: 2_000 };
    expect(comboRecord(save(692, 1_000), memory)).toBe(900);
    expect(memory.combo).not.toBeNull();
    expect(comboRecord(save(900, 3_000), memory)).toBe(900);
    expect(memory.combo).toBeNull();
  });

  test("a Save a cloud-write interval later that still does not show it wins", () => {
    const memory = createCookMemory();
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
        fuel: 12,
        bottleneck: "slots",
        cooks: 4,
        merges: 1,
        windLifts: 2,
        creations: [
          { tier: 29, count: 4 },
          { tier: 31, count: 1 },
        ],
        fireChanges: [{ column: 2, from: 1, to: 3 }],
        slotMoves: { done: 2, deferred: 1 },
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
      })
    ).toBe(
      "refused in 2 min 5 s; Progress 2.00e+6 -> 3.00e+6, highest Tier 31; fuel 12 (Slots is the Bottleneck); 4 Cooks, 1 Merge, 2 Wind lifts; Creations T29 x4 T31 x1; new Tiers T30 T31; best Combo 810 (record 692 -> 810); Record hold on: 45 of 100 Slots, planned Combo 900 against 810; longest Wind chain 9 predicted, 7 read; Knowledge T60 +2; 1 Fire changed; 2 Slot moves, 1 deferred; Unreadable Slots r0c5 (f.png)"
    );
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

/**
 * A Run on the stand-in station, with the Wind owned and one Slot row:
 * `fuel` pays for the Cooks. For what a Run does to the Board, in order.
 */
const onStation = async (
  row: string,
  spec: Omit<Partial<SaveSpec>, "rows"> = {},
  settings: SushiSettings = { letScriptPickCookTier: false },
  planning?: SushiPlanning,
  extra: Partial<CookRun> = {},
  takesDrag?: (n: number) => boolean
) => {
  const token = createCancellationToken();
  const save = playing({
    rows: [row],
    cookTier: 4,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 29: 1 },
    ...spec,
  });
  const replay = createReplayGame(recording([], [saveRead(dir, save)]), {
    token,
  });
  const station = stationSim(replay.game, {
    board: parseBoard([row]),
    cookTier: save.cookTier ?? 4,
    ...(takesDrag === undefined ? {} : { takesDrag }),
    context: defaultContext(save.highestTierEver ?? 63, {
      wind: (save.upgrades?.[29] ?? 0) > 0,
      comboMeter: (save.upgrades?.[39] ?? 0) > 0,
    }),
  });
  const memory = createCookMemory();
  const lines: string[] = [];
  const summary = await runCookRound({
    game: station.game,
    save: bindSave(replay.save, token),
    token,
    settings,
    overlay: createUpgradeOverlay(),
    memory,
    log: (_, msg) => lines.push(msg),
    now: () => NOW,
    ...(planning === undefined ? {} : { planning }),
    ...extra,
  });
  return {
    summary,
    memory,
    lines,
    inputs: station.inputs,
    /** The Slots of the row at the end. */
    end: formatBoard(station.board())[0]!
      .split(" ")
      .slice(0, row.split(" ").length)
      .join(" "),
  };
};

const kindOf = (input: string): string => input.split(" ")[0]!;

describe("a round's order (ADR 0119)", () => {
  /** A Board out of order, with one Slot for the one Cook the fuel pays. */
  const ROW = "1 2 3 4 .";

  test("a sort is by Tier going down even when the Board as it is forecasts as much", async () => {
    const { summary, lines } = await onStation(ROW, { fuel: 60 });
    expect(summary.arrangement).toBe("descending");
    expect(lines.join("\n")).not.toContain("sort — as it is");
  });

  test("it buys nothing and uses no Shaker, with the bucks and the Shakers there for it", async () => {
    const { inputs, lines } = await onStation(ROW, {
      fuel: 60,
      bucks: 1e30,
      research: 200,
      shakers: [5, 5, 5],
      upgrades: { 43: 1, 6: 3, 29: 1, 17: 1, 18: 1, 19: 1 },
    });
    // Every input is a Cook or a drag on the Board: no tab, no button.
    expect(
      inputs
        .map(kindOf)
        .filter((k) => !["cook", "merge", "move", "swap"].includes(k))
    ).toEqual([]);
    expect(lines.join("\n")).not.toMatch(
      /\b(buy|bought|Salt|Pepper|Saffron)\b/
    );
  });

  test("the game takes no drag any more: the Run stops, and says so", async () => {
    // Each dropped step is sent once more at once (#244 soak 5).
    let sent = 0;
    const played = onStation(
      ROW,
      { fuel: 60 },
      undefined,
      undefined,
      {},
      (n) => {
        sent = n;
        return false;
      }
    );
    await expect(played).rejects.toThrow(
      /^stop — the game took none of the last \d+ drags$/
    );
    expect(sent).toBeLessThan(14);
  });

  test("seven drags lost in a row, then taken: the Run goes on", async () => {
    // A slow game loses up to 7 drags in a row (docs/game-input.md).
    const { end } = await onStation(
      ROW,
      { fuel: 60 },
      undefined,
      undefined,
      {},
      (n) => n > 7
    );
    expect(end).toBe(". . 5 4 3");
  });

  test("a drag the game took starts the count of drops again (#244 live)", async () => {
    // Every other drag is lost: never two lost ones after another.
    const { end } = await onStation(
      ROW,
      { fuel: 60 },
      undefined,
      undefined,
      {},
      (n) => n % 2 === 0
    );
    expect(end).toBe(". . 5 4 3");
  });

  test("Sushi Tier Vision not owned: it stops before the Board, and says what to do", async () => {
    await expect(onStation(ROW, { upgrades: { 6: 3 } })).rejects.toThrow(
      "stop — Sushi Tier Vision is not owned (Save), so the Board cannot be read: buy it with Upgrade first"
    );
  });
});

describe("a full Cycle", () => {
  test("a Board read with most sushi unlabelled while the UPGRADE tab shows ends the Run before any input (#314 live: 13 Fires, 2 Cooks and a Saffron went to the UPGRADE tab)", async () => {
    const { replay, why } = await fails(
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
      )
    );

    expect(replay.input).toEqual([]);
    expect(why).toBe(
      "stop — the Board read came from the UPGRADE tab, not the SUSHI tab"
    );
  });

  test("Cook tier set, Cooks read, a Burst that frees a Slot for the last Cook, the Board organized, MOVE off", async () => {
    const b0 = ["4 4 . ."];
    const b1 = ["4 4 4 ."];
    const b2 = ["4 4 4 4"];
    const b3 = ["5 . 4 4"];
    const b4 = ["5 4 4 4"];
    const { replay, lines, summary } = await run(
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
      {}
    );

    expect(replay.input).toEqual([
      click(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(summary).toMatchObject({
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
      bottleneck: "fuel",
      cooks: 3,
      merges: 1,
      windLifts: 0,
      // Three Cooks of Tier 4, one Merge onto a Tier 5.
      creations: [
        { tier: 4, count: 3 },
        { tier: 5, count: 1 },
      ],
      fireChanges: [],
      slotMoves: { done: 0, deferred: 0 },
      unreadable: [],
      knowledgeLevels: [],
      hold: null,
    });
    // 160 fuel less three Tier-4 Cooks of 52.28 each.
    expect(summary.fuel).toBeCloseTo(3.2, 0);
    expect(lines.at(-1)!.msg).toBe(`sushi-cook: ${summaryLine(summary)}`);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-cook: Fires left as they are — Barium Firelighter is not owned (Save), so no Fire can be green",
      "sushi-cook: set the fuel bar to Cook tier 4 — Tier 4 is the highest at or below the max Cook tier (Tier 4) whose cost, 52 fuel, fits under the cap of 200; the fuel bar shows Tier 2; 2 clicks on the fuel bar's sushi",
      "sushi-cook: Bursts are played as the Board stands — nothing calls for a full Board first",
      "sushi-cook: cook — 2 Cooks of Tier 4, read: r0c2 T4, r0c3 T4",
      "sushi-cook: plan — 1 Merge: 1 Slot freed for Cooks; steps 1. merge r0c1 onto r0c0, 0 lifts",
      "sushi-cook: Burst — 1 Merge",
      "sushi-cook: cook — 1 Cook of Tier 4, read: r0c1 T4",
      "sushi-cook: done in 0 s; Progress 16 -> 40, highest Tier 5; fuel 3 (fuel is the Bottleneck); 3 Cooks, 1 Merge, 0 Wind lifts; Creations T4 x3 T5 x1; no new Tier; no Combo Meter; no Unreadable Slot",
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
    const here = await run(fullCycle(), {});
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
      const off = await run(fullCycle(), {}, createCookMemory(), counted);
      expect(off.replay.input).toEqual(here.replay.input);
      expect(off.summary).toEqual(here.summary);
      expect(off.lines).toEqual(here.lines);
    } finally {
      worker.dispose();
    }
    // The hold (null: no Wind, no Combo Meter), then the Bursts' plans.
    expect(kinds).toEqual(["hold", "plan", "plan", "plan"]);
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
    const cycle = runCookRound({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: {},
      overlay: createUpgradeOverlay(),
      memory: createCookMemory(),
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
      {}
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-cook: cook — 2 Cooks of Tier 4, read: r0c1 T5, r0c2 T4 (1 came out higher: the Cook bonus, read, never predicted)"
    );
  });

  test("a Cook above the Cook tier plus the Cook bonus: the fuel bar is not on the Tier the Cook Script set, one warn line with the Tier the bar shows, kept for the next Cycle, no more Cooks this Cycle", async () => {
    // No Quality Freshness, no Knowledge: a Tier-4 Cook makes Tier 4 only.
    const b0 = ["5 . ."];
    const memory = createCookMemory();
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
            looks: [
              cookLook(b0, 1, ["5 6 ."]),
              fuelBarLook(6),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      {},
      memory
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-cook: cook — Tier 6 came out at r0c1, above the Cook tier 4 and its Cook bonus of 0 Tiers: the fuel bar shows Tier 6; no more Cooks this Cycle",
    ]);
    // #244 pass 6: the Cook's info line does not call it the Cook bonus.
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-cook: cook — 1 Cook of Tier 4, read: r0c1 T6 (1 off the Cook tier: the fuel bar was not on it)"
    );
    // #244 pass 4: the next Cycle counts from the bar, not the trailing Save's 4.
    expect(memory.cookTier).toEqual({ tier: 6, at: NOW });
  });

  test("a Cook the screen does not show, in the limited mode: one warn line, no more Cooks this Cycle", async () => {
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
      { limitGameWindow: true }
    );

    expect(replay.input).toEqual([click(COOK_BUTTON)]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-cook: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52, 0 generated since the last fuel read; no more Cooks this Cycle",
    ]);
  });
});

describe("a Run that does not play to its end", () => {
  test("the station does not open: the Run fails with the words of its error line", async () => {
    const { replay, why, lines } = await fails(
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
              { op: "waitFor", target: MAP_BUTTON, sightings: [] },
            ],
          },
        ],
        [saveRead(dir, playing({ rows: ["5 . ."] }))]
      )
    );

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      { op: "key", key: 0x27, options: { holdTime: STEP_BACK_MS } },
      { op: "key", key: 0x25, options: { holdTime: STEP_OFF_MS } },
      ESCAPE,
      ESCAPE,
    ]);
    expect(lines.at(-1)).toEqual({ level: "error", msg: `sushi-cook: ${why}` });
    expect(why).toContain("Sushi Station");
  });

  test("no Save: the Run fails before any input", async () => {
    const { replay, why } = await fails(recording([{ looks: [] }]));

    expect(replay.input).toEqual([]);
    expect(why).toStartWith("stop — no Save yet");
  });

  test("a Priority the station cannot play leaves the Bursts out, and the rest of the Run is done", async () => {
    const { summary } = await run(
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
      { letScriptPickCookTier: false, priority: "combo-record" }
    );
    expect(summary.result).toBe("refused");
  });

  test("cancelled midway: the cancel goes through", async () => {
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
    const cycle = runCookRound({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: {},
      overlay: createUpgradeOverlay(),
      memory: createCookMemory(),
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
    // it frees a Slot no fuel can fill, so it is not made.
    const b0 = ["5 5 3 3 ."];
    const bumped = ["7 . 3 3 ."];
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
              gloveLook("off"),
            ],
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
    const memory = createCookMemory();
    const lines: string[] = [];
    const summary = await runCookRound({
      game,
      save: bindSave(replay.save, token),
      token,
      settings: { priority: "push-tier" },
      overlay: createUpgradeOverlay(),
      memory,
      log: (_, msg) => lines.push(msg),
      now: () => t,
    });

    expect(replay.input).toEqual([drag(1, 0)]);
    // The first Merge's Combo (6) on its own, never added up with a later
    // Merge's: the record 7 stands and the Cook Script remembers no record of its own.
    expect(lines).toContain(
      "sushi-cook: Burst ended — the Combo window ran out before the re-plan"
    );
    // Each Burst's line (map #323): the first Burst's Merge and its Combo.
    expect(lines).toContain("sushi-cook: Burst — 1 Merge, Combo 6");
    expect(summary).toMatchObject({
      bestComboBefore: 7,
      bestComboAfter: 7,
      cycleCombo: 6,
      merges: 1,
    });
    expect(memory.combo).toBeNull();
  });
});

describe("a record Cook just made (#264)", () => {
  test("counts at once, and the summary keeps the fuel bar's Tier", async () => {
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
    const { replay, summary } = await run(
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
      { priority: "push-tier" }
    );

    expect(replay.input).toEqual([drag(1, 0)]);
    expect(summary).toMatchObject({
      bestComboBefore: 3,
      bestComboAfter: 6,
      cycleCombo: 6,
      cookTier: 4,
    });
  });
});

describe("the Record hold (#252)", () => {
  const COMBO = { 43: 1, 6: 3, 39: 1 };

  test("the fuel leaves a Slot empty: the Merges are made on the Board as it is, and it stays no record Burst", async () => {
    const { inputs, lines, summary } = await onStation("4 4 4 . .", {
      fuel: 60,
      upgrades: COMBO,
      bestCombo: 3,
    });
    expect(inputs.slice(0, 2).map(kindOf)).toEqual(["cook", "merge"]);
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^sushi-cook: Record hold: 3 of 5 Slots, planned \d+ vs best 3 — /
      )
    );
    expect(lines).toContain(
      "sushi-cook: Record hold — the fuel left 1 Slot empty: the Merges are made on the Board as it is"
    );
    expect(lines.join("\n")).not.toContain("Burst for a Combo record");
    expect(summary.merges).toBeGreaterThan(0);
  });

  test("the record Burst: the last Cook fills the Board, then one Burst, Combo score first; the new best Combo is kept", async () => {
    const planning = keptPlanning();
    const { inputs, lines, summary, memory } = await onStation(
      "40 40 5 5 .",
      { fuel: 60, upgrades: COMBO, bestCombo: 10 },
      {},
      planning.planning
    );
    expect(inputs.slice(0, 2).map(kindOf)).toEqual(["cook", "merge"]);
    expect(lines).toContain(
      "sushi-cook: Burst for a Combo record — the Board is full: one Burst, Combo score first"
    );
    // The one record Burst is played Combo first; the round after it, no
    // longer held, with Priority Auto's objective (ADR 0039).
    const objectives = planning.objectives();
    expect(objectives[0]).toMatchObject({
      kind: "plan",
      priority: "combo-record",
    });
    expect(objectives.at(-1)).toMatchObject({ kind: "plan", priority: "auto" });
    // The two Merges' own Tiers: 41 + 6.
    expect(summary).toMatchObject({
      bestComboBefore: 10,
      bestComboAfter: 47,
      cycleCombo: 47,
      merges: 2,
      hold: { kind: "record", holding: false, record: 10 },
    });
    expect(memory.combo).toEqual({ combo: 47, at: NOW });
  });
  // Combo Meter owned (no Wind): the Board cooked full with Tier 4 plans a
  // Burst of Combo 11 or more, past the best Combo of 3.

  test("an unreachable record: the Cook Script Bursts as before and keeps no hold", async () => {
    // Fuel for three Cooks: two fill the Board, a Merge frees a Slot for the third.
    const b0 = ["4 4 4 . ."];
    const b1 = ["4 4 4 4 ."];
    const b2 = ["4 4 4 4 4"];
    const b3 = ["5 . 4 4 4"];
    const b4 = ["5 4 4 4 4"];
    const kept = keptPlanning();
    const { replay, summary } = await run(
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
      {},
      createCookMemory(),
      kept.planning
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
    expect(summary.hold).toMatchObject({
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
});

describe("the Fill hold and the Wind's Cook tier (#261, ADR 0015)", () => {
  /** Heat of the East Wind owned (id 29), Combo Meter not. */
  const WIND = { 43: 1, 6: 3, 29: 1 };
  /** The player's Cook tier on the bar: the Fill hold alone. */
  const barTier: SushiSettings = { letScriptPickCookTier: false };

  test("the fuel leaves a Slot empty: the sushi are sorted and Merged on the Board as it is (ADR 0119)", async () => {
    const { inputs, lines, summary } = await onStation("4 4 4 . .", {
      fuel: 60,
    });
    expect(inputs.slice(0, 2).map(kindOf)).toEqual(["cook", "merge"]);
    expect(lines).toContain(
      "sushi-cook: Fill hold — the fuel left 1 Slot empty: the Merges are made on the Board as it is"
    );
    expect(lines).toContain(
      "sushi-cook: Burst — Fill hold: sorted by Tier going down, Bursts Combo score first, the Priority's objective as the tie-break"
    );
    expect(summary).toMatchObject({
      cooks: 1,
      hold: { kind: "fill", holding: true, owned: 5 },
    });
    expect(summary.merges).toBeGreaterThan(0);
  });

  describe("the Consolidation (#275, ADR 0019)", () => {
    // The highest Tier ever 14 puts the Tier limit at 8: the Wind lifts
    // nothing above it, so Priority Auto's Burst leaves the pair of 10s.
    const STRANDED = "10 10 8 6 6 4 .";
    const play = (fuel: number) =>
      onStation(
        STRANDED,
        { fuel, highestTierEver: 14 },
        barTier,
        priorityAutoPlanning
      );

    test("after the held Burst, the pair of Stranded 10s Merges", async () => {
      const { lines, summary, inputs } = await play(60);
      const at = lines.findIndex((l) =>
        l.startsWith(
          "sushi-cook: Consolidation — 1 Merge of Stranded sushi: r0c1 T10 onto r0c0; 1 Slot freed"
        )
      );
      expect(at).toBeGreaterThan(-1);
      expect(lines[at - 1]).toStartWith("sushi-cook: Burst — ");
      expect(inputs.filter((i) => kindOf(i) === "merge").at(-1)).toBe(
        "merge 1>0"
      );
      expect(summary).toMatchObject({
        result: "done",
        consolidation: { merges: 1, limitBefore: 8, limitAfter: 8 },
      });
    });

    test("it comes before any Cook: the fuel left Cooks into the Slots the Burst and the Consolidation freed", async () => {
      const { lines, summary, inputs } = await play(120);
      const merged = inputs.lastIndexOf("merge 1>0");
      expect(merged).toBeGreaterThan(-1);
      expect(inputs.slice(1, merged)).not.toContain("cook");
      expect(inputs[merged + 1]).toBe("cook");
      expect(summary).toMatchObject({
        cooks: 2,
        consolidation: { merges: 1, limitBefore: 8, limitAfter: 8 },
      });
      expect(lines.join("\n")).toContain("the fuel is used up");
    });
  });

  /** The held Cycle below, its Burst played to its end and parked. */
  const heldCycle = () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    return recording(
      [
        {
          looks: [...readyLooks(), boardLook(b0), fuelBarLook(4), firesLook()],
          input: click(COOK_BUTTON),
        },
        { looks: [cookLook(b0, 4, full)], input: drag(4, 3) },
        { looks: [verifyLook(full, [4, 3], VERIFY, b2)], input: drag(1, 2) },
        {
          looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3), gloveLook("off")],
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
            upgrades: WIND,
          })
        ),
      ]
    );
  };
  const HELD_INPUT = [click(COOK_BUTTON), drag(4, 3), drag(1, 2)];

  test("the Cook fills the Board: the Bursts play with the Priority's objective, the Wind lifts", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
    const { replay, lines, summary } = await run(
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
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3), gloveLook("off")],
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
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier
    );

    expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3), drag(1, 2)]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-cook: Burst — Fill hold: sorted by Tier going down, Bursts Combo score first, the Priority's objective as the tie-break"
    );
    expect(msgs).toContain(
      "sushi-cook: Fill hold — 2 Slots still empty after the Bursts, and the fuel is used up: no more Merges this round"
    );
    expect(summary).toMatchObject({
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
      const { replay, lines, summary } = await run(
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
        createCookMemory(),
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
          /^sushi-cook: Burst — 1 Merge, \d+ Wind lifts?; stopped after plan 1 of 2: \+1\.15e\+18 now and \+1\.70e\+18 forecast next, against \+1\.16e\+18 and \+5\.00e\+15 played to the end; \d+ sushi left unlifted at or under the Cook band \(Tier 5\), kept for the next Burst$/
        )
      );
      expect(summary.burstStops).toEqual([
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
      const { replay, summary } = await run(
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
        createCookMemory(),
        firstMergeAlone(),
        { forecasting }
      );
      expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3)]);
      expect(summary.burstStops).toMatchObject([
        { played: 1, plans: 1, of: 2 },
      ]);
    });

    test("a stop at the forecast's last plan end cuts nothing: the Burst plays on while its plans Merge", async () => {
      const { forecasting } = forecastingWith(stopAt(1, 1));
      const { replay, lines, summary } = await run(
        heldCycle(),
        barTier,
        createCookMemory(),
        firstMergeAlone(),
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines.map((l) => l.msg)).toContainEqual(
        expect.stringContaining(
          "; played to its end, plan 1 of 1: +1.15e+18 now and +1.70e+18 forecast next, more than a stop after any of the plans before"
        )
      );
      expect(summary.burstStops).toMatchObject([
        { played: 2, plans: 1, of: 1 },
      ]);
    });

    test("no stop (a forecast of one plan): the Burst plays to its end, as before", async () => {
      const { forecasting } = forecastingWith(null);
      const { replay, summary } = await run(
        heldCycle(),
        barTier,
        createCookMemory(),
        undefined,
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(summary.burstStops).toEqual([]);
    });

    test("a forecast that fails: the Burst plays to its end and says so", async () => {
      const forecasting: SushiPlanning = {
        answer: () => Promise.reject(new Error("worker gone")),
        dispose: () => {},
      };
      const { replay, lines } = await run(
        heldCycle(),
        barTier,
        createCookMemory(),
        undefined,
        { forecasting }
      );
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines).toContainEqual({
        level: "warn",
        msg: "sushi-cook: Burst stop — the next Burst's forecast failed (worker gone): the Burst plays to its end",
      });
    });

    test("the stop's forecasts go to the forecasting worker, never the Burst's planning (ADR 0014)", async () => {
      const { planning, requests } = keptPlanning();
      const { forecasting, asked } = forecastingWith(null);
      await run(heldCycle(), barTier, createCookMemory(), planning, {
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
      run(rec, barTier, createCookMemory(), planning, {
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
              looks: [
                verifyLook(full, [1, 2, 3, 4], VERIFY, b2),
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
        "sushi-cook: sort — the second staircase starts at r0c2, not r0c3: +1.73e+18 Progress over the whole Burst, against +1.42e+18"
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
      const { replay, lines, summary } = await play(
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
              looks: [
                verifyLook(b2, [1, 2, 3, 4], VERIFY, b3),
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
      expect(summary.burstStops).toMatchObject([
        { played: 1, plans: 1, of: 2 },
      ]);
    });

    test("a forecast the Board no longer takes: the planner plays the Burst, as before", async () => {
      const { planning } = movedTo([[0, 1]]);
      const { replay, lines } = await play(heldCycle(), planning);
      expect(replay.input).toEqual(HELD_INPUT);
      expect(lines.map((l) => l.msg)).toContain(
        "sushi-cook: Burst — the Board as read no longer takes the forecast's next Merges: the planner plays the rest of the Burst"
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
            looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3), gloveLook("off")],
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
              upgrades: { ...WIND, 39: 1 },
              bestCombo: 3,
            })
          ),
        ]
      ),
      settings,
      createCookMemory(),
      planning
    );
  };

  test("every held Burst is played Combo first (ADR 0039): its plans and its Arrangement's forecast with the Combo record Priority's objective, held, whatever the forecast against the record", async () => {
    const kept = keptPlanning();
    const { replay, lines, summary } = await heldFull(kept.planning);

    expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3), drag(1, 2)]);
    const objectives = kept.objectives();
    expect(objectives.map((o) => o.kind)).toContain("arrange");
    expect(objectives.map((o) => o.kind)).toContain("plan");
    for (const o of objectives) {
      expect(o).toMatchObject({ priority: "combo-record", held: true });
    }
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-cook: Burst — Fill hold: sorted by Tier going down, Bursts Combo score first, the Priority's objective as the tie-break"
    );
    // The forecast no longer switches the Burst to the record's one Burst.
    expect(msgs.filter((m) => m.includes("Burst for a Combo record"))).toEqual(
      []
    );
    expect(summary).toMatchObject({ merges: 2, windLifts: 1 });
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
    const { replay, lines, summary } = await heldFull(kept.planning);

    expect(replay.input).toEqual([click(COOK_BUTTON), drag(4, 3), drag(1, 2)]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-cook: Burst ended — the Combo window ran out"
    );
    // The re-plan after it is still Combo first, from a Combo of 0.
    const plans = kept.requests.filter((r) => r.kind === "plan");
    expect(plans[2]!.objective).toMatchObject({
      priority: "combo-record",
      held: true,
      comboRecord: { comboSoFar: 0 },
    });
    expect(summary).toMatchObject({ merges: 2, windLifts: 1 });
  });

  /** Fastburn Fuel IV Lv 2 (id 11): the fuel for a Tier 4 Cook comes in about half a minute. */
  const FAST = { ...WIND, 11: 2 };

  test("no Cook rate budget (#267): the fuel for the next Cook comes inside the 1-minute floor, so the Cycle stays in the station, waits for it on the Run's cancel and Cooks the Board full, then Bursts", async () => {
    const { replay, lines, summary, waits } = await timed(twoCooks(), 0);

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(4, 3),
      drag(1, 2),
    ]);
    // One wait, for the 44.6 fuel the second Cook lacks, inside the floor.
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeGreaterThan(0);
    expect(waits[0]!).toBeLessThanOrEqual(60_000);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-cook: cook — fuel for the next Cook of Tier 4 in \d+ s, inside the 1 min floor: Cook stays in the station and waits for it$/
      )
    );
    expect(msgs).toContain(
      "sushi-cook: Burst — Fill hold: sorted by Tier going down, Bursts Combo score first, the Priority's objective as the tie-break"
    );
    expect(summary).toMatchObject({ cooks: 2, merges: 2, windLifts: 1 });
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
   * the Cook Script's Cycle on a Recording where each click and drag takes `stepMs` of
   * the clock and each wait its own length (#257).
   */
  const timed = async (
    rec: Recording,
    stepMs: number,
    memory: CookMemory = createCookMemory(),
    /** `cooksOnly`, when the Recording ends with the Cooks. */
    onEnd: (error: unknown) => null = (error) => {
      throw error;
    }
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
    const summary = await runCookRound({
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
    }).catch(onEnd);
    return { replay, lines, summary, waits, end: () => t };
  };

  /** The same on a Recording that ends with the Cooks. */
  const timedCooks = (rec: Recording, stepMs: number, memory?: CookMemory) =>
    timed(rec, stepMs, memory, cooksOnly);

  /** The Recording of the #267 test: two Cooks fill the Board, then its Bursts. */
  const twoCooks = (fires?: readonly number[]) => {
    const b0 = ["8 6 6 . ."];
    const b1 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const b2 = ["8 6 6 5 ."];
    const b3 = ["8 . 7 6 ."];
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
          looks: [verifyLook(b2, [1, 2, 3, 4], VERIFY, b3), gloveLook("off")],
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

  test("the fuel is counted by the clock (#257): the Cycle's time is in the fuel the Cook Script keeps for the next Cycle", async () => {
    const memory = createCookMemory();
    const token = createCancellationToken();
    const replay = createReplayGame(twoCooks(), { token });
    let t = NOW;
    await runCookRound({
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
    // margin stays in the clock; the 2 drags after it took 2 s, and the
    // fuel of those 2 s is kept too.
    const kept = memory.fuel!.fuel;
    expect(memory.fuel!.at).toBe(t);
    const margin = COOK_FUEL_MARGIN * fuelCost(4);
    expect(COOK_FUEL_MARGIN).toBe(0.3);
    // FAST makes a Tier 4 Cook's 52.3 fuel in about half a minute: 2 s of
    // it is about 3, on top of the margin's 15.7.
    expect(kept - margin).toBeGreaterThan(2);
    expect(kept - margin).toBeLessThan(5);
  });

  // #293: a Burst changes the Charcoal of the orange columns with each
  // Merge. The clock took the generation of the Board at its last count, the
  // full Board's, for the whole Burst. Live, the Merges lower the Charcoal,
  // so the clock ran ahead of the game by about one Cook a Cycle.
  test("the fuel clock follows the Board through a Burst (#293): each drag's time counts at the generation of the Board read before it", async () => {
    const ORANGE = Array.from({ length: 15 }, (_, c) => (c === 3 ? 0 : 1));
    const memory = createCookMemory();
    const token = createCancellationToken();
    const replay = createReplayGame(twoCooks(ORANGE), { token });
    let t = NOW;
    await runCookRound({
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
    // The drags Burst the full Board: 8 6 6 4 4, then 8 6 6 5.
    const perHour = gen(["8 6 6 4 4"]) + gen(["8 6 6 5 ."]);
    // Column 3, the orange one, holds a 4 and then a 5.
    expect(gen(["8 6 6 5 ."])).toBeGreaterThan(gen(["8 6 6 4 4"]));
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
    const { replay, lines, waits } = await timedCooks(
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
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the fuel is counted from 0 at this Cook, and it is tried again if a Cook's fuel comes inside the 1 min floor",
    ]);
  });

  test("the fuel on screen wins where a Cycle starts (#293, ADR 0041): the clock counts from it, not from the Save", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timedCooks(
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
        /^sushi-cook: fuel — the screen shows 20; the Save and the fuel clock counted 6\d: the clock counts from the screen$/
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
    const { replay, waits } = await timedCooks(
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
    const { replay, lines, waits } = await timedCooks(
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
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the screen shows 30 fuel, and the Cook is tried again when the fuel covers its cost",
    ]);
  });

  test("a miss with the fuel on screen over the cost (ADR 0041): the click was lost, and the Cook is tried again at once", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    const { replay, lines, waits } = await timedCooks(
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
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms, though the screen shows 60 fuel, at least 59 at the click, for a cost of 52: the click was lost or the sushi came late; the Cook is tried again at once",
    ]);
  });

  test("a miss whose fuel on screen came after the click (ADR 0044): the generation since is taken off the read, and the miss is a short Cook, not a lost click", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    // Each click takes 10 s: about 17 fuel at FAST's 52.3 a half minute.
    const { lines } = await timedCooks(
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
      /^sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, .*; the screen shows 60 fuel, and the Cook is tried again when the fuel covers its cost$/
    );
  });

  test("a miss whose read cannot tell a lost click from a short Cook (ADR 0049): it is filed as neither, and the Cook goes again on the screen's fuel", async () => {
    const b0 = ["8 6 6 4 ."];
    const full = ["8 6 6 4 4"];
    // Each click takes 3 s: about 5 fuel, of which the game's pause may
    // have taken a third. From 55 on screen the click had about 49-50 to 53-54.
    const { replay, lines } = await timedCooks(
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
      /^sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms, and the screen shows 55 fuel, (4[89]|50) to 5[34] at the click for a cost of 52: a lost click or a short Cook, the read cannot tell; the Save and generation counted \d+(\.\d+)?, \d+(\.\d+)? generated since the last fuel read; the clock counts from the screen, and the Cook is tried again when the fuel covers its cost$/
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
    const { replay, lines, waits } = await timedCooks(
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
    const { replay, waits } = await timedCooks(waitedCook(["8", "40"]), 0);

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
    const { replay, lines, waits } = await timedCooks(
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
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms, though the screen showed 55 fuel at the click for a cost of 52: the click was lost or the sushi came late; the Cook is tried again at once",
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
    const { replay, lines, waits } = await timedCooks(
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
          /^sushi-cook: fuel — a stale count read first: the fuel clock counted \d+(\.\d+)? with \d+(\.\d+)? generated since the last fuel read; the screen shows 20, the clock over it by \d+(\.\d+)?, \d+\.\d % of that generation \(STALE_FUEL_DRIFT 10 %\)$/
        ),
      },
    ]);
  });

  test("a Cook the clock covers goes without a read while the span since the last read is short (ADR 0046)", async () => {
    const { replay, waits } = await timedCooks(
      staleCooks(7, ["20", "55"]),
      37_000
    );

    // At the 7th, a tenth of 6 Cooks' generation (about 32) is under the lead.
    expect(replay.input.slice(0, 9)).toEqual(Array(9).fill(click(COOK_BUTTON)));
    expect(waits).toEqual([]);
  });

  test("two Cooks in a row with no sushi under the Fill hold's stay (#257): something other than fuel, no more Cooks this Cycle", async () => {
    const b0 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timedCooks(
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

    expect(replay.input.slice(0, 2)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    expect(replay.input.slice(2)).not.toContainEqual(click(COOK_BUTTON));
    expect(waits).toHaveLength(1);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 66 for a cost of 52, 0 generated since the last fuel read; the fuel is counted from 0 at this Cook, and it is tried again if a Cook's fuel comes inside the 1 min floor",
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 68 generated since the last fuel read; no more Cooks this Cycle",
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
    const { replay, lines, waits } = await timedCooks(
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
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 55 generated since the last fuel read; the fuel is counted from 50 at this Cook, what the generation since the last Cook that showed sushi proves, and the Cook is tried again at its cost",
    ]);
  });

  test("a miss when the Cook is tried again (#293): the fuel is counted from 0 and the Fill hold waits a Cook's fuel; a miss after that is something other than fuel", async () => {
    const b1 = ["8 6 6 4 ."];
    const { replay, lines, waits } = await timedCooks(
      missAfterCook([b1, b1, b1], true),
      0
    );

    expect(replay.input.slice(0, 4)).toEqual([
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    expect(replay.input.slice(4)).not.toContainEqual(click(COOK_BUTTON));
    expect(waits).toHaveLength(3);
    // The third wait is a whole Cook's fuel and the margin from 0.
    expect(waits[2]!).toBeGreaterThan(waits[0]!);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 55 generated since the last fuel read; the fuel is counted from 50 at this Cook, what the generation since the last Cook that showed sushi proves, and the Cook is tried again at its cost",
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 52 for a cost of 52, 3 generated since the last fuel read; the fuel is counted from 0 at this Cook, and it is tried again if a Cook's fuel comes inside the 1 min floor",
      "sushi-cook: cook — the Cook at r0c4 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 68 for a cost of 52, 68 generated since the last fuel read; no more Cooks this Cycle",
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
    const memory = createCookMemory();
    const { lines } = await timedCooks(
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
        /^sushi-cook: cook — the Cook at r0c14 showed no sushi in 1500 ms: .*; the fuel is counted from \d+ at this Cook, .* and the Cook is tried again at its cost; the fuel clock now counts 97\.\d\d % of the formulas' generation$/
      ),
    ]);
  });

  test("the pace a miss taught counts in the next Cycle's clock (#293): its waits are longer by it", async () => {
    const plain = await timed(twoCooks(), 0);
    const memory = createCookMemory();
    memory.pace = 0.9;
    const paced = await timed(twoCooks(), 0, memory);

    expect(paced.waits).toHaveLength(1);
    expect(
      Math.abs(paced.waits[0]! - plain.waits[0]! / 0.9)
    ).toBeLessThanOrEqual(2);
    expect(memory.pace).toBe(0.9);
  });

  test("the Fill hold's stay logs its wait once a round, not once a Cook (#257)", async () => {
    const { lines, waits } = await timedCooks(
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
      lines.filter((l) => l.msg.startsWith("sushi-cook: cook — fuel for"))
    ).toHaveLength(1);
  });

  test("limited mode (#267): the Run gives the Game window back instead of waiting for the next Cook's fuel", async () => {
    const waits: number[] = [];
    const { inputs } = await onStation(
      "8 6 6 . .",
      { fuel: 60, upgrades: FAST },
      { ...barTier, limitGameWindow: true },
      undefined,
      {
        wait: async (ms) => {
          waits.push(ms);
        },
      }
    );

    // One Cook, then the Merges at once: no stay for the fuel.
    expect(inputs.slice(0, 2).map(kindOf)).toEqual(["cook", "merge"]);
    expect(inputs.slice(1)).not.toContain("cook");
    expect(waits).toEqual([]);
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
    const cycle = runCookRound({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: barTier,
      overlay: createUpgradeOverlay(),
      memory: createCookMemory(),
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

  test("no Cook rate budget, a Cook tier on the bar whose cost the fuel cap cannot hold: the Run does not stay waiting for fuel it can never have", async () => {
    // Fastburn Fuel IV Lv 5: 15 813 fuel an hour, so the 140 fuel a Tier 7
    // Cook (340) lacks over the cap of 200 comes inside the 1-minute floor
    // every time; the fuel stops at the cap after each wait.
    const waits: number[] = [];
    const { inputs, summary } = await onStation(
      "8 7 6 . .",
      { fuel: 190, cookTier: 7, upgrades: { ...WIND, 11: 5 } },
      barTier,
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
    expect(inputs).toEqual([]);
    expect(summary).toMatchObject({ result: "done", cooks: 0 });
  });

  test("the Cook fills the Board: it is sorted by Tier going down, Bursts at once (#272, ADR 0119)", async () => {
    // As it is, the pair of 4s sits at the end of the row, with nothing to
    // its right for the Wind to lift. Descending puts the pair first and the
    // lower sushi after it, in the Wind's path: two Swaps.
    const b0 = ["1 2 3 4 ."];
    const full = ["1 2 3 4 4"];
    const arranged = ["4 4 3 2 1"];
    // The Merge 0 -> 1 makes a 5; the Wind lifts the 3, the 2 and the 1.
    const burst = [". 5 4 3 2"];
    const { replay, lines, summary } = await run(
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
            looks: [
              verifyLook(arranged, [0, 1, 2, 3, 4, 5], VERIFY, burst),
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
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      createCookMemory(),
      priorityAutoPlanning
    );

    // The Swaps come between the Cook and the Burst's Merge.
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(0, 4),
      drag(1, 3),
      drag(0, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    const arrange = msgs.findIndex((m) =>
      m.startsWith(
        "sushi-cook: sort — descending: forecast Burst +7 Progress, 1 Merge, against "
      )
    );
    expect(arrange).toBeGreaterThan(-1);
    expect(msgs[arrange]).toEndWith(" as it is; 2 Swaps");
    expect(msgs[arrange + 1]).toBe(
      "sushi-cook: sort — 2 Swaps sent back to back, read 0.00 s after the first drag; 0 guard reads; 0 Swaps redone"
    );
    expect(summary).toMatchObject({
      result: "done",
      cooks: 1,
      merges: 1,
      windLifts: 3,
      arrangement: "descending",
    });
    expect(summaryLine(summary)).toContain("; Arrangement descending; ");
  });

  test("a Swap the game did not take: the end read shows it, and the sort is redone one read per drag (#279, ADR 0021)", async () => {
    const b0 = ["1 2 3 4 ."];
    const full = ["1 2 3 4 4"];
    const a1 = ["4 2 3 4 1"];
    const arranged = ["4 4 3 2 1"];
    const burst = [". 5 4 3 2"];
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
            looks: [
              verifyLook(arranged, [0, 1, 2, 3, 4, 5], VERIFY, burst),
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
              upgrades: WIND,
            })
          ),
        ]
      ),
      barTier,
      createCookMemory(),
      priorityAutoPlanning
    );

    // The redo comes before the Burst's Merge; no Merge during the Arrangement.
    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      drag(0, 4),
      drag(1, 3),
      drag(1, 3),
      drag(0, 1),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContain(
      "sushi-cook: re-plan — 2 Swaps of 2 sent with no read between them: the read differs from the Prediction at r0c1 T2/T4 r0c3 T4/T2 (read/predicted)"
    );
    expect(msgs).toContain(
      "sushi-cook: sort — 2 Swaps sent back to back, read 0.00 s after the first drag; 0 guard reads; 1 Swap redone"
    );
  });

  test("limited mode, Let the script pick the Cook tier: c* - k within the Cook rate budget sets the fuel bar, and the Cooks are checked against it", async () => {
    // Max Cook tier 4 (c*), 50 fuel an hour: even Tier 1 (10 fuel) makes 5
    // Cooks an hour, so the pick goes down to Tier 1, one click from Tier 4.
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const { replay, lines } = await runCooks(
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
      { limitGameWindow: true }
    );

    expect(replay.input.slice(0, 3)).toEqual([
      clickTimes(COOK_TIER_SUSHI, 1),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).toContainEqual(
      expect.stringMatching(
        /^sushi-cook: set the fuel bar to Cook tier 1 \(c\* - 3\): 5 Cooks an hour within the budget of 120 — Tier 4 is the highest .*so the Cook tier is 3 Tiers lower.*; the fuel bar shows Tier 4; 1 click on the fuel bar's sushi$/
      )
    );
    expect(msgs).toContain(
      "sushi-cook: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
  });

  // #244 pass 4: the Save trailed at Tier 4 while the bar showed 3, and one
  // of the clicks was lost; counted, the bar went further off each Cycle.
  test("the fuel bar is set from the Tier it shows, not the trailing Save's, and a lost click is made up from the Tier read after", async () => {
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const memory = createCookMemory();
    const { replay, lines } = await runCooks(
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
      { limitGameWindow: true },
      memory
    );

    expect(replay.input.slice(0, 4)).toEqual([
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
      "sushi-cook: the fuel bar reached Tier 1 in 2 + 1 clicks: a click was lost and the read Tier set it right"
    );
    expect(msgs).toContain(
      "sushi-cook: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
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
    const memory = createCookMemory();
    const { replay, lines } = await runCooks(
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
      { limitGameWindow: true },
      memory
    );

    expect(replay.input.slice(0, 3)).toEqual([
      clickTimes(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
    ]);
    const msgs = lines.map((l) => l.msg);
    expect(msgs.filter((m) => m.includes("a click was lost"))).toEqual([]);
    expect(msgs).toContain(
      "sushi-cook: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
    expect(memory.cookTier).toEqual({ tier: 1, at: NOW });
  });

  // #244 pass 6: the player clicked the bar from 35 to 37 between Runs. The
  // Save still said 35, the pick was 35, so the Cook Script did not read the bar and
  // the first Cook came out Tier 38.
  test("a bar moved by hand since the Save is read before the first Cook, even when the Save shows the pick", async () => {
    const b0 = ["4 4 4 . . ."];
    const b1 = ["4 4 4 1 . ."];
    const b2 = ["4 4 4 1 1 ."];
    const { replay, lines } = await runCooks(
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
      { limitGameWindow: true }
    );

    expect(replay.input.slice(0, 3)).toEqual([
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
      "sushi-cook: cook — 2 Cooks of Tier 1, read: r0c3 T1, r0c4 T1"
    );
  });
});
