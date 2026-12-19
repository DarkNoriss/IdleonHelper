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
import {
  GLOVE,
  MAP_BUTTON,
  PAPER_STACK,
  STATION_OPTION,
  STATION_TABS,
  TELEPORT_BUTTON,
  WORLD_7_TAB,
} from "./station";
import {
  runSushiMode,
  type SushiMode,
  type SushiSettings,
} from "./sushi-modes";
import {
  boardLook,
  fireColumnLook,
  firePointOf,
  firesLook,
  gloveLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
  stationLook,
  TIER_BUTTON,
  tiersLook,
  verifyLook,
} from "./sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-modes-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The Save every test Run reads: received at 1 000, before any action (the clock reads 5 000). */
const withSave = (steps: Recording["steps"], save: SaveSpec): Recording =>
  recording(steps, [saveRead(dir, save)]);

const run = async (
  mode: SushiMode,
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
const VERIFY = 2750;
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
    const b0 = ["5 5 3 3 ."];
    const covered = ["6 . ? 3 ."];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          {
            looks: [
              verifyLook(b0, [1, 0], VERIFY, covered),
              verifyLook(covered, [2], SETTLE, covered, true),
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
        msg: "sushi-merge: sushi board: Unreadable Slots r0c2 (Save T3, not touched)",
      },
      {
        level: "info",
        msg: "sushi-merge: re-plan — step 1 of 2 (merge r0c1 onto r0c0): the read differs from the Prediction at r0c2 ?/T3 (read/predicted)",
      },
      {
        level: "warn",
        msg: "sushi-merge: done — 1 Merge and 0 Move/Swaps in 1 plan, 1 re-plan; no pair left to Merge; Unreadable Slots r0c2",
      },
    ]);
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
            looks: [stationLook("sushi-tab"), gloveLook("on")],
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
          looks: [stationLook("sushi-tab"), gloveLook("on")],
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
          // 1 250 ms + 100 per lift, + 1 500 margin
          { looks: [verifyLook(b0, [0, 1, 2, 3], 2850, b1)] },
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
          // Column 1 stays green after its click.
          { looks: [fireColumnLook(0, 1)], input: fireClick(1) },
        ],
        save(4)
      )
    );
    await result.catch(() => undefined);

    expect(replay.input[0]).toMatchObject({
      op: "click",
      point: firePointOf(0),
    });
    expect(lines[1]).toEqual({
      level: "warn",
      msg: "sushi-park: Fire under column 1 showed green after a click, expected orange — left as it is",
    });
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
const click = (
  point: { x: number; y: number },
  options?: { times: number }
): RecordedInput => ({ op: "click", point, ...(options ? { options } : {}) });

describe("opening the station", () => {
  const b0 = ["4 3 ."];
  const STACK = { x: 345, y: 140 };
  const OPTION = { x: 455, y: 90 };
  const opened = [
    {
      op: "waitFor" as const,
      targets: STATION_TABS,
      sightings: { sushiTab: [], upgradeTab: seen({ x: 857, y: 70 }) },
    },
    stationLook("sushi-tab"),
    gloveLook("off"),
    tiersLook(true),
    boardLook(b0),
  ];

  test("in the World 7 town: the paper stack, then its Sushi Station option", async () => {
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          {
            looks: [
              stationLook("closed"),
              { op: "look", target: PAPER_STACK, sightings: seen(STACK) },
            ],
            input: click(STACK),
          },
          {
            looks: [
              {
                op: "waitFor",
                target: STATION_OPTION,
                sightings: seen(OPTION),
              },
            ],
            input: click(OPTION),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([click(STACK), click(OPTION)]);
    expect(lines[0]!.msg).toBe("sushi-merge: station opened — attempt 1");
  });

  test("elsewhere: Escape, then MAP, WORLD 7 and TELEPORT before the paper stack", async () => {
    const MAP = { x: 778, y: 540 };
    const noStack = { op: "look" as const, target: PAPER_STACK, sightings: [] };
    const { replay, result } = await run(
      "merge",
      withSave(
        [
          { looks: [stationLook("closed"), noStack], input: ESCAPE },
          {
            looks: [
              noStack,
              { op: "waitFor", target: MAP_BUTTON, sightings: seen(MAP) },
            ],
            input: click(MAP),
          },
          { looks: [], input: click(WORLD_7_TAB, { times: 2 }) },
          { looks: [], input: click(TELEPORT_BUTTON) },
          {
            looks: [
              { op: "waitFor", target: PAPER_STACK, sightings: seen(STACK) },
            ],
            input: click(STACK),
          },
          {
            looks: [
              {
                op: "waitFor",
                target: STATION_OPTION,
                sightings: seen(OPTION),
              },
            ],
            input: click(OPTION),
          },
          { looks: opened },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([
      ESCAPE,
      click(MAP),
      click(WORLD_7_TAB, { times: 2 }),
      click(TELEPORT_BUTTON),
      click(STACK),
      click(OPTION),
    ]);
  });

  test("three failed attempts end the Run with a log line, before any drag", async () => {
    const none = [
      stationLook("closed"),
      { op: "look" as const, target: PAPER_STACK, sightings: [] },
      { op: "waitFor" as const, target: MAP_BUTTON, sightings: [] },
    ];
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: none, input: ESCAPE },
          { looks: none, input: ESCAPE },
          { looks: none, input: ESCAPE },
          { looks: none },
        ],
        { rows: b0, highestTierEver: 4 }
      )
    );
    await result;

    expect(replay.input).toEqual([ESCAPE, ESCAPE, ESCAPE]);
    expect(lines.filter((l) => !l.msg.includes("teleport"))).toEqual([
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
    const b0 = ["5 5 3 3 ."];
    const untaken = verifyLook(b0, [1, 0], VERIFY, b0, true);
    const { replay, lines, result } = await run(
      "merge",
      withSave(
        [
          { looks: [...readyLooks(), boardLook(b0)], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken], input: drag(1, 0) },
          { looks: [untaken] },
        ],
        { rows: b0, highestTierEver: 5 }
      )
    );
    await result;

    expect(drags(replay.input)).toHaveLength(3);
    expect(lines.map((l) => l.msg).slice(-3)).toEqual([
      "sushi-merge: re-plan — step 1 of 2 (merge r0c1 onto r0c0): nothing on the Board changed, the drag was not taken",
      "sushi-merge: stop — the game took none of the last 3 drags",
      "sushi-merge: ended — 0 Merges and 0 Move/Swaps in 3 plans, 3 re-plans",
    ]);
  });
});
