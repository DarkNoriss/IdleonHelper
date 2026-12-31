// A batch of Moves and Swaps on the stand-in station (#840, ADR 0124): the
// Merge guard, and that whichever drags are lost, no Merge is sent and the end
// Board is right. A clock moves with the drags and the reads.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Board,
  boardDiff,
  defaultContext,
  parseBoard,
  sushiAt,
} from "@/shared/sushi/board";
import { drag } from "@/shared/sushi/rules";
import { planPark } from "@/shared/sushi/sort";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { type BoardReaderOptions, createBoardReader } from "./board-reader";
import { carryBatch } from "./carry-batch";
import type { CarriedStep } from "./carry-out";
import { createSortCarrier } from "./carry-sort";
import { withLateDrags } from "./testing/late-drags";
import { type Random, randomOf } from "./testing/random";
import { stationSim } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-carry-batch-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const context = defaultContext(63, { wind: true });

/** The steps `pairs` make one after another; a pair that would Merge throws. */
const stepsOf = (
  start: Board,
  pairs: readonly (readonly [number, number])[]
): CarriedStep[] => {
  let board = start;
  return pairs.map(([from, to]) => {
    const outcome = drag(board, context, from, to);
    if (outcome.kind !== "swap" && outcome.kind !== "move") {
      throw new Error(`${from} onto ${to} must be a Move or a Swap`);
    }
    board = outcome.board;
    return { kind: outcome.kind, from, to, prediction: board };
  });
};

const setUp = (
  row: string,
  takesDrag: (n: number) => boolean,
  landsAfterMs: (n: number) => number = () => 0,
  onTimedOut?: BoardReaderOptions["onTimedOut"]
) => {
  const token = createCancellationToken();
  const save = saveRead(dir, { rows: [row], highestTierEver: 63 });
  const replay = createReplayGame(recording([], [save]), { token });
  const at = stationSim(replay.game, {
    board: parseBoard([row]),
    cookTier: 4,
    context,
    takesDrag,
  });
  const clock = { t: 5_000 };
  const { game } = withLateDrags(at.game, {
    clock,
    readMs: 50,
    dragMs: 100,
    landsAfterMs,
  });
  const now = () => clock.t;
  const reader = createBoardReader({
    game,
    save: bindSave(replay.save, token),
    log: () => {},
    now,
    ...(onTimedOut === undefined ? {} : { onTimedOut }),
  });
  return { game, reader, now, inputs: at.inputs, board: at.board };
};

const batch = async (
  row: string,
  pairs: readonly (readonly [number, number])[],
  takesDrag: (n: number) => boolean = () => true
) => {
  const at = setUp(row, takesDrag);
  const result = await carryBatch(
    stepsOf(parseBoard([row]), pairs),
    await at.reader.read(),
    at.game,
    at.reader,
    { now: at.now }
  );
  return { result, inputs: at.inputs };
};

describe("the read that ends a batch", () => {
  test("goes on until the last drag shows, and then waits for nothing more", async () => {
    // Both share r0c0, so the first Swap's change is what the read answers on.
    const at = setUp(
      "3 1 2",
      () => true,
      (n) => (n === 2 ? 500 : 0)
    );
    const start = await at.reader.read();
    const from = at.now();
    const result = await carryBatch(
      stepsOf(parseBoard(["3 1 2"]), [
        [0, 1],
        [0, 2],
      ]),
      start,
      at.game,
      at.reader,
      { now: at.now }
    );
    expect(result.kind).toBe("done");
    // Two drags, and the 500 ms the last one takes: not the quiet time of a
    // Board that differs.
    expect(at.now() - from).toBe(2 * 100 + 500);
  });

  test("is judged for Frozen Frames when nothing shows", async () => {
    const judged: number[][] = [];
    const at = setUp(
      "1 2 3 4",
      () => false,
      undefined,
      async (wait) => {
        judged.push([...wait.watch]);
        throw new FrozenFrames("the Frame stays as it was");
      }
    );
    await expect(
      carryBatch(
        stepsOf(parseBoard(["1 2 3 4"]), [
          [0, 1],
          [2, 3],
        ]),
        await at.reader.read(),
        at.game,
        at.reader,
        { now: at.now }
      )
    ).rejects.toThrow(FrozenFrames);
    expect(judged).toEqual([[2, 3]]);
  });
});

describe("the Merge guard", () => {
  // Had the first Swap been lost, the second would put a T1 onto a T1.
  const risky = [
    [0, 1],
    [0, 2],
  ] as const;

  test("a read before a drag a lost Swap would make a Merge, and on when all landed", async () => {
    const { result, inputs } = await batch("1 2 1 3", risky);
    expect(result.kind).toBe("done");
    expect(result.batch).toEqual({
      sent: 2,
      guardReads: 1,
      mayStillLand: false,
    });
    expect(inputs).toEqual(["swap 0>1", "swap 0>2"]);
  });

  test("the Swap was lost: the drag that would Merge is not sent", async () => {
    const { result, inputs } = await batch("1 2 1 3", risky, () => false);
    expect(inputs).toEqual(["lost 0>1"]);
    expect(result).toMatchObject({
      kind: "mismatch",
      dropped: true,
      droppedDrags: 1,
      batch: { sent: 1, guardReads: 1, mayStillLand: true },
    });
  });

  test("a loss two drags back is guarded too", async () => {
    const { inputs } = await batch(
      "1 2 3 1 4",
      [
        [0, 1],
        [0, 2],
        [0, 3],
      ],
      () => false
    );
    expect(inputs).toEqual(["lost 0>1", "lost 0>2"]);
  });

  test("a Slot that is empty when a Move was lost is not dragged from blind", async () => {
    const { result } = await batch("1 . 2", [
      [0, 1],
      [1, 2],
    ]);
    expect(result.batch.guardReads).toBe(1);
  });

  test("a plan that ends as it began: its first drag is seen before the second goes", async () => {
    const pairs = [
      [0, 1],
      [1, 0],
    ] as const;
    // Neither has shown at the first read, so the Board is as the plan ends.
    const at = setUp(
      "1 2",
      () => true,
      () => 700
    );
    const result = await carryBatch(
      stepsOf(parseBoard(["1 2"]), pairs),
      await at.reader.read(),
      at.game,
      at.reader,
      { now: at.now }
    );
    expect(result).toMatchObject({ kind: "done", batch: { guardReads: 1 } });
    expect(at.inputs).toEqual(["swap 0>1", "swap 1>0"]);
  });

  test("a drag onto a Slot dragged before waits for a read: the change there tells nothing else", async () => {
    // The first Swap changes r0c1 too, and the second is lost.
    const { result, inputs } = await batch(
      "1 2 3 4",
      [
        [0, 1],
        [2, 1],
      ],
      (n) => n !== 2
    );
    expect(result).toMatchObject({
      kind: "mismatch",
      batch: { sent: 2, guardReads: 1, mayStillLand: true },
    });
    expect(inputs).toEqual(["swap 0>1", "lost 2>1"]);
  });

  test("separate Slots need no guard read", async () => {
    const { result } = await batch("1 2 1 2", [
      [0, 1],
      [2, 3],
    ]);
    expect(result.batch.guardReads).toBe(0);
  });

  test("a drag onto a Slot no read can tell is refused", async () => {
    const at = setUp("1 ?", () => true);
    const step: CarriedStep = {
      kind: "swap",
      from: 0,
      to: 1,
      prediction: parseBoard(["? 1"]),
    };
    await expect(
      carryBatch([step], await at.reader.read(), at.game, at.reader)
    ).rejects.toThrow("refused: r0c0 onto r0c1");
    expect(at.inputs).toEqual([]);
  });

  test("a Merge is refused before anything is sent", async () => {
    const at = setUp("1 1", () => true);
    const step: CarriedStep = {
      kind: "merge",
      from: 0,
      to: 1,
      prediction: parseBoard([". 2"]),
    };
    await expect(
      carryBatch([step], await at.reader.read(), at.game, at.reader)
    ).rejects.toThrow("takes only Moves and Swaps");
    expect(at.inputs).toEqual([]);
  });
});

/** Up to 15 Slots of few Tiers, so equal ones meet often; some empty. */
const randomRow = (random: Random): string => {
  const slots = 4 + random.below(12);
  const tiers = 2 + random.below(5);
  const empties = random.next() < 0.5 ? 0 : 0.25;
  return Array.from({ length: slots }, () =>
    random.next() < empties ? "." : String(1 + random.below(tiers))
  ).join(" ");
};

/** Any Moves and Swaps the rules allow, which no sort would plan. */
const randomSteps = (board: Board, random: Random): CarriedStep[] => {
  const slots = board.positions.flatMap((p, at) =>
    p.kind === "slot" ? [at] : []
  );
  const steps: CarriedStep[] = [];
  let current = board;
  const wanted = 1 + random.below(14);
  for (let tries = 0; tries < 60 && steps.length < wanted; tries++) {
    const from = slots[random.below(slots.length)]!;
    const to = slots[random.below(slots.length)]!;
    const outcome = drag(current, context, from, to);
    if (outcome.kind === "swap" || outcome.kind === "move") {
      current = outcome.board;
      steps.push({ kind: outcome.kind, from, to, prediction: current });
    }
  }
  return steps;
};

/** The Slots so that a sort towards them gives `target`. */
const orderTo = (target: Board): number[] =>
  target.positions
    .flatMap((p, at) => (p.kind === "slot" ? [at] : []))
    .sort(
      (a, b) =>
        Number(sushiAt(target, b) ?? 0) - Number(sushiAt(target, a) ?? 0)
    );

/** Drags lost alone and in streaks of 2 to 4, or half of them all. */
const randomLosses = (random: Random): ReadonlySet<number> => {
  const lost = new Set<number>();
  if (random.next() < 0.25) {
    for (let n = 1; n <= 40; n++) {
      if (random.next() < 0.5) {
        lost.add(n);
      }
    }
    return lost;
  }
  const streaks = 1 + random.below(3);
  for (let s = 0; s < streaks; s++) {
    const from = 1 + random.below(18);
    const length = 1 + random.below(4);
    for (let n = from; n < from + length; n++) {
      lost.add(n);
    }
  }
  return lost;
};

/** Whether the plan, sent with no guard, would Merge with these losses. */
const wouldMerge = (
  start: Board,
  steps: readonly CarriedStep[],
  lost: ReadonlySet<number>
): boolean => {
  let board = start;
  for (const [i, { from, to }] of steps.entries()) {
    if (lost.has(i + 1)) {
      continue;
    }
    const outcome = drag(board, context, from, to);
    if (outcome.kind === "merge") {
      return true;
    }
    board = outcome.kind === "refused" ? board : outcome.board;
  }
  return false;
};

describe("whichever drags are lost, no Merge is sent and the end Board is right", () => {
  const CASES = 300;
  const play = async (isSort: boolean) => {
    const counts = { lossy: 0, guardReads: 0, wouldMerge: 0 };
    for (let seed = 1; seed <= CASES; seed++) {
      const random = randomOf(seed);
      const row = randomRow(random);
      const start = parseBoard([row]);
      const steps = isSort
        ? planPark(
            start,
            context,
            start.positions.flatMap((p, at) => (p.kind === "slot" ? [at] : []))
          )
        : randomSteps(start, random);
      const target = steps.at(-1)?.prediction;
      if (target === undefined) {
        continue;
      }
      const lost = randomLosses(random);
      const at = setUp(row, (n) => !lost.has(n));
      const lines: string[] = [];
      const sorting = createSortCarrier({
        game: at.game,
        reader: at.reader,
        now: at.now,
        name: "sort",
        log: (_, msg) => lines.push(msg),
      });
      let read = await at.reader.read();
      let next: readonly CarriedStep[] = steps;
      for (let plans = 0; next.length > 0; plans++) {
        if (plans > 20) {
          throw new Error(`seed ${seed}: 20 plans and not there`);
        }
        ({ read } = await sorting.carry(next, read));
        next = planPark(read.board, context, orderTo(target));
      }
      sorting.end();
      const says = `seed ${seed}, ${row}, lost ${[...lost].join(" ")}: ${at.inputs.join(", ")}`;
      if (at.inputs.some((i) => i.startsWith("merge"))) {
        throw new Error(`a Merge was sent: ${says}`);
      }
      if (boardDiff(at.board(), target).length > 0) {
        throw new Error(`the end Board is wrong: ${says}`);
      }
      counts.lossy += at.inputs.some((i) => i.startsWith("lost")) ? 1 : 0;
      counts.guardReads += Number(
        /(\d+) guard read/.exec(lines.at(-1) ?? "")![1]
      );
      counts.wouldMerge += wouldMerge(start, steps, lost) ? 1 : 0;
    }
    return counts;
  };

  test("any Moves and Swaps the rules allow", async () => {
    const counts = await play(false);
    // The guard had work to do: without it these would have Merged.

    expect(counts.wouldMerge).toBeGreaterThan(50);
    expect(counts.guardReads).toBeGreaterThan(counts.wouldMerge);
    expect(counts.lossy).toBeGreaterThan(100);
  });

  test("a sort's own plans, which no lost drag can make a Merge: no guard read", async () => {
    const counts = await play(true);

    expect(counts).toMatchObject({ wouldMerge: 0, guardReads: 0 });
    expect(counts.lossy).toBeGreaterThan(100);
  });
});
