// A Merge's Wind chain carried out on a Recording (#265): the reads a long
// chain takes, and the chain check Auto logs for each Merge.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { drag } from "@/shared/sushi/rules";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import {
  type CarriedStep,
  type ChainCheck,
  carryOut,
  chainLine,
  SETTLE_READS,
  settleReadsOf,
  settleTimeoutOf,
  verifyTimeoutOf,
  watchOf,
} from "./sushi-modes";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";
import {
  boardLook,
  recording,
  saveRead,
  slotPoint,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-carry-out-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// 8 onto 8 at r0c1: the target goes to 9 and the Wind lifts the six sushi
// right of it, each lower than its left neighbour, up to the empty r0c8.
const b0 = ["8 8 7 6 5 4 3 2 ."];
const done = [". 9 8 7 6 5 4 3 ."];

/** The Board after the Merge with only the first `lifts` Wind lifts shown. */
const partway = (lifts: number): string[] => {
  const from = b0[0]!.split(" ");
  const to = done[0]!.split(" ");
  return [from.map((t, at) => (at <= 1 + lifts ? to[at] : t)).join(" ")];
};

const context = defaultContext(20);
const board = parseBoard(b0);
const outcome = drag(board, context, 0, 1);
if (outcome.kind !== "merge") {
  throw new Error("the test Board must Merge");
}
const step: CarriedStep = {
  kind: "merge",
  from: 0,
  to: 1,
  lifts: outcome.lifts,
  prediction: outcome.board,
  creations: outcome.creations,
};

const dragInput: RecordedInput = {
  op: "drag",
  start: slotPoint(0),
  end: slotPoint(1),
  options: SUSHI_DRAG_OPTIONS,
};

/** Positions where the rows differ from the Prediction: a settle read's watch. */
const differing = (rows: readonly string[]): number[] => {
  const read = parseBoard(rows).positions;
  return step.prediction.positions.flatMap((p, at) =>
    JSON.stringify(p) === JSON.stringify(read[at]) ? [] : [at]
  );
};

/** The verify read, then one settle read per further Board until the last. */
const reads = (boards: readonly (readonly string[])[], timedOut = false) =>
  boards.map((rows, i) =>
    i === 0
      ? verifyLook(b0, watchOf(step), verifyTimeoutOf(step), rows)
      : verifyLook(
          boards[i - 1]!,
          differing(boards[i - 1]!),
          settleTimeoutOf(step),
          rows,
          timedOut && i === boards.length - 1
        )
  );

const carry = async (rec: Recording, frameDir?: string) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: string[] = [];
  const reader = createBoardReader({
    game: replay.game,
    save: bindSave(replay.save, token),
    log: (_, msg) => lines.push(msg),
    now: () => 0,
    ...(frameDir === undefined ? {} : { frameDir }),
  });
  const start = await reader.read();
  const checks: ChainCheck[] = [];
  let t = 1_000;
  const result = await carryOut([step], start, replay.game, reader, () => {}, {
    now: () => (t += 100),
    drags: { lastAt: 400 },
    onChain: (c) => checks.push(c),
  });
  return { result, checks, replay };
};

describe("a long Wind chain carried out (#265)", () => {
  test("the rules predict 6 lifts for the test Board", () => {
    expect(formatBoard(step.prediction)[0]!.startsWith(done[0]!)).toBe(true);
    expect(step.lifts).toHaveLength(6);
    expect(settleReadsOf(step)).toBe(SETTLE_READS + 6);
  });

  test("lifts that show one per read are waited out: the chain matches its Prediction and nothing is planned again", async () => {
    // #244 pass 2: a read answers on the first watched Slot that changes,
    // and a chain changes one Slot per lift. With 3 settle reads the tail
    // of a long chain was read one Tier short, and later reads showed the
    // lifts had landed after all.
    const boards = [1, 2, 3, 4, 5, 6].map(partway);
    expect(boards.length - 1).toBeGreaterThan(SETTLE_READS);
    const { result, checks, replay } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragInput },
          { looks: reads(boards) },
        ],
        [saveRead(dir, { rows: b0, highestTierEver: 20 })]
      )
    );

    expect(replay.input).toEqual([dragInput]);
    expect(result.kind).toBe("done");
    expect(checks).toHaveLength(1);
    const c = checks[0]!;
    expect(c.predicted.map((s) => s.tier)).toEqual([8, 7, 6, 5, 4, 3]);
    expect(c.read).toEqual(c.predicted);
    expect(c.firstDiff).toBeNull();
    expect(c.reads).toBe(6);
    expect(c.sinceLastDragMs).toBe(700);
    expect(chainLine(c)).toBe(
      "Wind chain — step 1 of 1 (merge r0c0 onto r0c1): predicted 6 lifts r0c2 T8 r0c3 T7 r0c4 T6 r0c5 T5 r0c6 T4 r0c7 T3; read 6 lifts r0c2 T8 r0c3 T7 r0c4 T6 r0c5 T5 r0c6 T4 r0c7 T3; as predicted; 0.70 s after the previous drag, read 0.10 s after this one in 6 reads"
    );
  });

  test("a chain that stops short: the check names where it first differs, and a Frame read right after is kept", async () => {
    // Three lifts land, then nothing changes until the settle read times out.
    const boards = [partway(1), partway(2), partway(3), partway(3)];
    const frames = mkdtempSync(join(dir, "frames-"));
    const { result, checks } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragInput },
          { looks: [...reads(boards, true), boardLook(partway(4))] },
        ],
        [saveRead(dir, { rows: b0, highestTierEver: 20 })]
      ),
      frames
    );

    expect(result.kind).toBe("mismatch");
    const c = checks[0]!;
    expect(c.read).toHaveLength(3);
    expect(c.firstDiff).toEqual({ position: 5, read: 4, predicted: 5 });
    expect(c.after?.frame).toBe(join(frames, "wind-chain-000.png"));
    // The read right after shows a fourth lift: the chain ran late.
    expect(c.after?.read).toHaveLength(4);
    expect(chainLine(c)).toContain(
      "; first differs at r0c5 (read T4, predicted T5); "
    );
    expect(chainLine(c)).toEndWith(
      `; a read right after shows 4 lifts r0c2 T8 r0c3 T7 r0c4 T6 r0c5 T5 (frame ${join(frames, "wind-chain-000.png")})`
    );
  });
});
