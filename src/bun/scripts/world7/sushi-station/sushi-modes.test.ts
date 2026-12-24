import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type { ExitCleanup } from "../../define-script";
import {
  STATION_LABEL,
  STEP_BACK_MS,
  STACK_TAP_MS,
  STEP_OFF_MS,
  TOWN_STATION,
} from "../../game-nav/world-7-town";
import {
  GAME_MENU,
  MAP_BUTTON,
  TELEPORT_BUTTON,
  WORLD_7_TAB,
} from "../../game-nav/world-map";
import { FIRE_SETTLE_READS } from "./fires";
import type { SushiPlanning } from "./planning-thread";
import { SLOT_MOVE_WAIT_MS } from "./slot-layout";
import { GLOVE, STATION_TABS } from "./station";
import {
  runSushiMode,
  type SushiMode,
  type SushiSettings,
  VERIFY_TIMEOUT_MS,
} from "./sushi-modes";
import {
  boardLook,
  fireColumnLook,
  firePointOf,
  firesLook,
  gloveLook,
  lavaMessageLook,
  gloveWaitLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
  stationLook,
  SUSHI_TAB_POINT,
  tabLook,
  tabWaitLook,
  TIER_BUTTON,
  tiersLook,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-modes-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The Save every test Run reads: received at 1 000, before any action (the clock reads 5 000). */
const withSave = (steps: Recording["steps"], save: SaveSpec): Recording =>
  recording(steps, [saveRead(dir, save)]);

const run = async (
  mode: Exclude<SushiMode, "auto">,
  rec: Recording,
  token = createCancellationToken(),
  settings?: SushiSettings
) => {
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const result = runSushiMode({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    mode,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => 5_000,
    ...(settings === undefined ? {} : { settings }),
  });
  return { replay, lines, result };
};

const drags = (input: RecordedInput[]) =>
  input.flatMap((i) => (i.op === "drag" ? [[i.start, i.end]] : []));

const drag = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
});

/** Merge timing: a step without lifts waits 1 250 + 1 500 ms on its first verify read. */
const VERIFY = VERIFY_TIMEOUT_MS;
const SETTLE = 1250;

describe("merge", () => {
  test("a clean merge: each drag's read matches its Prediction, one plan, no re-read pass", async () => {
    const b0 = ["5 5 3 3 ."];
    const b1 = ["6 . 3 3 ."];
    const b2 = ["6 . 4 . ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          { looks: [verifyLook(b0, [1, 0], VERIFY, b1)], input: drag(3, 2) },
          { looks: [verifyLook(b1, [3, 2], VERIFY, b2)] },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([
      [slotPoint(1), slotPoint(0)],
      [slotPoint(3), slotPoint(2)],
    ]);
    expect(lines).toEqual([
      {
        level: "info",
        msg: "sushi-merge: plan — 2 Merges: pairs on the Board",
      },
      {
        level: "info",
        msg: "sushi-merge: done — 2 Merges and 0 Move/Swaps in 1 plan, 0 re-plans; no pair left to Merge",
      },
    ]);
  });

  test("a Cook-like +1 on the target: the read settles, differs from the Prediction, and the Board is planned again", async () => {
    const b0 = ["5 5 3 3 ."];
    const bumped = ["7 . 3 3 ."];
    const b2 = ["7 . 4 . ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          {
            looks: [
              verifyLook(b0, [1, 0], VERIFY, bumped),
              verifyLook(bumped, [0], SETTLE, bumped, true),
            ],
            input: drag(3, 2),
          },
          { looks: [verifyLook(bumped, [3, 2], VERIFY, b2)] },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toHaveLength(2);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-merge: plan — 2 Merges: pairs on the Board",
      "sushi-merge: re-plan — step 1 of 2 (merge r0c1 onto r0c0): the read differs from the Prediction at r0c0 T7/T6 (read/predicted)",
      "sushi-merge: plan — 1 Merge: pairs on the Board",
      "sushi-merge: done — 2 Merges and 0 Move/Swaps in 2 plans, 1 re-plan; no pair left to Merge",
    ]);
  });

  test("an Unreadable Slot after a drag: logged once, never dragged, listed in the summary", async () => {
    // Two Slots from the drag: one next to it is waited for (#259, #244).
    const b0 = ["5 5 . 3 3 ."];
    const covered = ["6 . . ? 3 ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          {
            looks: [
              verifyLook(b0, [1, 0], VERIFY, covered),
              verifyLook(covered, [3], SETTLE, covered, true),
            ],
          },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([[slotPoint(1), slotPoint(0)]]);
    expect(lines).toEqual([
      {
        level: "info",
        msg: "sushi-merge: plan — 2 Merges: pairs on the Board",
      },
      {
        level: "warn",
        msg: "sushi-merge: sushi board: Unreadable Slots r0c3 (Save T3, not touched)",
      },
      {
        level: "info",
        msg: "sushi-merge: re-plan — step 1 of 2 (merge r0c1 onto r0c0): the read differs from the Prediction at r0c3 ?/T3 (read/predicted)",
      },
      {
        level: "warn",
        msg: "sushi-merge: done — 1 Merge and 0 Move/Swaps in 1 plan, 1 re-plan; no pair left to Merge; Unreadable Slots r0c3",
      },
    ]);
  });
});

describe("planning off the Bun main thread (#258, ADR 0014)", () => {
  test("merge asks the Run's planning for each plan, and a Stop while one is pending ends the Run at once", async () => {
    const b0 = ["5 5 3 3 ."];
    const token = createCancellationToken();
    const replay = createReplayGame(
      withSave([{ looks: [...readyLooks(), boardLook(b0)] }], {
        rows: b0,
        highestTierEver: 5,
      }),
      { token }
    );
    const asked: string[] = [];
    /** A plan that is never answered: only the cancel ends the wait. */
    const stuck: SushiPlanning = {
      answer: (request, t) => {
        asked.push(request.kind);
        return new Promise((_resolve, reject) => {
          t.onCancel(() => reject(new OperationCancelledError()));
        });
      },
      dispose: () => {},
    };
    const result = runSushiMode({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      mode: "merge",
      log: () => {},
      now: () => 5_000,
      planning: stuck,
    });
    await Bun.sleep(50);
    // At once, without a clock (ADR 0043): the Run ends before any timer due
    // at the cancel gets to run.
    const order: string[] = [];
    setTimeout(() => order.push("a timer"), 0);
    token.cancel();
    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    order.push("the end");
    expect(order[0]).toBe("the end");
    expect(asked).toEqual(["plan"]);
    expect(replay.input.filter((i) => i.op === "drag")).toEqual([]);
  });
});

const gloveClick: RecordedInput = {
  op: "click",
  point: GLOVE,
  options: { times: 1, interval: 50, holdTime: 25 },
};

describe("MOVE mode", () => {
  test("found on: turned off with one click on the glove before any drag", async () => {
    const b0 = ["4 3 ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          {
            looks: [
              stationLook("sushi-tab"),
              tabLook("sushi"),
              gloveLook("on"),
            ],
            input: gloveClick,
          },
          { looks: [gloveLook("off"), tiersLook(true), boardLook(b0)] },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input.map((i) => i.op)).toEqual(["click"]);
    expect(replay.input[0]).toMatchObject({ op: "click", point: GLOVE });
    expect(lines[0]).toEqual({
      level: "info",
      msg: "sushi-merge: MOVE off — the glove showed MOVE mode on",
    });
  });

  test("cancel mid-plan leaves MOVE off: the glove is not clicked again", async () => {
    const b0 = ["5 5 3 3 ."];
    const token = createCancellationToken();
    const rec = withSave(
      [
        {
          looks: [stationLook("sushi-tab"), tabLook("sushi"), gloveLook("on")],
          input: gloveClick,
        },
        {
          looks: [gloveLook("off"), tiersLook(true), boardLook(b0)],
          input: drag(1, 0),
        },
        { looks: [verifyLook(b0, [1, 0], VERIFY, ["6 . 3 3 ."])] },
      ],
      { rows: b0, highestTierEver: 5 }
    );
    const { replay, result } = await run("merge", rec, token);
    const sent = replay.game.drag;
    replay.game.drag = async (...args) => {
      await sent(...args);
      token.cancel();
    };

    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    expect(replay.input.map((i) => i.op)).toEqual(["click", "drag"]);
  });
});

describe("wind", () => {
  test("refused with a message without Heat of the East Wind: no input, no look", async () => {
    const { replay, lines, result } = await run(
      "wind",
      withSave([{ looks: [] }], { rows: ["5 5"], highestTierEver: 20 })
    );
    await result;

    expect(replay.input).toEqual([]);
    expect(lines).toEqual([
      {
        level: "warn",
        msg: "sushi-wind: refused — Heat of the East Wind is not owned (Save), so a Merge lifts nothing; use merge",
      },
    ]);
  });

  test("plans the Merge whose Wind chain lifts the sushi to its right, and watches the chain plus one", async () => {
    const b0 = ["5 5 4 . ."];
    const b1 = [". 6 5 . ."];
    const { replay, lines, result } = await run(
      "wind",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(0, 1) },
          // The first-change read waits a fixed time, whatever the chain (ADR 0037).
          { looks: [verifyLook(b0, [0, 1, 2, 3], VERIFY, b1)] },
        ],
        { rows: b0, highestTierEver: 20, upgrades: { 29: 1 } }
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([[slotPoint(0), slotPoint(1)]]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-wind: plan — 1 Merge: +8 Progress from Wind lifts",
      "sushi-wind: done — 1 Merge and 0 Move/Swaps in 1 plan, 0 re-plans; no Merge gains Progress or frees a Slot",
    ]);
  });
});

/** A click on column `column`'s Fire. */
const fireClick = (column: number): RecordedInput => ({
  op: "click",
  point: firePointOf(column),
  options: { interval: 27, holdTime: 27 },
});

describe("park", () => {
  test("with no Save: Fires left as they are, the sushi sorted over equal Slots with Moves and Swaps, never a Merge", async () => {
    const b0 = ["3 . 5 3"];
    const b1 = ["3 3 5 ."];
    const { replay, lines, result } = await run(
      "park",
      recording([
        {
          looks: [...readyLooks(), boardLook(b0), firesLook()],
          input: drag(3, 1),
        },
        { looks: [verifyLook(b0, [3, 1], VERIFY, b1)], input: drag(0, 2) },
        { looks: [verifyLook(b1, [0, 2], VERIFY, ["5 3 3 ."])] },
      ])
    );
    await result;

    expect(drags(replay.input)).toEqual([
      [slotPoint(3), slotPoint(1)],
      [slotPoint(0), slotPoint(2)],
    ]);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-park: Fires left as they are — no Save, so no fuel and no Bottleneck to set them by",
      "sushi-park: park — 2 Move/Swaps put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
      "sushi-park: done — 0 Merges and 2 Move/Swaps in 1 plan, 0 re-plans; the Board is in the Parked layout",
    ]);
  });

  // Column 1 holds two Hot Plates; the 40s there earn nearly all the bucks.
  const hot = ["30 . 2h", "3 . 40h", "5 . 40h"];
  const save = (fuel: number): SaveSpec => ({
    rows: hot,
    highestTierEver: 40,
    upgrades: { 27: 1 },
    fuel,
  });

  test("fuel the Bottleneck: green kept under the Hot column, the others clicked orange and each click confirmed, then the sushi parked by Plate x Fire", async () => {
    // Tier 1 costs 10 fuel; the Save has 4, made at 50/h with no Charcoal.
    const clicked = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(hot), firesLook()],
            input: fireClick(0),
          },
          ...clicked.slice(1).map((column, i) => ({
            looks: [fireColumnLook(clicked[i]!, 0)],
            input: fireClick(column),
          })),
          { looks: [fireColumnLook(14, 0)], input: drag(30, 0) },
          {
            looks: [
              verifyLook(hot, [30, 0], VERIFY, [
                "5 . 2h",
                "3 . 40h",
                "30 . 40h",
              ]),
            ],
            input: drag(30, 32),
          },
          {
            looks: [
              verifyLook(["5 . 2h", "3 . 40h", "30 . 40h"], [30, 32], VERIFY, [
                "5 . 2h",
                "3 . 40h",
                "40 . 30h",
              ]),
            ],
            input: drag(30, 2),
          },
          {
            looks: [
              verifyLook(["5 . 2h", "3 . 40h", "40 . 30h"], [30, 2], VERIFY, [
                "5 . 40h",
                "3 . 40h",
                "2 . 30h",
              ]),
            ],
            input: drag(30, 15),
          },
          {
            looks: [
              verifyLook(["5 . 40h", "3 . 40h", "2 . 30h"], [30, 15], VERIFY, [
                "5 . 40h",
                "2 . 40h",
                "3 . 30h",
              ]),
            ],
            input: drag(30, 1),
          },
          {
            looks: [
              verifyLook(["5 . 40h", "2 . 40h", "3 . 30h"], [30, 1], VERIFY, [
                "5 3 40h",
                "2 . 40h",
                ". . 30h",
              ]),
            ],
          },
        ],
        save(4)
      )
    );
    await result;

    expect(
      replay.input.flatMap((i) => (i.op === "click" ? [i.point] : []))
    ).toEqual(clicked.map(firePointOf));
    expect(drags(replay.input)).toHaveLength(5);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-park: Fires — green under column 3 (100.0% of sushi bucks), orange under the rest: fuel is the Bottleneck: 4 of 10 for the next Cook, 7 min at 50/h; 14 Fires to change",
      "sushi-park: Slot layout left as it is — 8 Slot moves would fix it, but Movement Mittens is not owned (Save)",
      "sushi-park: park — 5 Move/Swaps put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
      "sushi-park: done — 0 Merges and 5 Move/Swaps in 1 plan, 0 re-plans; the Board is in the Parked layout",
    ]);
  });

  test("Slots the Bottleneck: every Fire stays green, nothing clicked", async () => {
    const full = ["30 4 2h", "3 6 40h", "5 7 40h"];
    const { replay, lines, result } = await run(
      "park",
      withSave([{ looks: [...readyLooks(), boardLook(full), firesLook()] }], {
        ...save(50),
        rows: full,
      })
    );
    await result.catch(() => undefined);

    expect(replay.input.filter((i) => i.op === "click")).toEqual([]);
    expect(lines[0]!.msg).toBe(
      "sushi-park: Fires — green under column 3 (100.0% of sushi bucks), green under the rest: Slots are the Bottleneck: no empty Slot, fuel reaches the cap in 3.0 h; already set"
    );
  });

  test("Let Auto set Fires off: the Fires are left as they are", async () => {
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [{ looks: [...readyLooks(), boardLook(hot), firesLook()] }],
        save(4)
      ),
      createCancellationToken(),
      { letAutoSetFires: false }
    );
    await result.catch(() => undefined);

    expect(replay.input.filter((i) => i.op === "click")).toEqual([]);
    expect(lines[0]!.msg).toBe(
      "sushi-park: Fires left as they are — Let Auto set Fires is off"
    );
  });

  test("a click the Fire does not show: one warn line, that column left as it is", async () => {
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(hot), firesLook()],
            input: fireClick(0),
          },
          // Column 1 stays green after its click, read after read.
          {
            looks: Array.from({ length: FIRE_SETTLE_READS }, () =>
              fireColumnLook(0, 1)
            ),
            input: fireClick(1),
          },
        ],
        save(4)
      )
    );
    await result.catch(() => undefined);

    expect(replay.input[0]).toMatchObject({
      op: "click",
      point: firePointOf(0),
    });
    expect(lines[2]).toEqual({
      level: "warn",
      msg: "sushi-park: Fire under column 1 showed green after a click, expected orange — left as it is",
    });
  });

  test("the daily gift banner under the Fires: columns 4 and 5 are not clicked, one warn line (#244 live pass 2)", async () => {
    const clicked = [0, 1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(hot), firesLook([], true)],
            input: fireClick(0),
          },
          ...clicked.slice(1).map((column, i) => ({
            looks: [fireColumnLook(clicked[i]!, 0)],
            input: fireClick(column),
          })),
          { looks: [fireColumnLook(14, 0)] },
        ],
        save(4)
      )
    );
    await result.catch(() => undefined);

    expect(
      replay.input.flatMap((i) => (i.op === "click" ? [i.point] : []))
    ).toEqual(clicked.map(firePointOf));
    expect(lines).toContainEqual({
      level: "warn",
      msg: "sushi-park: Fires under columns 4, 5 left as they are — the daily gift banner's CLAIM button covers them: a click there opens the gift panel; claim the gift to free them",
    });
  });

  test("a Fire click that shows no Fire: no more Fire clicks, and with the station gone the park stops before any drag (#244 live pass 2)", async () => {
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(hot), firesLook()],
            input: fireClick(0),
          },
          { looks: [fireColumnLook(0, 0)], input: fireClick(1) },
          // A panel opened over the station: no flame, no tab.
          {
            looks: [
              ...Array.from({ length: FIRE_SETTLE_READS }, () =>
                fireColumnLook(1, -1)
              ),
              stationLook("closed"),
            ],
          },
        ],
        save(4)
      )
    );
    await result.catch(() => undefined);

    expect(replay.input).toEqual([fireClick(0), fireClick(1)]);
    expect(lines).toContainEqual({
      level: "warn",
      msg: "sushi-park: Fire under column 2 showed no Fire after a click, expected orange — something covers the station: no more Fire clicks",
    });
    expect(lines).toContainEqual({
      level: "error",
      msg: "sushi-park: stop — the station is not in view after a Fire click: a click opened something over it",
    });
  });

  test("a flame that changes a few reads after its click is read again until it shows, no warn (#244: the game draws it 150-250 ms late)", async () => {
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(hot), firesLook()],
            input: fireClick(0),
          },
          // Column 1 still shows green twice, then orange.
          {
            looks: [
              fireColumnLook(0, 1),
              fireColumnLook(0, 1),
              fireColumnLook(0, 0),
            ],
            input: fireClick(1),
          },
        ],
        save(4)
      )
    );
    await result.catch(() => undefined);

    expect(replay.input.slice(0, 2)).toMatchObject([
      { op: "click", point: firePointOf(0) },
      { op: "click", point: firePointOf(1) },
    ]);
    expect(lines.filter((l) => l.msg.includes("after a click"))).toEqual([]);
  });
});

/** Where an input landed: a drag's two ends, a click's point. */
const where = (i: RecordedInput) =>
  i.op === "drag" ? [i.start, i.end] : i.op === "click" ? i.point : i.op;

/** A Save with Movement Mittens owned. */
const mittens = (rows: readonly string[]): SaveSpec => ({
  rows,
  highestTierEver: 8,
  upgrades: { 42: 1 },
});

const cancelledMidMoves = () => {
  const b0 = ["5 . # .", "."];
  return withSave(
    [
      {
        looks: [...readyLooks(), boardLook(b0), firesLook()],
        input: gloveClick,
      },
      { looks: [gloveLook("on")], input: drag(15, 2) },
      // The engine's cleanup, on a Game that ignores the cancel.
      { looks: [gloveLook("on")], input: gloveClick },
      { looks: [gloveLook("off")] },
    ],
    mittens(b0)
  );
};

describe("Slot layout", () => {
  /** Movement Mittens owned; Fires left as shown: green under column 1, orange elsewhere. */
  const greenFirst = [1, ...Array.from({ length: 14 }, () => 0)];
  const fixed = { letAutoSetFires: false } as const;
  const WAIT = SLOT_MOVE_WAIT_MS;

  /** Runs park keeping the exit cleanups, as the Queue engine would. */
  const runKeeping = (rec: Recording, token = createCancellationToken()) => {
    const replay = createReplayGame(rec, { token });
    const lines: { level: string; msg: string }[] = [];
    const cleanups = new Set<ExitCleanup>();
    const result = runSushiMode({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      mode: "park",
      log: (level, msg) => lines.push({ level, msg }),
      now: () => 5_000,
      settings: fixed,
      onExit: (cleanup) => {
        cleanups.add(cleanup);
        return () => cleanups.delete(cleanup);
      },
    });
    /** What the engine does when the Run ends. */
    const exit = async () => {
      for (const cleanup of cleanups) {
        await cleanup(replay.cleanup);
      }
    };
    return { replay, lines, result, exit, cleanups };
  };

  test("a clean rearrangement: the sushi cleared, MOVE on once, both Slot moves confirmed by their corners, MOVE off, then parked", async () => {
    const b0 = ["5 . # .h", "."];
    const b1 = [". 5 # .h", "."];
    const b2 = [". 5 . .h"];
    const b3 = [".h 5 . ."];
    const { replay, lines, result, cleanups } = runKeeping(
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook(greenFirst)],
            input: drag(0, 1),
          },
          { looks: [verifyLook(b0, [0, 1], VERIFY, b1)], input: gloveClick },
          { looks: [gloveLook("on")], input: drag(15, 2) },
          {
            looks: [verifyLook(b1, [15, 2], WAIT, b2, true)],
            input: drag(3, 0),
          },
          {
            looks: [verifyLook(b2, [3, 0], WAIT, b3, true), gloveLook("on")],
            input: gloveClick,
          },
          { looks: [gloveLook("off"), boardLook(b3)], input: drag(1, 0) },
          { looks: [verifyLook(b3, [1, 0], VERIFY, ["5h . . ."])] },
        ],
        mittens(b0)
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([
      [slotPoint(0), slotPoint(1)],
      [slotPoint(15), slotPoint(2)],
      [slotPoint(3), slotPoint(0)],
      [slotPoint(1), slotPoint(0)],
    ]);
    expect(replay.input.filter((i) => i.op === "click")).toHaveLength(2);
    expect(cleanups.size).toBe(0);
    expect(lines.map((l) => l.msg)).toEqual([
      "sushi-park: Fires left as they are — Let Auto set Fires is off",
      "sushi-park: Slot r1c0 -> r0c2: owned Slots must be one row-major block, r0c2 is a gap in the first 4 (the regular band)",
      "sushi-park: Hot Plate r0c3 -> r0c0: r0c0 is in the Hot band, under the Hot columns (1); its regular Plate goes to r0c3, in the regular band",
      "sushi-park: MOVE on — 2 Slot moves, 1 sushi cleared off them first",
      "sushi-park: MOVE off — the Slot moves are done",
      "sushi-park: park — 1 Move/Swap put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
      "sushi-park: done — 0 Merges and 1 Move/Swap in 1 plan, 0 re-plans; the Board is in the Parked layout",
    ]);
  });

  test("Let Auto set Fires on: k and the Fires picked on the Board the Slot moves make; the Slot moves come before the Fires are set", async () => {
    const rest = Array.from({ length: 12 }, () => ".").join(" ");
    const b0 = [`40 . .h ${rest}`, "40h 3"];
    const b1 = [`. 40 .h ${rest}`, "40h 3"];
    const b2 = [`.h 40 . ${rest}`, "40h 3"];
    const { replay, lines, result } = await run(
      "park",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: drag(0, 1),
          },
          { looks: [verifyLook(b0, [0, 1], VERIFY, b1)], input: gloveClick },
          { looks: [gloveLook("on")], input: drag(2, 0) },
          {
            looks: [
              verifyLook(b1, [2, 0], SLOT_MOVE_WAIT_MS, b2, true),
              gloveLook("on"),
            ],
            input: gloveClick,
          },
          { looks: [gloveLook("off"), boardLook(b2)], input: fireClick(1) },
        ],
        {
          ...mittens(b0),
          highestTierEver: 40,
          upgrades: { 27: 1, 42: 1 },
          fuel: 4,
        }
      )
    );
    await result.catch(() => undefined);

    expect(replay.input.slice(0, 5).map(where)).toEqual([
      [slotPoint(0), slotPoint(1)],
      GLOVE,
      [slotPoint(2), slotPoint(0)],
      GLOVE,
      firePointOf(1),
    ]);
    expect(lines.map((l) => l.msg).slice(0, 2)).toEqual([
      "sushi-park: Fires — green under column 1 (100.0% of sushi bucks), orange under the rest: fuel is the Bottleneck: 4 of 10 for the next Cook, 7 min at 50/h; 14 Fires to change",
      "sushi-park: Hot Plate r0c2 -> r0c0: r0c0 is in the Hot band, under the Hot columns (1); its regular Plate goes to r0c2, in the regular band",
    ]);
  });

  test("a deferral: no empty Slot to clear onto, so each Slot move is logged as deferred and the park goes on, never a Merge", async () => {
    const b0 = ["8 7 # #", "5 5"];
    const { replay, lines, result } = runKeeping(
      withSave(
        [{ looks: [...readyLooks(), boardLook(b0), firesLook()] }],
        mittens(b0)
      )
    );
    await result;

    expect(replay.input).toEqual([]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-park: Slot r1c0 -> r0c2 deferred: its sushi has no empty Slot to go to",
      "sushi-park: Slot r1c1 -> r0c3 deferred: its sushi has no empty Slot to go to",
    ]);
    expect(lines.at(-1)!.msg).toStartWith("sushi-park: done — 0 Merges");
  });

  test("a stuck Slot move: changed nothing twice, rearranging stops with a log line, MOVE off, parking goes on", async () => {
    const b0 = ["5 . # .", "."];
    const untaken = verifyLook(b0, [15, 2], WAIT, b0, true);
    const { replay, lines, result } = runKeeping(
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: gloveClick,
          },
          { looks: [gloveLook("on")], input: drag(15, 2) },
          { looks: [untaken], input: drag(15, 2) },
          { looks: [untaken, gloveLook("on")], input: gloveClick },
          { looks: [gloveLook("off"), boardLook(b0)] },
        ],
        mittens(b0)
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([
      [slotPoint(15), slotPoint(2)],
      [slotPoint(15), slotPoint(2)],
    ]);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-park: Slot moves stopped — Slot r1c0 -> r0c2 changed nothing twice; parking goes on"
    );
    expect(lines.at(-1)!.msg).toStartWith("sushi-park: done");
  });

  test("the glove turns on late (#244 live): the read after the click waits for it, and the Slot moves are made with MOVE on", async () => {
    const b0 = ["5 . # .", "."];
    const untaken = verifyLook(b0, [15, 2], WAIT, b0, true);
    const { replay, lines, result, cleanups } = runKeeping(
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: gloveClick,
          },
          {
            looks: [gloveLook("off"), gloveWaitLook("off", "on")],
            input: drag(15, 2),
          },
          { looks: [untaken], input: drag(15, 2) },
          { looks: [untaken, gloveLook("on")], input: gloveClick },
          { looks: [gloveLook("off"), boardLook(b0)] },
        ],
        mittens(b0)
      )
    );
    await result;

    expect(drags(replay.input)).toHaveLength(2);
    expect(cleanups.size).toBe(0);
    expect(lines.map((l) => l.msg)).not.toContain(
      "sushi-park: Slot moves skipped — MOVE mode did not turn on after a click on the glove"
    );
  });

  test("the glove never shows MOVE on after the click: no drag, and the exit cleanup stays to turn it off if it comes on late", async () => {
    const b0 = ["5 . # .", "."];
    const { replay, lines, result, cleanups, exit } = runKeeping(
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: gloveClick,
          },
          {
            looks: [
              gloveLook("off"),
              gloveWaitLook("off", "off"),
              // The engine's cleanup: MOVE came on after all.
              gloveLook("on"),
            ],
            input: gloveClick,
          },
          { looks: [gloveLook("off")] },
        ],
        mittens(b0)
      )
    );
    await result;

    expect(drags(replay.input)).toEqual([]);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-park: Slot moves skipped — MOVE mode did not turn on after a click on the glove"
    );
    expect(cleanups.size).toBe(1);
    await exit();
    expect(replay.input.filter((i) => i.op === "click")).toHaveLength(2);
  });

  test("Movement Mittens not owned (Save): the layout is left with one line, no glove click", async () => {
    const b0 = ["5 . # .", "."];
    const { replay, lines, result } = runKeeping(
      withSave([{ looks: [...readyLooks(), boardLook(b0), firesLook()] }], {
        ...mittens(b0),
        upgrades: {},
      })
    );
    await result;

    expect(replay.input).toEqual([]);
    expect(lines[1]!.msg).toBe(
      "sushi-park: Slot layout left as it is — 1 Slot move would fix it, but Movement Mittens is not owned (Save)"
    );
  });

  test("MOVE off after cancel: the cleanup clicks the glove and confirms it off", async () => {
    const token = createCancellationToken();
    const { replay, lines, result, exit } = runKeeping(
      cancelledMidMoves(),
      token
    );
    const sent = replay.game.drag;
    replay.game.drag = async (...args) => {
      await sent(...args);
      token.cancel();
    };

    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    await exit();

    expect(replay.input.map((i) => i.op)).toEqual(["click", "drag", "click"]);
    expect(replay.input.at(-1)).toMatchObject({ op: "click", point: GLOVE });
    expect(lines.at(-1)!.msg).toBe(
      "sushi-park: MOVE off — the Run ended with MOVE on"
    );
  });

  test("a locked session when the Run ends: the cleanup still turns MOVE off (ADR 0016)", async () => {
    const token = createCancellationToken();
    const b0 = ["5 . # .", "."];
    const { replay, lines, result, exit } = runKeeping(
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(b0), firesLook()],
            input: gloveClick,
          },
          { looks: [gloveLook("on")], input: drag(15, 2) },
          // The engine's cleanup: the session reads locked.
          {
            looks: [{ op: "sessionLocked", locked: true }, gloveLook("on")],
            input: gloveClick,
          },
          { looks: [{ op: "sessionLocked", locked: true }, gloveLook("off")] },
        ],
        mittens(b0)
      ),
      token
    );
    const sent = replay.game.drag;
    replay.game.drag = async (...args) => {
      await sent(...args);
      token.cancel();
    };

    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    await exit();

    expect(replay.input.map((i) => i.op)).toEqual(["click", "drag", "click"]);
    expect(replay.input.at(-1)).toMatchObject({ op: "click", point: GLOVE });
    expect(lines.at(-1)!.msg).toBe(
      "sushi-park: MOVE off — the Run ended with MOVE on"
    );
  });

  test("MOVE off after an error: the same cleanup runs", async () => {
    const token = createCancellationToken();
    const { replay, result, exit } = runKeeping(cancelledMidMoves(), token);
    const sent = replay.game.drag;
    replay.game.drag = async (...args) => {
      await sent(...args);
      throw new Error("the drag failed");
    };

    await expect(result).rejects.toThrow("the drag failed");
    await exit();

    expect(replay.input.at(-1)).toMatchObject({ op: "click", point: GLOVE });
  });
});

describe("Tier Vision", () => {
  test("most labels missing though its button looked on: clicked on, the Board read again", async () => {
    const b0 = ["4 3 ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          {
            looks: [...readyLooks(), boardLook(["? ? ."]), tiersLook(false)],
            input: { op: "click", point: TIER_BUTTON },
          },
          { looks: [tiersLook(true), boardLook(b0)] },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([{ op: "click", point: TIER_BUTTON }]);
    expect(lines[0]!.msg).toBe(
      "sushi-merge: Tier Vision on — most sushi on the Board showed no Tier label"
    );
    expect(lines.at(-1)!.msg).toStartWith("sushi-merge: done — 0 Merges");
  });

  test("labels still missing with Tier Vision on: the Run stops with a message, no drag", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave([{ looks: [...readyLooks(), boardLook(["? ? ."])] }], {
        rows: ["4 3 ."],
        highestTierEver: 4,
      })
    );
    await result;

    expect(replay.input).toEqual([]);
    expect(lines).toEqual([
      {
        level: "error",
        msg: "sushi-merge: stop — most sushi still show no readable Tier label with Tier Vision on",
      },
    ]);
  });
});

const seen = (point: { x: number; y: number }) => [{ point, score: 0.95 }];
const ESCAPE: RecordedInput = { op: "key", key: 0x1b };
const STEP_OFF: RecordedInput = {
  op: "key",
  key: 0x25,
  options: { holdTime: STEP_OFF_MS },
};
const STEP_BACK: RecordedInput = {
  op: "key",
  key: 0x27,
  options: { holdTime: STEP_BACK_MS },
};
const WALK_HOME: RecordedInput = {
  op: "key",
  key: 0x25,
  options: { holdTime: STEP_OFF_MS },
};
const click = (
  point: { x: number; y: number },
  options?: { times: number }
): RecordedInput => ({ op: "click", point, ...(options ? { options } : {}) });

describe("opening the station", () => {
  const b0 = ["4 3 ."];
  const LABEL = { x: 842, y: 240 };
  /** The Lava message's X, as soak 13 clicked it. */
  const MESSAGE_X = { x: 613, y: 52 };
  const MENU_BUTTON = { x: 887, y: 327 };
  /** Before the Escape: the game menu is not open. */
  const menuShut = { op: "look" as const, target: GAME_MENU, sightings: [] };
  /** After it: the Escape did not open the menu. */
  const noMenu = { op: "waitFor" as const, target: GAME_MENU, sightings: [] };
  const noLabel = { op: "look" as const, target: STATION_LABEL, sightings: [] };
  /** The town after Escape: neither the label nor the paper stack. */
  const noTown = {
    op: "look" as const,
    targets: TOWN_STATION,
    sightings: { label: [], stack: [] },
  };
  const labelGone = {
    op: "waitFor" as const,
    targets: TOWN_STATION,
    sightings: { label: [], stack: [] },
  };
  const labelSeen = {
    op: "waitFor" as const,
    targets: TOWN_STATION,
    sightings: { label: seen(LABEL), stack: [] },
  };
  const opened = [
    {
      op: "waitFor" as const,
      targets: STATION_TABS,
      sightings: { sushiTab: [], upgradeTab: seen({ x: 857, y: 70 }) },
    },
    stationLook("sushi-tab"),
    tabLook("sushi"),
    gloveLook("off"),
    tiersLook(true),
    boardLook(b0),
  ];
  const STEP_LEFT_LINE =
    "sushi-merge: step left — the Sushi Station label is not in view; the character may stand on the paper stack";
  const STEP_RIGHT_LINE =
    "sushi-merge: step right — the step left did not show the Sushi Station label; the character may stand far left of the paper stack";

  test("open on the UPGRADE tab (#244 live: an earlier upgrade Run left it there): the SUSHI tab is clicked and confirmed by its icon before the Board is read", async () => {
    const { replay, result } = await run(
      "merge",
      withSave(
        [
          {
            looks: [stationLook("upgrade-tab"), tabLook("upgrade")],
            input: click(SUSHI_TAB_POINT),
          },
          {
            looks: [
              tabWaitLook("upgrade", "sushi"),
              gloveLook("off"),
              tiersLook(true),
              boardLook(b0),
            ],
          },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([click(SUSHI_TAB_POINT)]);
  });

  // #294 live: the label over the paper stack opens the station when clicked.
  test("in the World 7 town: a click on the Sushi Station label", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: STATION_LABEL, sightings: seen(LABEL) },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([click(LABEL)]);
    expect(lines[0]!.msg).toBe("sushi-merge: station opened — attempt 1");
  });

  // #393: the Lava message sits over the label and stays until its X is clicked.
  test("the Lava message over the label: its X is clicked first, then the label", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [lavaMessageLook(true)], input: click(MESSAGE_X) },
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: STATION_LABEL, sightings: seen(LABEL) },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([click(MESSAGE_X), click(LABEL)]);
    expect(lines.map((l) => l.msg).slice(0, 2)).toEqual([
      "sushi-merge: close the message from Lava — it covers what is under it, and stays until its X is clicked",
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  test("the Lava message under the open world map: Escape closes the map, then its X is clicked, then the label", async () => {
    const { replay, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, lavaMessageLook(true)], input: click(MESSAGE_X) },
          {
            looks: [
              { ...noTown, sightings: { label: seen(LABEL), stack: [] } },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, click(MESSAGE_X), click(LABEL)]);
  });

  test("a Lava message that does not close: 3 clicks and a warning, then the open goes on", async () => {
    const stuck = { looks: [lavaMessageLook(true)], input: click(MESSAGE_X) };
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          stuck,
          stuck,
          stuck,
          {
            looks: [
              lavaMessageLook(true),
              stationLook("closed"),
              { op: "look", target: STATION_LABEL, sightings: seen(LABEL) },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      click(MESSAGE_X),
      click(MESSAGE_X),
      click(MESSAGE_X),
      click(LABEL),
    ]);
    expect(lines.find((l) => l.level === "warn")?.msg).toBe(
      "sushi-merge: the message from Lava is still there after 3 clicks on its X"
    );
  });

  // #244 pass 6: an open leaves the character by the stack, where the game
  // draws a chat bubble instead of the label once the station closes.
  test("in the town with the character on the paper stack: Escape, a step left off it, then the label", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          { looks: [labelSeen], input: click(LABEL) },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, STEP_OFF, click(LABEL)]);
    expect(lines.map((l) => l.msg).slice(0, 2)).toEqual([
      STEP_LEFT_LINE,
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  // #244 pass 4: after the station closed the game hid the label behind a
  // chat bubble, the character beside the stack; a click on the stack shows it.
  test("the label hidden by the stack's bubble: a click on the paper stack, then the label", async () => {
    const STACK = { x: 623, y: 268 };
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          {
            looks: [
              noMenu,
              { ...noTown, sightings: { label: [], stack: seen(STACK) } },
            ],
            input: click(STACK),
          },
          {
            looks: [
              {
                op: "waitFor",
                target: STATION_LABEL,
                sightings: seen(LABEL),
              },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, click(STACK), click(LABEL)]);
    expect(lines.map((l) => l.msg).slice(0, 2)).toEqual([
      "sushi-merge: click the paper stack — the Sushi Station label is hidden; a click on the stack shows it",
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  // #244 pass 4: on the stack the character hides it; the step left shows
  // the stack, and its click the label.
  test("on the paper stack with the label hidden: a step left, a click on the stack, then the label", async () => {
    const STACK = { x: 635, y: 265 };
    const { replay, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          {
            looks: [
              { ...labelGone, sightings: { label: [], stack: seen(STACK) } },
            ],
            input: click(STACK),
          },
          {
            looks: [
              {
                op: "waitFor",
                target: STATION_LABEL,
                sightings: seen(LABEL),
              },
            ],
            input: click(LABEL),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      click(STACK),
      click(LABEL),
    ]);
  });

  // #244 pass 4: far left the step right brought the stack in at the
  // window's right edge, its label cut; taps right bring it near.
  test("far left: the step right shows the stack at the right edge, taps right bring it near, then the label", async () => {
    const town = (label: typeof LABEL | null, x: number) => ({
      op: "look" as const,
      targets: TOWN_STATION,
      sightings: {
        label: label === null ? [] : seen(label),
        stack: seen({ x, y: 268 }),
      },
    });
    const TAP: RecordedInput = {
      op: "key",
      key: 0x27,
      options: { holdTime: STACK_TAP_MS },
    };
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          {
            looks: [
              {
                ...labelGone,
                sightings: { label: [], stack: seen({ x: 916, y: 272 }) },
              },
            ],
            input: TAP,
          },
          { looks: [town(null, 852)], input: TAP },
          { looks: [town(null, 752)], input: TAP },
          { looks: [town(LABEL, 705)], input: click(LABEL) },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      TAP,
      TAP,
      TAP,
      click(LABEL),
    ]);
    expect(lines.map((l) => l.msg).slice(0, 3)).toEqual([
      STEP_LEFT_LINE,
      "sushi-merge: walk right — the paper stack is at x 916, too far right for its label to be in view",
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  // #244 pass 7: with no panel open, the Escape opened the game menu, and
  // the menu took the step left, so the character stayed on the stack.
  test("on the paper stack with no panel open: the Escape opens the game menu, a second Escape closes it, then the step left", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          {
            looks: [
              {
                op: "waitFor",
                target: GAME_MENU,
                sightings: seen(MENU_BUTTON),
              },
            ],
            input: ESCAPE,
          },
          { looks: [menuShut, noTown], input: STEP_OFF },
          { looks: [labelSeen], input: click(LABEL) },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, ESCAPE, STEP_OFF, click(LABEL)]);
    expect(lines.map((l) => l.msg).slice(0, 3)).toEqual([
      "sushi-merge: close the game menu — the Escape opened it: no panel was open",
      STEP_LEFT_LINE,
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  // #294: far left of the stack the window's right edge cuts the label, and
  // the step left cuts more of it; a step right, past where it stood, shows it.
  test("far left of the paper stack: the step left does not show the label, a step right does", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          { looks: [labelGone], input: STEP_BACK },
          { looks: [labelSeen], input: click(LABEL) },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, STEP_OFF, STEP_BACK, click(LABEL)]);
    expect(lines.map((l) => l.msg).slice(0, 3)).toEqual([
      STEP_LEFT_LINE,
      STEP_RIGHT_LINE,
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  test("elsewhere: Escape and the walk to either side and back, then MAP, WORLD 7 and TELEPORT before the label", async () => {
    const MAP = { x: 778, y: 540 };
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          { looks: [labelGone], input: STEP_BACK },
          { looks: [labelGone], input: WALK_HOME },
          {
            looks: [
              { op: "waitFor", target: MAP_BUTTON, sightings: seen(MAP) },
            ],
            input: click(MAP),
          },
          { looks: [], input: click(WORLD_7_TAB, { times: 2 }) },
          { looks: [], input: click(TELEPORT_BUTTON) },
          { looks: [labelSeen], input: click(LABEL) },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      STEP_BACK,
      WALK_HOME,
      click(MAP),
      click(WORLD_7_TAB, { times: 2 }),
      click(TELEPORT_BUTTON),
      click(LABEL),
    ]);
    expect(lines.map((l) => l.msg).slice(0, 5)).toEqual([
      STEP_LEFT_LINE,
      STEP_RIGHT_LINE,
      "sushi-merge: walk back left — the Sushi Station label was on neither side; the character goes back where it stood",
      "sushi-merge: teleport to the World 7 town — the Sushi Station label is not in view",
      "sushi-merge: station opened — attempt 1",
    ]);
  });

  test("three failed attempts end the Run with a log line, before any drag; the walk happens once and ends where it began (#294)", async () => {
    const none = [
      stationLook("closed"),
      noLabel,
      { op: "waitFor" as const, target: MAP_BUTTON, sightings: [] },
      menuShut,
    ];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noLabel, menuShut], input: ESCAPE },
          { looks: [noMenu, noTown], input: STEP_OFF },
          { looks: [labelGone], input: STEP_BACK },
          { looks: [labelGone], input: WALK_HOME },
          { looks: none, input: ESCAPE },
          { looks: [noMenu, noTown, ...none], input: ESCAPE },
          { looks: [noMenu, noTown, none[2]!] },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      ESCAPE,
      STEP_OFF,
      STEP_BACK,
      WALK_HOME,
      ESCAPE,
      ESCAPE,
    ]);
    expect(
      lines.filter(
        (l) =>
          !l.msg.includes("teleport") &&
          !l.msg.includes("step ") &&
          !l.msg.includes("walk back")
      )
    ).toEqual([
      {
        level: "error",
        msg: "sushi-merge: stop — the Sushi Station did not open in 3 attempts (attempt 1: no MAP button; attempt 2: no MAP button; attempt 3: no MAP button)",
      },
    ]);
  });
});

describe("stops", () => {
  test("no Save: merge stops with a message before any input", async () => {
    const { replay, lines, result } = await run(
      "merge",
      recording([{ looks: [] }])
    );
    await result;

    expect(replay.input).toEqual([]);
    expect(lines[0]!.level).toBe("error");
    expect(lines[0]!.msg).toStartWith("sushi-merge: stop — no Save yet");
  });

  test("the game takes no drag three times in a row: the Run stops", async () => {
    // Each dropped step is sent once more at once (#244 soak 5): two plans,
    // four drags the game took no notice of.
    const b0 = ["5 5 3 3 ."];
    const untaken = verifyLook(b0, [1, 0], VERIFY, b0, true);
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken] },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toHaveLength(4);
    expect(lines.map((l) => l.msg).slice(-3)).toEqual([
      "sushi-merge: re-plan — step 1 of 2 (merge r0c1 onto r0c0): nothing on the Board changed, the drag was not taken, sent twice",
      "sushi-merge: stop — the game took none of the last 4 drags",
      "sushi-merge: ended — 0 Merges and 0 Move/Swaps in 2 plans, 2 re-plans",
    ]);
  });

  test("a plan whose first drag the game took starts the count of drops again: two drops, a taken drag, two drops, and the Run goes on (#244 live)", async () => {
    const b0 = ["5 5 3 3 ."];
    const b1 = ["6 . 3 3 ."];
    const b2 = ["6 . 4 . ."];
    const untaken = verifyLook(b0, [1, 0], VERIFY, b0, true);
    const untakenB1 = verifyLook(b1, [3, 2], VERIFY, b1, true);
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [verifyLook(b0, [1, 0], VERIFY, b1)], input: drag(3, 2) },
          { looks: [untakenB1], input: drag(3, 2) },
          { looks: [untakenB1], input: drag(3, 2) },
          { looks: [verifyLook(b1, [3, 2], VERIFY, b2)] },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toHaveLength(6);
    const msgs = lines.map((l) => l.msg);
    expect(msgs).not.toContain(
      "sushi-merge: stop — the game took none of the last 3 drags"
    );
    expect(msgs.at(-1)).toStartWith("sushi-merge: done — 2 Merges");
  });
});
