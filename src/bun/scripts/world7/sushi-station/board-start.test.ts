// Around the Merges of a Cook Run, on Recordings: the station is opened, MOVE
// mode and Tier Vision are set right, the Board is read, the Slot layout and
// the Fires are laid, and at the end the Board is organized (ADR 0010, 0119).

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import { contextFromSave, defaultContext } from "@/shared/sushi/board";
import { stationModelFromSave } from "@/shared/sushi/optimizer";
import type { SushiSettings } from "@/types/scripts";
import type { Game } from "../../../game/game";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import type { RunSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { type ExitCleanup, noExit, type OnExit } from "../../define-script";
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
import { createBoardReader, sushiSaveOf } from "./board-reader";
import { firstRead, parkLayout } from "./board-start";
import { carryOut } from "./carry-out";
import { VERIFY_TIMEOUT_MS } from "./carry-out";
import { FIRE_SETTLE_READS } from "./fires";
import { organizeBoard } from "./organize";
import { SLOT_MOVE_WAIT_MS } from "./slot-layout";
import {
  GLOVE,
  openStation,
  STATION_TABS,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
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

type Steps = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  /** `open` ends once the Board is read; `park` lays and organizes it too. */
  upTo: "open" | "park";
  log: StationLog;
  settings?: SushiSettings;
  onExit?: OnExit;
};

/** The steps of a Cook Run around its Cooks and Merges, in its order; false
 *  when one of them stops it. */
const playSteps = async (run: Steps): Promise<boolean> => {
  const { game, token, log } = run;
  if (
    !(await openStation(game, token, log)) ||
    !(await turnMoveOff(game, log)) ||
    !(await turnTierVisionOn(game, log))
  ) {
    return false;
  }
  const reader = createBoardReader({
    game,
    save: run.save,
    log,
    now: () => 5_000,
  });
  const first = await firstRead(game, reader, log);
  if (first === null) {
    return false;
  }
  if (run.upTo === "open") {
    return true;
  }
  const snapshot = run.save.latest();
  const save = sushiSaveOf(snapshot);
  const station = snapshot === null ? null : parseSushiStation(snapshot.save);
  const model = station === null ? null : stationModelFromSave(station);
  const laid = await parkLayout(
    game,
    reader,
    first,
    save,
    model,
    run.settings ?? {},
    log,
    run.onExit ?? noExit
  );
  if (laid === null) {
    return false;
  }
  let read = laid.read;
  await organizeBoard({
    token,
    log,
    board: () => ({ ...read.board, fires: laid.fires }),
    contextOf: (board) =>
      save === null ? defaultContext(64) : contextFromSave(save, board),
    effects: model ?? { slotEffectBase: 1, fireEffectBase: 1 },
    carry: async (steps) => {
      read = (await carryOut(steps, read, game, reader, () => {})).read;
    },
  });
  return true;
};

const run = async (
  upTo: Steps["upTo"],
  rec: Recording,
  token = createCancellationToken(),
  settings?: SushiSettings
) => {
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const result = playSteps({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    upTo,
    log: (level, msg) => lines.push({ level, msg }),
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

const gloveClick: RecordedInput = {
  op: "click",
  point: GLOVE,
  options: { times: 1, interval: 50, holdTime: 25 },
};

describe("MOVE mode", () => {
  test("found on: turned off with one click on the glove before any drag", async () => {
    const b0 = ["4 3 ."];
    const { replay, lines, result } = await run(
      "open",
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
      msg: "MOVE off — the glove showed MOVE mode on",
    });
  });

  test("a cancel while the Board is organized leaves MOVE off: the glove is not clicked again", async () => {
    const b0 = ["3 . 5 3"];
    const token = createCancellationToken();
    const rec = withSave(
      [
        {
          looks: [stationLook("sushi-tab"), tabLook("sushi"), gloveLook("on")],
          input: gloveClick,
        },
        {
          looks: [
            gloveLook("off"),
            tiersLook(true),
            boardLook(b0),
            firesLook(),
          ],
          input: drag(3, 1),
        },
        { looks: [verifyLook(b0, [3, 1], VERIFY, ["3 3 5 ."])] },
      ],
      { rows: b0, highestTierEver: 5 }
    );
    const { replay, result } = await run("park", rec, token);
    const sent = replay.game.drag;
    replay.game.drag = async (...args) => {
      await sent(...args);
      token.cancel();
    };

    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    expect(replay.input.map((i) => i.op)).toEqual(["click", "drag"]);
  });
});

const fireClick = (column: number): RecordedInput => ({
  op: "click",
  point: firePointOf(column),
  options: { interval: 27, holdTime: 27 },
});

describe("the Fires, and the Board organized", () => {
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
      "Fires left as they are — no Save, so no fuel and no Bottleneck to set them by",
      "organize — 2 Move/Swaps put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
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
      "Fires — green under column 3 (100.0% of sushi bucks), orange under the rest: fuel is the Bottleneck: 4 of 10 for the next Cook, 7 min at 50/h; 14 Fires to change",
      "Slot layout left as it is — 8 Slot moves would fix it, but Movement Mittens is not owned (Save)",
      "organize — 5 Move/Swaps put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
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
      "Fires — green under column 3 (100.0% of sushi bucks), green under the rest: Slots are the Bottleneck: no empty Slot, fuel reaches the cap in 3.0 h; already set"
    );
  });

  test("Let the script set Fires off: the Fires are left as they are", async () => {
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
      "Fires left as they are — Let the script set Fires is off"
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
      msg: "Fire under column 1 showed green after a click, expected orange — left as it is",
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
      msg: "Fires under columns 4, 5 left as they are — the daily gift banner's CLAIM button covers them: a click there opens the gift panel; claim the gift to free them",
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
      msg: "Fire under column 2 showed no Fire after a click, expected orange — something covers the station: no more Fire clicks",
    });
    expect(lines).toContainEqual({
      level: "error",
      msg: "stop — the station is not in view after a Fire click: a click opened something over it",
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
    const result = playSteps({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      upTo: "park",
      log: (level, msg) => lines.push({ level, msg }),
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
      "Fires left as they are — Let the script set Fires is off",
      "Slot r1c0 -> r0c2: owned Slots must be one row-major block, r0c2 is a gap in the first 4 (the regular band)",
      "Hot Plate r0c3 -> r0c0: r0c0 is in the Hot band, under the Hot columns (1); its regular Plate goes to r0c3, in the regular band",
      "MOVE on — 2 Slot moves, 1 sushi cleared off them first",
      "MOVE off — the Slot moves are done",
      "organize — 1 Move/Swap put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first",
    ]);
  });

  test("Let the script set Fires on: k and the Fires picked on the Board the Slot moves make; the Slot moves come before the Fires are set", async () => {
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
      "Fires — green under column 1 (100.0% of sushi bucks), orange under the rest: fuel is the Bottleneck: 4 of 10 for the next Cook, 7 min at 50/h; 14 Fires to change",
      "Hot Plate r0c2 -> r0c0: r0c0 is in the Hot band, under the Hot columns (1); its regular Plate goes to r0c2, in the regular band",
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
      "Slot r1c0 -> r0c2 deferred: its sushi has no empty Slot to go to",
      "Slot r1c1 -> r0c3 deferred: its sushi has no empty Slot to go to",
    ]);
    expect(await result).toBe(true);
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
      "Slot moves stopped — Slot r1c0 -> r0c2 changed nothing twice; parking goes on"
    );
    expect(await result).toBe(true);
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
      "Slot moves skipped — MOVE mode did not turn on after a click on the glove"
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
      "Slot moves skipped — MOVE mode did not turn on after a click on the glove"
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
      "Slot layout left as it is — 1 Slot move would fix it, but Movement Mittens is not owned (Save)"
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
    expect(lines.at(-1)!.msg).toBe("MOVE off — the Run ended with MOVE on");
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
    expect(lines.at(-1)!.msg).toBe("MOVE off — the Run ended with MOVE on");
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
      "open",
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
      "Tier Vision on — most sushi on the Board showed no Tier label"
    );
    expect(await result).toBe(true);
  });

  test("labels still missing with Tier Vision on: the Run stops with a message, no drag", async () => {
    const { replay, lines, result } = await run(
      "open",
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
        msg: "stop — most sushi still show no readable Tier label with Tier Vision on",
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
    "step left — the Sushi Station label is not in view; the character may stand on the paper stack";
  const STEP_RIGHT_LINE =
    "step right — the step left did not show the Sushi Station label; the character may stand far left of the paper stack";

  test("open on the UPGRADE tab (#244 live: an earlier upgrade Run left it there): the SUSHI tab is clicked and confirmed by its icon before the Board is read", async () => {
    const { replay, result } = await run(
      "open",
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
      "open",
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
    expect(lines[0]!.msg).toBe("station opened — attempt 1");
  });

  // #393: the Lava message sits over the label and stays until its X is clicked.
  test("the Lava message over the label: its X is clicked first, then the label", async () => {
    const { replay, lines, result } = await run(
      "open",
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
      "close the message from Lava — it covers what is under it, and stays until its X is clicked",
      "station opened — attempt 1",
    ]);
  });

  test("the Lava message under the open world map: Escape closes the map, then its X is clicked, then the label", async () => {
    const { replay, result } = await run(
      "open",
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
      "open",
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
      "the message from Lava is still there after 3 clicks on its X"
    );
  });

  // #244 pass 6: an open leaves the character by the stack, where the game
  // draws a chat bubble instead of the label once the station closes.
  test("in the town with the character on the paper stack: Escape, a step left off it, then the label", async () => {
    const { replay, lines, result } = await run(
      "open",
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
      "station opened — attempt 1",
    ]);
  });

  // #244 pass 4: after the station closed the game hid the label behind a
  // chat bubble, the character beside the stack; a click on the stack shows it.
  test("the label hidden by the stack's bubble: a click on the paper stack, then the label", async () => {
    const STACK = { x: 623, y: 268 };
    const { replay, lines, result } = await run(
      "open",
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
      "click the paper stack — the Sushi Station label is hidden; a click on the stack shows it",
      "station opened — attempt 1",
    ]);
  });

  // #244 pass 4: on the stack the character hides it; the step left shows
  // the stack, and its click the label.
  test("on the paper stack with the label hidden: a step left, a click on the stack, then the label", async () => {
    const STACK = { x: 635, y: 265 };
    const { replay, result } = await run(
      "open",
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
      "open",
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
      "walk right — the paper stack is at x 916, too far right for its label to be in view",
      "station opened — attempt 1",
    ]);
  });

  // #244 pass 7: with no panel open, the Escape opened the game menu, and
  // the menu took the step left, so the character stayed on the stack.
  test("on the paper stack with no panel open: the Escape opens the game menu, a second Escape closes it, then the step left", async () => {
    const { replay, lines, result } = await run(
      "open",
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
      "close the game menu — the Escape opened it: no panel was open",
      STEP_LEFT_LINE,
      "station opened — attempt 1",
    ]);
  });

  // #294: far left of the stack the window's right edge cuts the label, and
  // the step left cuts more of it; a step right, past where it stood, shows it.
  test("far left of the paper stack: the step left does not show the label, a step right does", async () => {
    const { replay, lines, result } = await run(
      "open",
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
      "station opened — attempt 1",
    ]);
  });

  test("elsewhere: Escape and the walk to either side and back, then MAP, WORLD 7 and TELEPORT before the label", async () => {
    const MAP = { x: 778, y: 540 };
    const { replay, lines, result } = await run(
      "open",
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
      "walk back left — the Sushi Station label was on neither side; the character goes back where it stood",
      "teleport to the World 7 town — the Sushi Station label is not in view",
      "station opened — attempt 1",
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
      "open",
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
        msg: "stop — the Sushi Station did not open in 3 attempts (attempt 1: no MAP button; attempt 2: no MAP button; attempt 3: no MAP button)",
      },
    ]);
  });
});
