// An Arrangement's Swaps carried out on a Recording (#279, ADR 0021): sent
// back to back with one read at the end, the Merge guard's read before a
// Swap a dropped one could turn into a Merge, and the settle reads of the
// end read. A clock moves with the drags and reads.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, parseBoard } from "@/shared/sushi/board";
import { drag } from "@/shared/sushi/rules";
import type { Game } from "../../../game/game";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import {
  type CarriedStep,
  carrySwaps,
  settleTimeoutOf,
  verifyTimeoutOf,
} from "./sushi-modes";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";
import {
  boardLook,
  recording,
  saveRead,
  slotPoint,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-carry-swaps-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const context = defaultContext(20);
const DRAG_MS = 100;
const READ_MS = 50;

/** The Swaps `pairs` make one after another from `rows`. */
const swapsOf = (
  rows: readonly string[],
  pairs: readonly (readonly [number, number])[]
): CarriedStep[] => {
  let board = parseBoard(rows);
  return pairs.map(([from, to]) => {
    const outcome = drag(board, context, from, to);
    if (outcome.kind !== "swap") {
      throw new Error(`${from} -> ${to} must be a Swap`);
    }
    board = outcome.board;
    return { kind: "swap", from, to, prediction: outcome.board };
  });
};

const dragOf = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
  options: SUSHI_DRAG_OPTIONS,
});

/** Every Swap's verify timeout is the same: no lift. */
const VERIFY = verifyTimeoutOf({
  kind: "swap",
  from: 0,
  to: 1,
  prediction: parseBoard(["1"]),
});
const SETTLE = settleTimeoutOf({});

const clocked = (game: Game, clock: { t: number }): Game => ({
  ...game,
  readSlots: async (request, options) => {
    clock.t += READ_MS;
    return game.readSlots(request, options);
  },
  drag: async (start, end, options) => {
    clock.t += DRAG_MS;
    await game.drag(start, end, options);
  },
});

const carry = async (
  rows: readonly string[],
  rec: Recording,
  steps: readonly CarriedStep[]
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(
    { ...rec, saves: [saveRead(dir, { rows, highestTierEver: 20 })] },
    { token }
  );
  const clock = { t: 0 };
  const game = clocked(replay.game, clock);
  const reader = createBoardReader({
    game,
    save: bindSave(replay.save, token),
    log: () => {},
    now: () => 0,
  });
  const start = await reader.read();
  const result = await carrySwaps(steps, start, game, reader, {
    now: () => clock.t,
  });
  return { result, replay };
};

describe("carrySwaps (ADR 0021)", () => {
  const b0 = ["1 2 3 4 5 6"];
  const arranged = ["6 5 4 3 2 1"];
  const steps = swapsOf(b0, [
    [0, 5],
    [1, 4],
    [2, 3],
  ]);

  test("sends every Swap with no read between them and reads the Board once at the end", async () => {
    const { result, replay } = await carry(
      b0,
      recording([
        { looks: [boardLook(b0)], input: dragOf(0, 5) },
        { looks: [], input: dragOf(1, 4) },
        { looks: [], input: dragOf(2, 3) },
        { looks: [verifyLook(b0, [0, 5, 1, 4, 2, 3], VERIFY, arranged)] },
      ]),
      steps
    );

    expect(replay.input).toEqual([dragOf(0, 5), dragOf(1, 4), dragOf(2, 3)]);
    expect(result.kind).toBe("done");
    // Three drags, then the end read.
    expect(result.swaps).toEqual({
      sent: 3,
      guardReads: 0,
      ms: 3 * DRAG_MS + READ_MS,
    });
  });

  test("an end read still landing is read again until it shows the Prediction", async () => {
    const partway = ["6 2 4 3 5 1"];
    const { result } = await carry(
      b0,
      recording([
        { looks: [boardLook(b0)], input: dragOf(0, 5) },
        { looks: [], input: dragOf(1, 4) },
        { looks: [], input: dragOf(2, 3) },
        {
          looks: [
            verifyLook(b0, [0, 5, 1, 4, 2, 3], VERIFY, partway),
            verifyLook(partway, [1, 4], SETTLE, arranged),
          ],
        },
      ]),
      steps
    );

    expect(result.kind).toBe("done");
  });

  test("a dropped Swap the end read shows: a mismatch to redo from, not a dropped drag", async () => {
    const missing = ["6 2 4 3 5 1"];
    const { result } = await carry(
      b0,
      recording([
        { looks: [boardLook(b0)], input: dragOf(0, 5) },
        { looks: [], input: dragOf(1, 4) },
        { looks: [], input: dragOf(2, 3) },
        {
          looks: [
            verifyLook(b0, [0, 5, 1, 4, 2, 3], VERIFY, missing),
            verifyLook(missing, [1, 4], SETTLE, missing, true),
          ],
        },
      ]),
      steps
    );

    expect(result.kind).toBe("mismatch");
    if (result.kind !== "mismatch") {
      return;
    }
    expect(result.dropped).toBe(false);
    expect(result.read.board.positions).toEqual(parseBoard(missing).positions);
    expect(result.line).toBe(
      "re-plan — 3 Swaps of 3 sent with no read between them: the read differs from the Prediction at r0c1 T2/T5 r0c4 T5/T2 (read/predicted)"
    );
  });

  describe("the Merge guard", () => {
    // 1 2 1 3: Swap r0c0 and r0c1, then r0c0 and r0c2. Had the first been
    // dropped, the second would put a T1 onto a T1: a Merge.
    const g0 = ["1 2 1 3"];
    const g1 = ["2 1 1 3"];
    const g2 = ["1 1 2 3"];
    const guarded = swapsOf(g0, [
      [0, 1],
      [0, 2],
    ]);

    test("reads before a Swap a dropped one could make a Merge, and goes on when the read is the Prediction", async () => {
      const { result, replay } = await carry(
        g0,
        recording([
          { looks: [boardLook(g0)], input: dragOf(0, 1) },
          {
            looks: [verifyLook(g0, [0, 1], VERIFY, g1)],
            input: dragOf(0, 2),
          },
          { looks: [verifyLook(g1, [0, 2], VERIFY, g2)] },
        ]),
        guarded
      );

      expect(replay.input).toEqual([dragOf(0, 1), dragOf(0, 2)]);
      expect(result.kind).toBe("done");
      expect(result.swaps.guardReads).toBe(1);
      expect(result.swaps.sent).toBe(2);
    });

    test("a dropped Swap ends the batch at the guard read: the Merge drag is never sent", async () => {
      const { result, replay } = await carry(
        g0,
        recording([
          { looks: [boardLook(g0)], input: dragOf(0, 1) },
          { looks: [verifyLook(g0, [0, 1], VERIFY, g0, true)] },
        ]),
        guarded
      );

      expect(replay.input).toEqual([dragOf(0, 1)]);
      expect(result.kind).toBe("mismatch");
      if (result.kind !== "mismatch") {
        return;
      }
      expect(result.dropped).toBe(true);
      expect(result.swaps).toMatchObject({ sent: 1, guardReads: 1 });
      expect(result.line).toBe(
        "re-plan — 1 Swap of 2 sent with no read between them: nothing on the Board changed, the drags were not taken"
      );
    });
  });

  test("refuses a Merge, a Move and a step with lifts", async () => {
    const merge = drag(parseBoard(["1 1"]), context, 0, 1);
    if (merge.kind !== "merge") {
      throw new Error("must Merge");
    }
    const move = drag(parseBoard(["1 ."]), context, 0, 1);
    if (move.kind !== "move") {
      throw new Error("must Move");
    }
    const cases: CarriedStep[] = [
      { kind: "merge", from: 0, to: 1, prediction: merge.board },
      { kind: "move", from: 0, to: 1, prediction: move.board },
      {
        kind: "swap",
        from: 0,
        to: 1,
        prediction: merge.board,
        lifts: [{ position: 2, from: 1, to: 2 }],
      },
    ];
    for (const bad of cases) {
      const replay = createReplayGame(recording([{ looks: [] }]), {
        token: createCancellationToken(),
      });
      await expect(
        carrySwaps(
          [bad],
          { board: parseBoard(["1 1"]) } as never,
          replay.game,
          {} as never
        )
      ).rejects.toThrow("carrySwaps takes only Swaps");
      expect(replay.input).toEqual([]);
    }
  });
});
