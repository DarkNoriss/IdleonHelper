import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { POSITIONS } from "@/shared/sushi/board";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/sushi/overlay";
import type { SlotRead, SlotsRead } from "../../../game/game";
import { bindSave, noSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import {
  boardFromRead,
  createBoardReader,
  DROP_ANIMATION_MS,
  KEPT_FRAMES_MAX,
  type SushiSave,
  slotState,
} from "./board-reader";

const PANEL = { h: 64, s: 84, v: 70 };
const HOT_PLATE = { h: 175, s: 207, v: 106 };
const REGULAR = { h: 65, s: 99, v: 49 };

const read = (overrides: Partial<SlotRead>): SlotRead => ({
  value: null,
  best: 40,
  nextBest: 41,
  nearest: 0,
  hsv: PANEL,
  bright: 0,
  ...overrides,
});

const tier = (value: number): SlotRead =>
  read({ value, best: 0, nearest: value % 10, hsv: HOT_PLATE, bright: 500 });
const empty = read({ hsv: HOT_PLATE });
const unreadable = (nearest: number): SlotRead =>
  read({ nearest, best: 9, hsv: HOT_PLATE, bright: 450 });

/** A Board of 120 reads: the given ones first, then locked positions. */
const board = (first: SlotRead[]): SlotsRead => ({
  slots: Array.from({ length: POSITIONS }, (_, i) => first[i] ?? read({})),
  timedOut: false,
});

/** A Save whose first positions are Hot Plates holding these Tiers (null empty). */
const save = (
  tiers: (number | null)[],
  receivedAt = 1_000,
  owned = tiers.length
): SushiSave => ({
  tiers: Array.from({ length: POSITIONS }, (_, i) =>
    i < tiers.length ? (tiers[i] ?? 0) - 1 : -1
  ),
  plates: Array.from({ length: POSITIONS }, (_, i) => (i < owned ? 1 : -1)),
  upgrades: [owned - 10],
  fires: Array.from({ length: 15 }, () => 1),
  stats: [],
  discovery: [],
  receivedAt,
});

describe("Slot states from one read", () => {
  test("panel corner is locked; any Plate colour is a Slot; bright without a label is Unreadable", () => {
    expect(slotState(read({}))).toEqual({ kind: "locked" });
    expect(slotState(read({ hsv: REGULAR }))).toEqual({ kind: "empty" });
    expect(slotState(read({ hsv: { h: 120, s: 10, v: 200 } }))).toEqual({
      kind: "empty",
    });
    expect(slotState(tier(42))).toEqual({ kind: "tier", tier: 42 });
    expect(slotState(unreadable(3))).toEqual({ kind: "unreadable" });
  });
});

describe("the Board from a read and the Save", () => {
  test("Plates and Fires come from the Save; the screen gives the sushi", () => {
    const reading = boardFromRead(
      board([tier(12), empty]),
      save([12, null], 1_000, 2)
    );
    expect(reading.board.positions.slice(0, 3)).toEqual([
      { kind: "slot", plate: 1, sushi: 12 },
      { kind: "slot", plate: 1, sushi: null },
      { kind: "locked" },
    ]);
    expect(reading.board.fires).toHaveLength(15);
    expect(reading.board.fires[0]).toBe(1);
  });

  test("an Unreadable Slot takes the Save's Tier when the Save arrived a cloud-write interval after the last action there and the read agrees", () => {
    const reading = boardFromRead(
      board([unreadable(2), tier(5)]),
      save([12, 5], 1_500 + CLOUD_WRITE_INTERVAL_MS + 1),
      (at) => (at === 0 ? 1_500 : undefined)
    );
    expect(reading.board.positions[0]).toEqual({
      kind: "slot",
      plate: 1,
      sushi: 12,
    });
    expect(reading.unreadable).toEqual([
      { position: 0, saveTier: 12, labelled: true },
    ]);
  });

  test("an Unreadable Slot stays unreadable on a stale Save, an empty Save Slot, or a Tier the read rejects", () => {
    const stale = boardFromRead(
      board([unreadable(2)]),
      save([12], 1_000),
      () => 2_000
    );
    // Arrived after the action, but may have been written before it: the
    // game writes its cloud Save once a cloud-write interval.
    const writtenBefore = boardFromRead(
      board([unreadable(2)]),
      save([12], 2_000 + CLOUD_WRITE_INTERVAL_MS),
      () => 2_000
    );
    const saysEmpty = boardFromRead(board([unreadable(2)]), save([null]));
    const rejected = boardFromRead(board([unreadable(7)]), save([12]));
    const noSave = boardFromRead(board([unreadable(2)]), null);
    for (const reading of [stale, writtenBefore, saysEmpty, rejected, noSave]) {
      expect(reading.board.positions[0]).toEqual({
        kind: "slot",
        plate: reading === noSave ? 0 : 1,
        sushi: "unreadable",
      });
      expect(reading.unreadable[0]!.labelled).toBe(false);
    }
    expect(noSave.unreadable).toEqual([{ position: 0, labelled: false }]);
  });

  test("most occupied Slots unreadable is Tier Vision off", () => {
    expect(
      boardFromRead(board([unreadable(1), unreadable(2), tier(3)]), null)
        .tierVisionOff
    ).toBe(true);
    expect(
      boardFromRead(board([unreadable(1), tier(2), tier(3)]), null)
        .tierVisionOff
    ).toBe(false);
    expect(boardFromRead(board([empty]), null).tierVisionOff).toBe(false);
  });

  test("cross-checks name owned positions, the owned count and Tiers; a Save older than an action is not held against the screen", () => {
    // Screen: Slots at 0..2; the Save owns 0, 1 and 3 (count 3).
    const s = save([12, 5], 1_000, 2);
    const plates = [...s.plates];
    plates[3] = 1;
    const reading = boardFromRead(
      board([tier(13), tier(6), empty]),
      { ...s, plates, upgrades: [-7] },
      (at) => (at === 0 ? 5_000 : undefined)
    );
    expect(reading.disagreements).toEqual({
      slotsNotInSave: [2],
      slotsOnlyInSave: [3],
      ownedCount: null,
      tiers: [{ position: 1, screen: 6, save: 5 }],
    });

    const counted = boardFromRead(board([tier(12)]), {
      ...save([12], 1_000, 1),
      upgrades: [0],
    });
    expect(counted.disagreements?.ownedCount).toEqual({ screen: 1, save: 10 });
  });
});

const snapshot = (sushi: SushiSave): SaveSnapshot => ({
  save: {
    data: {
      Sushi: JSON.stringify([
        sushi.tiers,
        sushi.plates,
        sushi.upgrades,
        sushi.fires,
      ]),
    },
  },
  lastUpdated: null,
  receivedAt: sushi.receivedAt,
  fromCache: false,
});

const runSave = (latest: SaveSnapshot | null) =>
  bindSave({ ...noSave, latest: () => latest }, createCancellationToken());

describe("the Run's Board reader", () => {
  test("an Unreadable Slot's Frame is kept under the Run's folder, logged and listed for the summary", async () => {
    const fake = createFakeGame(undefined, () =>
      board([unreadable(7), tier(3)])
    );
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir: "C:/runs/run-1",
    });

    const result = await reader.read();

    const reads = fake.calls.filter((c) => c.op === "readSlots");
    expect(reads.map((c) => c.options)).toEqual([
      undefined,
      { saveFrameTo: join("C:/runs/run-1", "unreadable-000.png") },
    ]);
    expect(result.board.positions[0]).toMatchObject({ sushi: "unreadable" });
    expect(result.frame).toContain("unreadable-000.png");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatch(/^warn: sushi board: Unreadable Slots r0c0/);
    expect(logs[0]).toContain("unreadable-000.png");
    expect(reader.unreadableSlots()).toEqual([
      {
        position: 0,
        saveTier: 12,
        labelled: false,
        frame: result.frame!,
      },
    ]);
  });

  test("an Unreadable Slot gone on the read that keeps the Frame (an animation that ended, #244 live) is not logged, kept or listed", async () => {
    let reads = 0;
    const fake = createFakeGame(undefined, () =>
      reads++ === 0
        ? board([unreadable(7), tier(3)])
        : board([tier(12), tier(3)])
    );
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir: "C:/runs/run-1",
    });

    const result = await reader.read();

    expect(result.board.positions[0]).toMatchObject({ sushi: 12 });
    expect(result.frame).toBeUndefined();
    expect(logs).toEqual([]);
    expect(reader.unreadableSlots()).toEqual([]);
  });

  // #259: the game animates the Slots of a drag for a few hundred ms after
  // it (see board-frames.test.ts); a read then misses their Tier labels.
  test("a Slot the Script just acted on that reads Unreadable is waited for until its label shows: no log, no Frame, no summary entry (#259)", async () => {
    let reads = 0;
    const fake = createFakeGame(undefined, () =>
      reads++ === 0
        ? board([unreadable(7), tier(3)])
        : board([tier(12), tier(3)])
    );
    const logs: string[] = [];
    let now = 2_000;
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir: "C:/runs/run-1",
      now: () => now,
    });

    reader.acted([0, 1]);
    now = 2_100;
    const result = await reader.read();

    const sent = fake.calls.filter((c) => c.op === "readSlots");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.op === "readSlots" && sent[1]!.request.until).toEqual({
      previous: board([unreadable(7), tier(3)]).slots,
      watch: [0],
      timeoutMs: DROP_ANIMATION_MS - 100,
    });
    expect(result.board.positions[0]).toMatchObject({ sushi: 12 });
    expect(result.frame).toBeUndefined();
    expect(logs).toEqual([]);
    expect(reader.unreadableSlots()).toEqual([]);
  });

  test("a Slot next to one the Script just acted on is waited for too: the sushi drawn scaled up there covers its label (#244 live pass 2: a Cook at r2c10 hid r2c9)", async () => {
    let reads = 0;
    const fake = createFakeGame(undefined, () =>
      reads++ === 0
        ? board([unreadable(7), tier(3)])
        : board([tier(12), tier(3)])
    );
    const logs: string[] = [];
    let now = 2_000;
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir: "C:/runs/run-1",
      now: () => now,
    });

    reader.acted([1]);
    now = 2_100;
    const result = await reader.read();

    const sent = fake.calls.filter((c) => c.op === "readSlots");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.op === "readSlots" && sent[1]!.request.until).toEqual({
      previous: board([unreadable(7), tier(3)]).slots,
      watch: [0],
      timeoutMs: DROP_ANIMATION_MS - 100,
    });
    expect(result.board.positions[0]).toMatchObject({ sushi: 12 });
    expect(logs).toEqual([]);
    expect(reader.unreadableSlots()).toEqual([]);
  });

  test("a Slot acted on that stays Unreadable past the drop animation is logged and kept as before", async () => {
    const fake = createFakeGame(undefined, (request) => ({
      ...board([unreadable(7), tier(3)]),
      timedOut: request.until !== undefined,
    }));
    const logs: string[] = [];
    let now = 2_000;
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir: "C:/runs/run-1",
      now: () => now,
    });

    reader.acted([0]);
    const result = await reader.read();

    expect(fake.calls.filter((c) => c.op === "readSlots")).toHaveLength(3);
    expect(result.board.positions[0]).toMatchObject({ sushi: "unreadable" });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatch(/^warn: sushi board: Unreadable Slots r0c0/);

    // Long after the action: no wait at all.
    now = 2_000 + DROP_ANIMATION_MS;
    const later = fake.calls.length;
    await reader.read();
    expect(
      fake.calls.slice(later).filter((c) => c.op === "readSlots")
    ).toHaveLength(1);
  });

  test("a Save disagreement is logged once until it changes, and an action makes the Save stale there", async () => {
    let screen = board([tier(12), tier(6)]);
    const fake = createFakeGame(undefined, () => screen);
    const logs: string[] = [];
    let now = 500;
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 5], 1_000))),
      log: (_level, message) => logs.push(message),
      now: () => now,
    });

    await reader.read();
    await reader.read();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("r0c1 T6/T5");

    now = 2_000;
    reader.acted([1]);
    screen = board([tier(12), tier(7)]);
    await reader.read();
    expect(logs).toHaveLength(1);
  });

  test("while the Save trails, the Cooks shrinking the disagreement log nothing more; a new one logs once (#244)", async () => {
    // The Save shows three Tiers the screen has emptied (a Burst it trails).
    let screen = board([empty, empty, empty]);
    const fake = createFakeGame(undefined, () => screen);
    const logs: string[] = [];
    let now = 500;
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([5, 5, 5], 1_000))),
      log: (_level, message) => logs.push(message),
      now: () => now,
    });

    await reader.read();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("r0c0 empty/T5 r0c1 empty/T5 r0c2 empty/T5");

    // Each Cook makes the Save stale at its Slot: the line shrinks.
    now = 2_000;
    reader.acted([0]);
    screen = board([tier(3), empty, empty]);
    await reader.read();
    reader.acted([1]);
    screen = board([tier(3), tier(3), empty]);
    await reader.read();
    expect(logs).toHaveLength(1);

    // A disagreement not logged before is.
    screen = board([tier(3), tier(3), tier(9)]);
    await reader.read();
    expect(logs).toHaveLength(2);
    expect(logs[1]).toContain("r0c2 T9/T5");
  });

  test("a confirmed Slot move overrides the Save's Plates until a Save five minutes later still disagrees", async () => {
    // The Save: Hot Plates at r0c0 and r0c1. On screen r0c1's Slot moved to r0c2.
    const fake = createFakeGame(undefined, () =>
      board([empty, read({}), empty])
    );
    const logs: string[] = [];
    let latest = snapshot(save([null, null], 1_000));
    let now = 2_000;
    const reader = createBoardReader({
      game: fake.game,
      save: bindSave(
        { ...noSave, latest: () => latest },
        createCancellationToken()
      ),
      log: (_level, message) => logs.push(message),
      now: () => now,
    });

    reader.slotsMoved(
      new Map([
        [1, -1],
        [2, 1],
      ])
    );
    const moved = await reader.read();
    expect(moved.board.positions[2]).toMatchObject({ kind: "slot", plate: 1 });
    expect(logs).toEqual([]);

    now = 3_000;
    latest = snapshot(save([null, null], 2_000 + 5 * 60_000 + 1));
    const stale = await reader.read();
    expect(stale.board.positions[2]).toMatchObject({ kind: "slot", plate: 0 });
    expect(logs[0]).toBe(
      "sushi board: the Save wins at r0c1 - received over 5 min after a Slot move there and still without it"
    );
  });

  test("Tier Vision off is reported, not treated as Unreadable Slots", async () => {
    const fake = createFakeGame(undefined, () =>
      board([unreadable(1), unreadable(2)])
    );
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(null),
      log: (_level, message) => logs.push(message),
      frameDir: "C:/runs/run-1",
    });

    const result = await reader.read();

    expect(result.tierVisionOff).toBe(true);
    expect(fake.calls.filter((c) => c.op === "readSlots")).toHaveLength(1);
    expect(logs).toEqual([]);
    expect(reader.unreadableSlots()).toEqual([]);
  });

  test("until watches positions against the previous reading", async () => {
    const fake = createFakeGame(undefined, () => board([tier(3)]));
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(null),
      log: () => {},
    });
    const first = await reader.read();
    await reader.read({
      until: { previous: first.read, watch: [0, 1], timeoutMs: 2_000 },
    });
    const sent = fake.calls.filter((c) => c.op === "readSlots")[1]!;
    expect(sent.op === "readSlots" && sent.request.until).toEqual({
      previous: first.read.slots,
      watch: [0, 1],
      timeoutMs: 2_000,
    });
  });
});

// #314 live: the UPGRADE tab opened late and was read as the Board: 120
// owned Slots against 100 by the upgrades, every one `?`.
describe("a read that may not be of the Board (#314)", () => {
  const readerOn = (screen: SlotsRead, frameDir?: string) => {
    const fake = createFakeGame(undefined, () => screen);
    const checked: string[] = [];
    const boards: unknown[] = [];
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (_level, message) => logs.push(message),
      ...(frameDir === undefined ? {} : { frameDir }),
      onBoard: (b) => boards.push(b),
      checkScreen: async (reading) => {
        checked.push(reading.tierVisionOff ? "labels" : "owned");
        throw new Error("not the Board");
      },
    });
    return { fake, reader, checked, boards, logs };
  };

  test("more owned Slots on screen than the Save gives: the screen check is asked, and its error ends the read before the Board is heard", async () => {
    const { reader, checked, boards } = readerOn(
      board([tier(12), tier(3), empty])
    );
    await expect(reader.read()).rejects.toThrow("not the Board");
    expect(checked).toEqual(["owned"]);
    expect(boards).toEqual([]);
  });

  test("most sushi unlabelled: the screen check is asked", async () => {
    const { reader, checked } = readerOn(board([unreadable(7), unreadable(3)]));
    await expect(reader.read()).rejects.toThrow("not the Board");
    expect(checked).toEqual(["labels"]);
  });

  test("a read that agrees with the Save, or owns fewer Slots than it, never asks", async () => {
    for (const screen of [board([tier(12), tier(3)]), board([tier(12)])]) {
      const { reader, checked } = readerOn(screen);
      await reader.read();
      expect(checked).toEqual([]);
    }
  });

  test("an owned-count disagreement keeps its Frame once, named in the line", async () => {
    const fake = createFakeGame(undefined, () =>
      board([tier(12), tier(3), empty])
    );
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (_level, message) => logs.push(message),
      frameDir: "C:/runs/run-1",
    });

    await reader.read();
    await reader.read();

    const frame = join("C:/runs/run-1", "owned-slots-000.png");
    expect(
      fake.calls.flatMap((c) => (c.op === "readSlots" ? [c.options] : []))
    ).toEqual([undefined, { saveFrameTo: frame }, undefined]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEndWith(`- frame ${frame}`);
  });
});

// #319: each Cycle is its own Run with its own reader, but every Cycle of a
// Queue item keeps its Frames in the one folder.
describe("Kept Frames across the Cycles of one Queue item (#319)", () => {
  const folders: string[] = [];
  afterAll(() => {
    for (const f of folders) {
      rmSync(f, { recursive: true, force: true });
    }
  });
  const folder = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "kept-frames-"));
    folders.push(dir);
    return dir;
  };

  /** A reader on a Game that writes each Frame it is asked to keep. */
  const cycleReader = (frameDir: string, screen: () => SlotsRead) => {
    const fake = createFakeGame(undefined, screen);
    const readSlots = fake.game.readSlots;
    fake.game.readSlots = async (request, options) => {
      if (options?.saveFrameTo !== undefined) {
        writeFileSync(options.saveFrameTo, "frame");
      }
      return readSlots(request, options);
    };
    const logs: string[] = [];
    const reader = createBoardReader({
      game: fake.game,
      save: runSave(snapshot(save([12, 3]))),
      log: (level, message) => logs.push(`${level}: ${message}`),
      frameDir,
    });
    return { reader, logs };
  };

  test("a later Cycle numbers its Frames after the earlier Cycle's, so none is written over or deleted", async () => {
    const dir = folder();
    const first = cycleReader(dir, () => board([unreadable(7), tier(3)]));
    const kept1 = await first.reader.read();
    const wind1 = await first.reader.keepFrame("wind-chain");

    let reads = 0;
    // The second Cycle's Unreadable Slot is gone on the read that keeps the
    // Frame: only its own file is deleted.
    const second = cycleReader(dir, () =>
      reads++ % 2 === 0
        ? board([unreadable(7), tier(3)])
        : board([tier(12), tier(3)])
    );
    await second.reader.read();
    const third = cycleReader(dir, () => board([unreadable(7), tier(3)]));
    const kept3 = await third.reader.read();
    const wind3 = await third.reader.keepFrame("wind-chain");

    expect(kept1.frame).toBe(join(dir, "unreadable-000.png"));
    expect(kept3.frame).toBe(join(dir, "unreadable-001.png"));
    expect(wind1?.frame).toBe(join(dir, "wind-chain-000.png"));
    expect(wind3?.frame).toBe(join(dir, "wind-chain-001.png"));
    expect(readdirSync(dir).sort()).toEqual([
      "unreadable-000.png",
      "unreadable-001.png",
      "wind-chain-000.png",
      "wind-chain-001.png",
    ]);
    expect(third.logs[0]).toContain("unreadable-001.png");
  });

  test("once the folder holds the cap of one kind, no more of it is kept: the warn still goes out, and the cap is logged once", async () => {
    const dir = folder();
    const last = String(KEPT_FRAMES_MAX - 1).padStart(3, "0");
    writeFileSync(join(dir, `unreadable-${last}.png`), "frame");
    let reads = 0;
    const cycle = cycleReader(dir, () =>
      reads++ < 1
        ? board([unreadable(7), tier(3)])
        : board([tier(12), unreadable(4)])
    );

    const result = await cycle.reader.read();
    await cycle.reader.read();

    expect(result.frame).toBeUndefined();
    expect(
      existsSync(
        join(dir, `unreadable-${String(KEPT_FRAMES_MAX).padStart(3, "0")}.png`)
      )
    ).toBe(false);
    expect(
      cycle.logs.filter((l) => l.includes("Unreadable Slots"))
    ).toHaveLength(2);
    expect(cycle.logs.filter((l) => l.includes("Kept Frames"))).toEqual([
      `info: sushi board: ${KEPT_FRAMES_MAX} Kept Frames of unreadable in this folder already; no more are kept`,
    ]);
  });
});
