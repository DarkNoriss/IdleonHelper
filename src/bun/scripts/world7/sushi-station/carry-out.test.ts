// A Merge's Wind chain carried out on a Recording (#265, #205): the chain
// wait before the next drag, the reads a long chain takes, and the chain
// check the Cook Script logs for each Merge. A clock moves with the reads: a read that
// times out takes its whole timeout, any other read `READ_MS`.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { CHAIN_BASE_MS, LIFT_MS } from "@/shared/sushi/planner";
import { drag } from "@/shared/sushi/rules";
import type { Game } from "../../../game/game";
import type {
  RecordedInput,
  RecordedLook,
  Recording,
} from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import {
  type CarriedStep,
  type ChainCheck,
  carryOut,
  chainLine,
  chainWaitOf,
  SETTLE_READS,
  settleReadsOf,
  settleTimeoutOf,
  SORT_SENDS_LIMIT,
  SWAP_BACK_MS,
  VERIFY_TIMEOUT_MS,
  watchOf,
} from "./carry-out";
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

/** What a read that does not time out takes on the test clock. */
const READ_MS = 50;
/** When the first drag is sent on the test clock. */
const T0 = 1_000;

// 8 onto 8 at r0c1: the target goes to 9 and the Wind lifts the six sushi
// right of it, each lower than its left neighbour, up to the empty r0c8.
const b0 = ["8 8 7 6 5 4 3 2 ."];
const done = [". 9 8 7 6 5 4 3 ."];
// Then T3 at r0c7 moves onto the empty r0c8.
const moved = [". 9 8 7 6 5 4 . 3"];

/** The Board after the Merge with only the first `lifts` Wind lifts shown. */
const partway = (lifts: number): string[] => {
  const from = b0[0]!.split(" ");
  const to = done[0]!.split(" ");
  return [from.map((t, at) => (at <= 1 + lifts ? to[at] : t)).join(" ")];
};

const context = defaultContext(20);
const outcome = drag(parseBoard(b0), context, 0, 1);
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
const moveOutcome = drag(outcome.board, outcome.context, 7, 8);
if (moveOutcome.kind !== "move") {
  throw new Error("the test Board must Move");
}
const move: CarriedStep = {
  kind: "move",
  from: 7,
  to: 8,
  prediction: moveOutcome.board,
};

const dragOf = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
  options: SUSHI_DRAG_OPTIONS,
});

/** Positions where the rows differ from `of`'s Prediction: a settle read's watch. */
const differing = (
  rows: readonly string[],
  of: CarriedStep = step
): number[] => {
  const read = parseBoard(rows).positions;
  return of.prediction.positions.flatMap((p, at) =>
    JSON.stringify(p) === JSON.stringify(read[at]) ? [] : [at]
  );
};

/** The verify read after the Merge's drag. */
const verify = (rows: readonly string[]): RecordedLook =>
  verifyLook(b0, watchOf(step), VERIFY_TIMEOUT_MS, rows);

/** The verify read after a drag the game took no notice of: it times out on the Board as it was. */
const notTaken: RecordedLook = verifyLook(
  b0,
  watchOf(step),
  VERIFY_TIMEOUT_MS,
  b0,
  true
);

/** A chain wait's read: the furthest Slot still to change, until the wait is out. */
const waitRead = (
  previous: readonly string[],
  timeoutMs: number,
  rows: readonly string[],
  timedOut = false
): RecordedLook =>
  verifyLook(
    previous,
    [differing(previous).at(-1)!],
    timeoutMs,
    rows,
    timedOut
  );

/** A settle read from `previous`. */
const settleRead = (
  previous: readonly string[],
  rows: readonly string[],
  timedOut = false
): RecordedLook =>
  verifyLook(
    previous,
    differing(previous),
    settleTimeoutOf(step),
    rows,
    timedOut
  );

/** The Move's verify read, from the finished chain. */
const moveVerify = verifyLook(done, watchOf(move), VERIFY_TIMEOUT_MS, moved);

/** A Game whose reads and drags move the test clock; it notes when each drag is sent. */
const clocked = (game: Game, clock: { t: number }, sent: number[]): Game => ({
  ...game,
  readSlots: async (request, options) => {
    const result = await game.readSlots(request, options);
    clock.t +=
      result.timedOut && request.until !== undefined
        ? request.until.timeoutMs
        : READ_MS;
    return result;
  },
  drag: async (start, end, options) => {
    sent.push(clock.t);
    await game.drag(start, end, options);
  },
});

const carry = async (
  rec: Recording,
  steps: readonly CarriedStep[] = [step],
  frameDir?: string,
  sends?: number
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const clock = { t: 0 };
  const sent: number[] = [];
  const game = clocked(replay.game, clock, sent);
  const lines: string[] = [];
  /** The waits judged for Frozen Frames. */
  let judged = 0;
  const reader = createBoardReader({
    game,
    save: bindSave(replay.save, token),
    log: (_, msg) => lines.push(msg),
    now: () => 0,
    onTimedOut: async (wait) => {
      judged++;
      return wait.result;
    },
    ...(frameDir === undefined ? {} : { frameDir }),
  });
  const start = await reader.read();
  clock.t = T0;
  const checks: ChainCheck[] = [];
  const refills: number[] = [];
  const result = await carryOut(
    steps,
    start,
    game,
    reader,
    (at) => refills.push(at),
    {
      now: () => clock.t,
      drags: { lastAt: T0 - 700 },
      onChain: (c) => checks.push(c),
      ...(sends === undefined ? {} : { sends }),
    }
  );
  return { result, checks, replay, sent, refills, judged };
};

const save = () => [saveRead(dir, { rows: b0, highestTierEver: 20 })];

/** The chain wait of the test Merge: 6 predicted lifts. */
const WAIT = CHAIN_BASE_MS + 6 * LIFT_MS;

describe("the chain wait (#205)", () => {
  test("is the base and the per-lift time for each predicted lift, none without a lift", () => {
    expect(formatBoard(step.prediction)[0]!.startsWith(done[0]!)).toBe(true);
    expect(step.lifts).toHaveLength(6);
    expect(chainWaitOf(step)).toBe(WAIT);
    expect(chainWaitOf(move)).toBe(0);
    expect(chainWaitOf({ lifts: [] })).toBe(0);
    expect(settleReadsOf(step)).toBe(SETTLE_READS + 6);
  });

  test("a long chain: the next drag is not sent before the chain wait is out", async () => {
    // The verify read answers on the Merge itself, one lift shown; the wait
    // read on the chain's tail runs to the end of the wait with five shown,
    // and a settle read sees the sixth land.
    const { result, checks, replay, sent } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          {
            looks: [
              verify(partway(1)),
              waitRead(partway(1), WAIT - READ_MS, partway(5), true),
              settleRead(partway(5), done),
            ],
            input: dragOf(7, 8),
          },
          { looks: [moveVerify] },
        ],
        save()
      ),
      [step, move]
    );

    expect(replay.input).toEqual([dragOf(0, 1), dragOf(7, 8)]);
    expect(result.kind).toBe("done");
    expect(sent).toHaveLength(2);
    expect(sent[1]! - sent[0]!).toBeGreaterThanOrEqual(WAIT);
    const c = checks[0]!;
    expect(c.wait).toEqual({ ms: WAIT, endedMs: WAIT, seen: 5, early: false });
    expect(c.reads).toBe(3);
    expect(chainLine(c)).toEndWith(
      `in 3 reads; chain wait ${WAIT} ms for 6 lifts, ended after ${WAIT} ms with 5 lifts seen`
    );
  });

  test("ends early only when a read shows the whole Prediction", async () => {
    // The wait read on the tail answers when r0c7 lands: the whole chain
    // shows, so the Move goes before the wait is out.
    const { result, checks, sent, refills } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          {
            looks: [
              verify(partway(1)),
              waitRead(partway(1), WAIT - READ_MS, done),
            ],
            input: dragOf(7, 8),
          },
          { looks: [moveVerify] },
        ],
        save()
      ),
      [step, move]
    );

    expect(result.kind).toBe("done");
    expect(sent[1]! - sent[0]!).toBe(2 * READ_MS);
    // Each lift refills the Combo window (game code): the Merge at its
    // drag, then its sixth lift no earlier than 5 lift times after it.
    expect(refills).toEqual([T0, T0 + 5 * LIFT_MS]);
    const c = checks[0]!;
    expect(c.wait).toEqual({
      ms: WAIT,
      endedMs: 2 * READ_MS,
      seen: 6,
      early: true,
    });
    expect(chainLine(c)).toBe(
      `Wind chain — step 1 of 2 (merge r0c0 onto r0c1): predicted 6 lifts r0c2 T8 r0c3 T7 r0c4 T6 r0c5 T5 r0c6 T4 r0c7 T3; read 6 lifts r0c2 T8 r0c3 T7 r0c4 T6 r0c5 T5 r0c6 T4 r0c7 T3; as predicted; 0.70 s after the previous drag, read 0.10 s after this one in 2 reads; chain wait ${WAIT} ms for 6 lifts, ended after 100 ms with 6 lifts seen (the whole Prediction, early)`
    );
  });

  test("a chain of 0 lifts adds no wait: a differing read goes straight to its settle reads", async () => {
    // 8 onto 8 with a 9 right of the target: no Wind lift.
    const flat = ["8 8 9 ."];
    const merged = [". 9 9 ."];
    const plain = drag(parseBoard(flat), context, 0, 1);
    if (plain.kind !== "merge" || plain.lifts.length !== 0) {
      throw new Error("the Board must Merge with no lift");
    }
    const noLift: CarriedStep = {
      kind: "merge",
      from: 0,
      to: 1,
      lifts: plain.lifts,
      prediction: plain.board,
    };
    const after = drag(plain.board, plain.context, 2, 3);
    if (after.kind !== "move") {
      throw new Error("the Board must Move");
    }
    const next: CarriedStep = {
      kind: "move",
      from: 2,
      to: 3,
      prediction: after.board,
    };
    // The verify read shows the source gone, the target not yet lifted.
    const halfway = [". 8 9 ."];
    const { result, checks, sent } = await carry(
      recording(
        [
          { looks: [boardLook(flat)], input: dragOf(0, 1) },
          {
            looks: [
              verifyLook(flat, watchOf(noLift), VERIFY_TIMEOUT_MS, halfway),
              verifyLook(
                halfway,
                differing(halfway, noLift),
                settleTimeoutOf(noLift),
                merged
              ),
            ],
            input: dragOf(2, 3),
          },
          {
            looks: [
              verifyLook(merged, watchOf(next), VERIFY_TIMEOUT_MS, [". 9 . 9"]),
            ],
          },
        ],
        [saveRead(dir, { rows: flat, highestTierEver: 20 })]
      ),
      [noLift, next]
    );

    expect(result.kind).toBe("done");
    expect(chainWaitOf(noLift)).toBe(0);
    expect(sent[1]! - sent[0]!).toBe(2 * READ_MS);
    expect(checks).toEqual([]);
  });

  test("a chain slower than its wait: settle reads after the wait see one lift each, and nothing is planned again", async () => {
    // #244 pass 2: a read answers on the first watched Slot that changes,
    // and a chain changes one Slot per lift. Past its wait the tail of a
    // long chain is still read to its end.
    const { result, checks } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          {
            looks: [
              verify(partway(1)),
              waitRead(partway(1), WAIT - READ_MS, partway(3), true),
              settleRead(partway(3), partway(4)),
              settleRead(partway(4), partway(5)),
              settleRead(partway(5), done),
            ],
          },
        ],
        save()
      )
    );

    expect(result.kind).toBe("done");
    const c = checks[0]!;
    expect(c.read).toEqual(c.predicted);
    expect(c.firstDiff).toBeNull();
    expect(c.reads).toBe(5);
    expect(c.sinceLastDragMs).toBe(700);
    expect(c.wait).toEqual({ ms: WAIT, endedMs: WAIT, seen: 3, early: false });
  });

  test("a drag the game took no notice of is sent once more at once, and only the taken one refills the Combo window", async () => {
    // #244 soak 5: a dropped drag, a re-plan of the same plan and its drag
    // left 7 s with no Tier-up, and the game's Combo meter broke.
    const { result, checks, replay, sent, refills } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          { looks: [notTaken], input: dragOf(0, 1) },
          { looks: [verify(done)] },
        ],
        save()
      )
    );

    expect(replay.input).toEqual([dragOf(0, 1), dragOf(0, 1)]);
    expect(result.kind).toBe("done");
    expect(result.merges).toBe(1);
    // Noticed in a fixed time, not one that grows with the 6 lifts (ADR 0037).
    const resentAt = T0 + 1500;
    expect(sent).toEqual([T0, resentAt]);
    expect(refills).toEqual([resentAt, resentAt + 5 * LIFT_MS]);
    const c = checks[0]!;
    expect(c.resent).toBe(true);
    expect(c.sinceLastDragMs).toBe(700);
    expect(chainLine(c)).toContain(
      "; as predicted; 0.70 s after the previous drag, sent again: the game took no notice of the first drag, read "
    );
  });

  test("a drag the game took no notice of twice: no Merge, no Combo refill, and the plan is dropped", async () => {
    const { result, replay, refills } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          { looks: [notTaken], input: dragOf(0, 1) },
          { looks: [notTaken] },
        ],
        save()
      )
    );

    expect(replay.input).toEqual([dragOf(0, 1), dragOf(0, 1)]);
    expect(result.kind).toBe("mismatch");
    if (result.kind !== "mismatch") {
      return;
    }
    expect(result.dropped).toBe(true);
    expect(result.merges).toBe(0);
    expect(result.done).toEqual([]);
    expect(refills).toEqual([]);
    expect(result.line).toEndWith(
      "nothing on the Board changed, the drag was not taken, sent twice"
    );
  });

  test("a chain that stops short: the check names where it first differs, and a Frame read right after is kept", async () => {
    // Three lifts land in the wait, then nothing changes until the settle
    // read times out.
    const frames = mkdtempSync(join(dir, "frames-"));
    const { result, checks } = await carry(
      recording(
        [
          { looks: [boardLook(b0)], input: dragOf(0, 1) },
          {
            looks: [
              verify(partway(1)),
              waitRead(partway(1), WAIT - READ_MS, partway(3), true),
              settleRead(partway(3), partway(3), true),
              boardLook(partway(4)),
            ],
          },
        ],
        save()
      ),
      [step],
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

describe("a Swap sent again (ADR 0123)", () => {
  const before = ["1 2 ."];
  const after = ["2 1 ."];
  const swapOutcome = drag(parseBoard(before), context, 0, 1);
  if (swapOutcome.kind !== "swap") {
    throw new Error("the test Board must Swap");
  }
  const swap: CarriedStep = {
    kind: "swap",
    from: 0,
    to: 1,
    prediction: swapOutcome.board,
  };
  const verifySwap = (rows: readonly string[], timedOut = false) =>
    verifyLook(before, watchOf(swap), VERIFY_TIMEOUT_MS, rows, timedOut);
  const missed = verifySwap(before, true);
  /** A look whether it is swapped back. */
  const look = (
    previous: readonly string[],
    rows: readonly string[],
    timedOut = false
  ) => verifyLook(previous, watchOf(swap), SWAP_BACK_MS, rows, timedOut);
  const swappedBack = [verifySwap(after), look(after, before)];
  const stays = [verifySwap(after), look(after, after, true)];

  /** Carries the Swap out; `sends` has the looks after each of its sends. */
  const carrySwap = (...sends: RecordedLook[][]) =>
    carry(
      recording(
        [[boardLook(before)], ...sends].map((looks, i) =>
          i < sends.length ? { looks, input: dragOf(0, 1) } : { looks }
        ),
        [saveRead(dir, { rows: before, highestTierEver: 20 })]
      ),
      [swap],
      undefined,
      SORT_SENDS_LIMIT
    );

  test("the look that runs out is not judged for Frozen Frames, the lost send's wait is", async () => {
    const { result, judged } = await carrySwap([missed], stays);
    expect(result.kind).toBe("done");
    expect(judged).toBe(1);
  });

  test("a Board that changes in steps is looked at until it is swapped back", async () => {
    const half = ["2 2 ."];
    const { result, sent } = await carrySwap(
      [missed],
      [verifySwap(half), look(half, after), look(after, before)],
      stays
    );
    expect(result.kind).toBe("done");
    expect(sent).toHaveLength(3);
  });

  test("a send that swapped back was taken: only the lost ones after it count", async () => {
    const { result } = await carrySwap(
      [missed],
      swappedBack,
      [missed],
      [missed]
    );
    expect(result).toMatchObject({ dropped: true, droppedDrags: 2 });
  });

  test("a last send that swapped back leaves no lost drag to count", async () => {
    const { result } = await carrySwap(
      [missed],
      swappedBack,
      [missed],
      [
        ...swappedBack,
        verifyLook(
          before,
          differing(before, swap),
          settleTimeoutOf(swap),
          before,
          true
        ),
      ]
    );
    expect(result).toMatchObject({ dropped: true, droppedDrags: 0 });
    expect(result.kind === "mismatch" && result.line).toEndWith(
      "it showed late and was swapped back, sent 4 times"
    );
  });
});
