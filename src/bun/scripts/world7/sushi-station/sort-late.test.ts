// A sort whose drags land seconds late, or whose first read is wrong (#840,
// ADR 0124): no Merge is sent, and no wrong Board is called sorted. Played on
// the stand-in station with a clock, beside a read after each drag (ADR 0123)
// on the same Boards.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Board,
  boardDiff,
  defaultContext,
  parseBoard,
} from "@/shared/sushi/board";
import { planPark } from "@/shared/sushi/sort";
import type { Game, SlotsRead } from "../../../game/game";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import { createSortCarrier } from "./carry-sort";
import { withLateDrags } from "./testing/late-drags";
import { type Random, randomOf } from "./testing/random";
import { stationSim } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-sort-late-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const context = defaultContext(63, { wind: true });
const slotsOf = (board: Board): number[] =>
  board.positions.flatMap((p, at) => (p.kind === "slot" ? [at] : []));

type Played = {
  inputs: readonly string[];
  /** Milliseconds from the first read to the end of the sort. */
  ms: number;
  lines: readonly string[];
  isMerged: boolean;
  /** Called sorted, and the Board is not once every drag has landed. */
  isWrong: boolean;
};

type Given = {
  readsEach?: boolean;
  isLost?: (n: number) => boolean;
  landsAfterMs?: (n: number) => number;
  /** Changes what the n-th read (from 1) shows. */
  shows?: (read: SlotsRead, n: number, drags: number) => SlotsRead;
};

/** Sorts the row as Cook and Organize do: planned again from every read. */
const play = async (row: string, given: Given = {}): Promise<Played> => {
  const token = createCancellationToken();
  const save = saveRead(dir, { rows: [row], highestTierEver: 63 });
  const replay = createReplayGame(recording([], [save]), { token });
  const start = parseBoard([row]);
  const at = stationSim(replay.game, {
    board: start,
    cookTier: 4,
    context,
    ignoresEmptyDrags: true,
    takesDrag: (n) => given.isLost?.(n) !== true,
  });
  const clock = { t: 5_000 };
  const late = withLateDrags(at.game, {
    clock,
    readMs: 100,
    dragMs: 128,
    landsAfterMs: given.landsAfterMs ?? (() => 0),
  });
  let reads = 0;
  const game: Game = {
    ...late.game,
    readSlots: async (request, options) => {
      const read = await late.game.readSlots(request, options);
      reads++;
      return given.shows?.(read, reads, at.inputs.length) ?? read;
    },
  };
  const now = () => clock.t;
  const reader = createBoardReader({
    game,
    save: bindSave(replay.save, token),
    log: () => {},
    now,
  });
  const lines: string[] = [];
  const sorting = createSortCarrier({
    game,
    reader,
    now,
    name: "sort",
    log: (_, msg) => lines.push(msg),
    ...(given.readsEach === true ? { readsEach: true } : {}),
  });
  let read = await reader.read();
  const startedAt = clock.t;
  for (let plans = 0; ; plans++) {
    const steps = planPark(read.board, context, slotsOf(read.board));
    if (steps.length === 0) {
      break;
    }
    if (plans > 40) {
      throw new Error(`40 plans and not sorted: ${at.inputs.join(", ")}`);
    }
    const outcome = await sorting.carry(steps, read);
    if (outcome.kind === "mismatch") {
      lines.push(outcome.line);
    }
    ({ read } = outcome);
  }
  sorting.end();
  const ms = clock.t - startedAt;
  await late.landAll();
  const isMerged = at.inputs.some((i) => i.startsWith("merge"));
  return {
    inputs: at.inputs,
    ms,
    lines,
    isMerged,
    isWrong:
      isMerged ||
      planPark(at.board(), context, slotsOf(at.board())).length > 0 ||
      boardDiff(at.board(), read.board).length > 0,
  };
};

const sentAs = (row: string): string[] =>
  planPark(parseBoard([row]), context, slotsOf(parseBoard([row]))).map(
    (s) => `${s.from}>${s.to}`
  );

describe("the batch's tail lands after the read that ended it (review of #841)", () => {
  const TAIL = [1600, 1900, 2200, 2500];

  test("a lost first Swap and a late tail: the repair is not planned before the tail landed", async () => {
    const row = ". 3 5 4 6 5 5 2 . . . 3 5 4 1";
    expect(sentAs(row)).toHaveLength(9);
    for (const tail of TAIL) {
      const at = await play(row, {
        isLost: (n) => n === 1,
        landsAfterMs: (n) => (n >= 6 && n <= 9 ? tail : 0),
      });
      expect(at.inputs.join()).not.toContain("merge");
      expect(at.isWrong).toBe(false);
    }
  });

  test("nothing lost and a late tail: nothing is sent again", async () => {
    const row = "6 3 2 6 3 3 6 5 7";
    expect(sentAs(row)).toHaveLength(4);
    for (const tail of TAIL) {
      const at = await play(row, {
        landsAfterMs: (n) => (n === 3 || n === 4 ? tail : 0),
      });
      expect(at.inputs).toHaveLength(4);
      expect(at.isWrong).toBe(false);
    }
  });
});

/** 5 to 15 Slots of few Tiers, some of them empty. */
const randomRow = (random: Random): string => {
  const slots = 5 + random.below(11);
  const tiers = 3 + random.below(5);
  const empties = random.next() < 0.5 ? 0 : 0.25;
  return Array.from({ length: slots }, () =>
    random.next() < empties ? "." : String(1 + random.below(tiers))
  ).join(" ");
};

/** What each of a sort's drags meets, the same for both ways of sending. */
const randomDrags = (
  random: Random,
  {
    lost,
    late,
    fromMs,
    toMs,
  }: Record<"lost" | "late" | "fromMs" | "toMs", number>
): Pick<Given, "isLost" | "landsAfterMs"> => {
  const drags = Array.from({ length: 400 }, () => ({
    isLost: random.next() < lost,
    ms:
      random.next() < late
        ? fromMs + random.next() * (toMs - fromMs)
        : random.next() * 100,
  }));
  return {
    isLost: (n) => drags[n % drags.length]!.isLost,
    landsAfterMs: (n) => drags[n % drags.length]!.ms,
  };
};

const CASES = 300;

const tally = async (
  given: (random: Random, row: string) => Given
): Promise<
  Record<"batch" | "each", { merged: number; wrong: number; untouched: number }>
> => {
  const sum = {
    batch: { merged: 0, wrong: 0, untouched: 0 },
    each: { merged: 0, wrong: 0, untouched: 0 },
  };
  for (let seed = 1; seed <= CASES; seed++) {
    const random = randomOf(seed);
    const row = randomRow(random);
    const how = given(random, row);
    for (const [way, readsEach] of [
      ["batch", false],
      ["each", true],
    ] as const) {
      const at = await play(row, { ...how, readsEach });
      sum[way].merged += at.isMerged ? 1 : 0;
      sum[way].wrong += at.isWrong ? 1 : 0;
      // Called sorted with no drag sent, though it is not.
      sum[way].untouched += at.isWrong && at.inputs.length === 0 ? 1 : 0;
    }
  }
  return sum;
};

describe("random sorts with late drags", () => {
  const NONE = { merged: 0, wrong: 0, untouched: 0 };

  for (const lost of [0, 0.03, 0.2]) {
    test(`up to 2.5 s late, ${lost * 100} % lost: no Merge and no wrong Board`, async () => {
      const { batch } = await tally((random) =>
        randomDrags(random, { lost, late: 0.1, fromMs: 1500, toMs: 2500 })
      );
      expect(batch).toEqual(NONE);
    });

    test(`later than any wait, ${lost * 100} % lost: no worse than a read after each`, async () => {
      const { batch, each } = await tally((random) =>
        randomDrags(random, { lost, late: 0.1, fromMs: 2500, toMs: 5000 })
      );
      expect(batch.merged).toBeLessThanOrEqual(each.merged);
      expect(batch.wrong).toBeLessThanOrEqual(each.wrong);
    });
  }
});

/** The read with one Slot's label as another number: T12 read as T2. */
const misread = (read: SlotsRead, at: number, value: number): SlotsRead => ({
  ...read,
  slots: read.slots.map((s, i) => (i === at ? { ...s, value } : s)),
});

describe("a label misread at the start", () => {
  const ROW = "3 12 2 5 7 1";

  test("in the first read alone: nothing is sent on it", async () => {
    const at = await play(ROW, {
      shows: (read, n) => (n === 1 ? misread(read, 1, 2) : read),
    });
    const right = await play(ROW);
    expect(at.inputs).toEqual(right.inputs);
    expect(at.isWrong).toBe(false);
  });

  test("in the second read alone: the plan holds, and is sent as a batch", async () => {
    const at = await play(ROW, {
      shows: (read, n) => (n === 2 ? misread(read, 1, 2) : read),
    });
    expect(at.isWrong).toBe(false);
    expect(at.lines.at(-1)).toContain("batch of");
    expect(at.lines.join("\n")).not.toContain("re-plan");
  });

  test("reads that never agree: a read after each drag, no batch", async () => {
    const at = await play(ROW, {
      // The label flickers until a drag is sent.
      shows: (read, n, drags) =>
        drags === 0 && n % 2 === 0 ? misread(read, 1, 11) : read,
    });
    expect(at.isWrong).toBe(false);
    expect(at.lines.join("\n")).toContain("so no batch");
    expect(at.lines.at(-1)).toContain("a read after each");
  });

  test("random Boards, one Slot wrong in the first read: no Merge, and right unless it looked sorted", async () => {
    const { batch, each } = await tally((random, row) => {
      const slots = parseBoard([row]).positions.flatMap((p, at) =>
        p.kind === "slot" && p.sushi !== null ? [at] : []
      );
      const at = slots[random.below(slots.length)] ?? 0;
      const value = 1 + random.below(7);
      return {
        shows: (read, n) =>
          n === 1 && slots.length > 0 ? misread(read, at, value) : read,
      };
    });
    // A Board that looks sorted in that read is left as it is, in both ways.
    expect(batch.merged).toBe(0);
    expect(batch.wrong).toBe(batch.untouched);
    expect(each.merged).toBeGreaterThan(0);
  });
});

describe("what a sort takes", () => {
  const ROW = "1 2 4 5 6 7 8 8";
  const BATCH_MS = 4 * 128;

  test("nothing wrong: the batch, its read and the second look before it", async () => {
    expect((await play(ROW)).ms).toBe(BATCH_MS + 2 * 100);
  });

  test("a Swap lost before the last: a drag and three reads more, no wait", async () => {
    const at = await play(ROW, { isLost: (n) => n === 2 });
    expect(at.ms).toBe(BATCH_MS + 2 * 100 + 128 + 3 * 100);
  });
});
