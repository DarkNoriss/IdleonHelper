// The Swap pace test on the stand-in station. A clock moves with the drags and
// the reads: a read that times out takes its whole timeout, any other `READ_MS`.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import type { DragOptions, Game, SlotsRead } from "../../../game/game";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type { SlotState } from "./board-reader";
import { SORT_GAP_MS } from "./carry-batch";
import {
  PACE_PAIRS,
  paceModes,
  pickSwapPairs,
  refuseUnsafePairs,
  runSwapPace,
} from "./swap-pace";
import {
  roundsFor,
  SORT_SWAPS,
  streaksOf,
  streakText,
  totalsOf,
} from "./swap-pace-stats";
import { stationSim, type StationSimSpec } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-swap-pace-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const PACE_MODES = paceModes();
const HOLD_MS = 54;
const READ_MS = 40;
/** 26 sushi of few Tiers, two empty Slots, and locked positions. */
const ROWS = [
  "1 1 1 2 2 3 4 5 . 6 7 8 9 10 11",
  "1 1 2 2 3 3 4 5 . 6 7 8 9 # #",
];
/** Drags of a mode's block when nothing is lost. */
const BLOCK = 2 * PACE_PAIRS;

type Given = Partial<Pick<StationSimSpec, "takesDrag" | "lateDrags">> & {
  rows?: string[];
  blocks?: number;
  gaps?: number[];
  /** Called before the n-th drag (from 1). */
  onDrag?: (n: number, cancel: () => void) => void;
  /** Changes what the n-th read (from 1) of the whole Board, or of a pair, shows. */
  boardShows?: (read: SlotsRead, n: number) => SlotsRead;
  pairShows?: (read: SlotsRead, n: number) => SlotsRead;
};

const setUp = (given: Given = {}) => {
  const rows = given.rows ?? ROWS;
  const token = createCancellationToken();
  const save = saveRead(dir, {
    rows,
    cookTier: 4,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 29: 1 },
  });
  const replay = createReplayGame(recording([], [save]), { token });
  const at = stationSim(replay.game, {
    board: parseBoard(rows),
    cookTier: 4,
    context: defaultContext(63),
    ...(given.takesDrag === undefined ? {} : { takesDrag: given.takesDrag }),
    ...(given.lateDrags === undefined ? {} : { lateDrags: given.lateDrags }),
  });
  let t = 5_000;
  const drags: (DragOptions | undefined)[] = [];
  /** What was asked of the game, in order: "drag", or the Slots of a read. */
  const calls: string[] = [];
  /** Calls made after the stop, which the live game would refuse. */
  let afterStop = 0;
  const checkStop = () => {
    if (token.isCancelled()) {
      afterStop++;
      throw new OperationCancelledError();
    }
  };
  const game: Game = {
    ...at.game,
    readSlots: async (request, options) => {
      checkStop();
      calls.push(`read ${request.positions.length}`);
      const result = await at.game.readSlots(request, options);
      t +=
        result.timedOut && request.until !== undefined
          ? request.until.timeoutMs
          : READ_MS;
      const of = request.positions.length;
      const show = of === 120 ? given.boardShows : given.pairShows;
      return of !== 120 && of !== 2
        ? result
        : (show?.(result, calls.filter((c) => c === `read ${of}`).length) ??
            result);
    },
    drag: async (from, to, options) => {
      checkStop();
      calls.push("drag");
      drags.push(options);
      given.onDrag?.(drags.length, token.cancel);
      t += HOLD_MS + (options?.interval ?? 0);
      await at.game.drag(from, to, options);
    },
  };
  const lines: string[] = [];
  return {
    lines,
    calls,
    drags,
    inputs: at.inputs,
    afterStop: () => afterStop,
    board: () => formatBoard(at.board()),
    run: () =>
      runSwapPace({
        game,
        save: bindSave(replay.save, token),
        token,
        log: (level, msg) => lines.push(`${level} ${msg}`),
        now: () => t,
        blocks: given.blocks ?? 1,
        ...(given.gaps === undefined ? {} : { gaps: given.gaps }),
      }),
    blockLine: (n: number) =>
      lines.find((l) => l.includes(`: block ${n} of `)) ?? "",
    totals: () => lines.filter((l) => l.includes(": total — ")),
  };
};

const lost = (...drags: number[]) => ({
  takesDrag: (n: number) => !drags.includes(n),
});

const statesOf = (row: string): SlotState[] =>
  parseBoard([row]).positions.map((p): SlotState =>
    p.kind === "locked"
      ? { kind: "locked" }
      : p.sushi === null
        ? { kind: "empty" }
        : p.sushi === "unreadable"
          ? { kind: "unreadable" }
          : { kind: "tier", tier: p.sushi }
  );

describe("the pairs", () => {
  test("no two equal Tiers, no empty, Unreadable or locked Slot, no Slot twice", () => {
    const states = statesOf("1 1 1 1 . ? # 2 2 3 4 . ? 1 5");
    const pairs = pickSwapPairs(states);
    const slots = pairs.flatMap((p) => [p.from, p.to]);
    expect(new Set(slots).size).toBe(slots.length);
    const tier = (at: number) => {
      const s = states[at]!;
      return s.kind === "tier" ? s.tier : null;
    };
    for (const { from, to } of pairs) {
      expect(tier(from)).not.toBeNull();
      expect(tier(to)).not.toBeNull();
      expect(tier(from)).not.toBe(tier(to));
    }
    // 10 sushi, 5 of them Tier 1: all of them pair up.
    expect(pairs).toHaveLength(5);
  });

  test("a Tier that fills most of the Board gives as many pairs as there are others", () => {
    expect(pickSwapPairs(statesOf("1 1 1 1 1 1 1 2 3"))).toHaveLength(2);
    expect(pickSwapPairs(statesOf("1 1 1 1"))).toEqual([]);
    expect(pickSwapPairs(statesOf("1 2 3 4 5 6"), 2)).toHaveLength(2);
  });

  test.each(["4 4", "4 .", ". 4", "4 ?", "4 #"])(
    "the guard refuses a drag on %p",
    (row) => {
      expect(() =>
        refuseUnsafePairs(parseBoard([row]), [{ from: 0, to: 1 }])
      ).toThrow("refused: r0c0");
    }
  );

  test("the guard lets two unequal Tiers through", () => {
    refuseUnsafePairs(parseBoard(["4 5"]), [{ from: 0, to: 1 }]);
  });
});

describe("a Run", () => {
  test("nothing lost: 24 Swaps a mode, no Merge, and the Board is as it was", async () => {
    const at = setUp();
    await at.run();
    expect(at.inputs).toHaveLength(BLOCK * PACE_MODES.length);
    expect(at.inputs.every((i) => i.startsWith("swap "))).toBe(true);
    // The second pass sends the same drags again.
    expect(at.inputs.slice(PACE_PAIRS, BLOCK)).toEqual(
      at.inputs.slice(0, PACE_PAIRS)
    );
    expect(at.board()).toEqual(ROWS);
    expect(at.totals()).toHaveLength(PACE_MODES.length);
    expect(at.totals().every((l) => l.includes("| 0 lost | 0.0 %"))).toBe(true);
    expect(at.lines.at(-1)).toContain("done — the starting Board is restored");
  });

  test("each mode waits its own way", async () => {
    const at = setUp();
    await at.run();
    const intervals = PACE_MODES.map((_, i) => [
      ...new Set(
        at.drags.slice(i * BLOCK, (i + 1) * BLOCK).map((d) => d?.interval)
      ),
    ]);
    expect(intervals).toEqual([
      [27],
      [60],
      [100],
      [155],
      [0],
      [27],
      [SORT_GAP_MS],
    ]);
    // The calls of one pass, from its first drag to its last.
    const passCalls = (mode: number): string[] => {
      const starts = at.calls.flatMap((c, i) => (c === "drag" ? [i] : []));
      const first = mode * BLOCK;
      return at.calls.slice(starts[first], starts[first + PACE_PAIRS - 1]! + 1);
    };
    for (const gap of [0, 1, 2, 3, 6]) {
      expect(new Set(passCalls(gap))).toEqual(new Set(["drag"]));
    }
    expect(new Set(passCalls(4))).toEqual(new Set(["drag", "read 2"]));
    expect(new Set(passCalls(5))).toEqual(new Set(["drag", "read 120"]));
  });

  test("the modes take turns, block by block", async () => {
    const at = setUp({ blocks: 2 });
    await at.run();
    expect(
      at.lines.flatMap((l) => /block \d+ of 14 — ([^:]+):/.exec(l)?.[1] ?? [])
    ).toEqual([...PACE_MODES, ...PACE_MODES].map((m) => m.name));
    expect(at.totals()[0]).toContain("| 48 Swaps |");
  });

  test("lost drags are counted at their places, and the Board is repaired", async () => {
    // The 3rd, 4th and 7th of the first pass, and the 12th of the second.
    const at = setUp(lost(3, 4, 7, 24));
    await at.run();
    expect(at.blockLine(1)).toContain("24 Swaps sent, 4 lost (first pass #3 ");
    expect(at.blockLine(1)).toMatch(
      /first pass #3 \S+ #4 \S+ #7 \S+; second pass #12 \S+\)/
    );
    expect(at.blockLine(1)).toContain("streaks 1 x2, 2 x1");
    expect(at.lines.join("\n")).toContain("repaired — 4 pairs put back");
    expect(at.blockLine(2)).toContain("0 lost");
    expect(at.board()).toEqual(ROWS);
  });

  test("a Swap lost in both passes needs no repair", async () => {
    const at = setUp(lost(5, 17));
    await at.run();
    expect(at.blockLine(1)).toContain("2 lost");
    expect(at.lines.join("\n")).not.toContain("repaired");
    expect(at.board()).toEqual(ROWS);
  });

  test("watch goes on after a lost Swap and does not send it again", async () => {
    const first = 4 * BLOCK;
    const at = setUp(lost(first + 2));
    await at.run();
    expect(at.blockLine(5)).toContain("watch: 24 Swaps sent, 1 lost");
    expect(at.blockLine(5)).toContain("the watch ran out 1 times");
    expect(
      new Set(at.inputs.slice(first, first + PACE_PAIRS).map((i) => i.slice(5)))
        .size
    ).toBe(PACE_PAIRS);
    expect(at.board()).toEqual(ROWS);
  });

  test("read each counts a Swap's first send as lost and sends it again at once", async () => {
    const first = 5 * BLOCK;
    const at = setUp(lost(first + 2));
    await at.run();
    expect(at.blockLine(6)).toContain("1 lost (first pass #2 ");
    const [gone, again] = at.inputs.slice(first + 1, first + 3);
    expect(gone).toBe(again!.replace("swap", "lost"));
    expect(at.lines.join("\n")).not.toContain("repaired");
    expect(at.board()).toEqual(ROWS);
  });

  test("the sort counts what its batch lost, and repairs it itself", async () => {
    const first = 6 * BLOCK;
    const at = setUp(lost(first + 2, first + 3));
    await at.run();
    expect(at.blockLine(7)).toContain("sort at 60 ms: 24 Swaps sent, 2 lost");
    expect(at.blockLine(7)).toMatch(/first pass #2 \S+ #3 \S+; second/);
    expect(at.lines.join("\n")).not.toContain("repaired — ");
    expect(at.board()).toEqual(ROWS);
  });

  test("gaps replace the default ones; the other modes stay", async () => {
    const at = setUp({ gaps: [45, 90] });
    await at.run();
    expect(
      at.lines.flatMap((l) => /block \d+ of 5 — ([^:]+):/.exec(l)?.[1] ?? [])
    ).toEqual([
      "gap 45 ms",
      "gap 90 ms",
      "watch",
      "read each",
      "sort at 60 ms",
    ]);
    expect(at.drags[0]?.interval).toBe(45);
    expect(at.drags[BLOCK]?.interval).toBe(90);
    expect(at.board()).toEqual(ROWS);
  });

  test("a Board with too few pairs: it says so and sends nothing", async () => {
    const at = setUp({ rows: ["1 2 3 4 5 6 . . 7 7 7"] });
    await expect(at.run()).rejects.toThrow("needs 12 separate pairs");
    expect(at.inputs).toEqual([]);
  });

  test("a stop sends nothing more and says the Board may be left changed", async () => {
    const at = setUp({
      onDrag: (n, cancel) => {
        if (n === 5) {
          cancel();
        }
      },
    });
    await expect(at.run()).rejects.toThrow(OperationCancelledError);
    expect(at.drags).toHaveLength(5);
    expect(at.afterStop()).toBe(0);
    expect(at.lines.at(-1)).toContain(
      "the Board may be left changed: Organize puts it right"
    );
  });

  test("a stop in the middle of a watch or a repair sends nothing more", async () => {
    for (const nth of [BLOCK + 1, 4 * BLOCK + 3]) {
      const at = setUp({
        ...lost(1),
        onDrag: (n, cancel) => {
          if (n === nth) {
            cancel();
          }
        },
      });
      await expect(at.run()).rejects.toThrow(OperationCancelledError);
      expect(at.drags).toHaveLength(nth);
    }
  });

  test("the last read must show the starting Board, or the Run fails", async () => {
    const plain = setUp();
    await plain.run();
    const last = plain.calls.filter((c) => c === "read 120").length;
    // A Slot in no pair, or a pair the wrong way round, from the last read on.
    const cases = [
      [15 + 3, 15 + 3, "the Board changed at r1c3"],
      [
        Number(plain.inputs[0]!.slice(5).split(">")[0]),
        Number(plain.inputs[0]!.split(">")[1]),
        "still swapped",
      ],
    ] as const;
    for (const [a, b, why] of cases) {
      const at = setUp({
        boardShows: (read, n) => {
          if (n < last) {
            return read;
          }
          const slots = [...read.slots];
          slots[a] = a === b ? read.slots[8]! : read.slots[b]!;
          slots[b] = a === b ? read.slots[8]! : read.slots[a]!;
          return { ...read, slots };
        },
      });
      await expect(at.run()).rejects.toThrow(why);
      expect(at.lines.at(-1)).toStartWith("error ");
      expect(at.lines.at(-1)).toContain("NOT restored");
      expect(at.lines.join("\n")).not.toContain("done —");
    }
  });

  test("watch does not take a sushi still held for a Swap that landed", async () => {
    // Every first look at a pair: the source is empty, the target reads the
    // held sushi's Tier.
    const at = setUp({
      pairShows: (read, n) =>
        n % 2 === 1
          ? {
              ...read,
              timedOut: false,
              slots: [
                { ...read.slots[0]!, value: null, bright: 0 },
                read.slots[1]!,
              ],
            }
          : { ...read, timedOut: false },
    });
    await at.run();
    expect(at.blockLine(5)).toContain("0 lost");
    expect(at.blockLine(5)).toContain("the watch ran out 0 times");
    expect(at.calls.filter((c) => c === "read 2")).toHaveLength(2 * BLOCK);
  });

  test("a game that takes no drag ends it, and the last line says the Board is not restored", async () => {
    const at = setUp({ takesDrag: (n) => n <= PACE_PAIRS });
    await expect(at.run()).rejects.toThrow("NOT restored");
    expect(at.lines.at(-1)).toStartWith("error ");
    expect(at.lines.at(-1)).toContain("NOT restored");
    expect(at.board()).not.toEqual(ROWS);
  });
});

describe("the numbers", () => {
  test("streaks are Swaps lost next to each other", () => {
    expect(streaksOf([])).toEqual([]);
    expect(streaksOf([2, 3, 4, 7, 9, 10])).toEqual([3, 1, 2]);
    expect(streakText([3, 1, 2, 2])).toBe("1 x1, 2 x2, 3 x1");
  });

  test("the rounds a sort takes", () => {
    expect(roundsFor(36, 0)).toBe(1);
    // One Swap: the mean of a geometric distribution.
    expect(roundsFor(1, 0.5)).toBeCloseTo(2);
    expect(roundsFor(36, 1)).toBe(Infinity);
  });

  test("the projection counts the redo rounds and a read after each", () => {
    const pass = { swaps: 10, sendMs: 1000, readMs: 300 };
    expect(totalsOf("a", [{ ...pass, lost: [] }]).projectedMs).toBeCloseTo(
      SORT_SWAPS * 100 + 300
    );
    const half = totalsOf("a", [{ ...pass, lost: [0, 1, 2, 3, 4] }]);
    expect(half.projectedMs).toBeCloseTo(
      (SORT_SWAPS * 100) / 0.5 + roundsFor(SORT_SWAPS, 0.5) * 300
    );
    const each = totalsOf("a", [{ ...pass, readMs: null, lost: [1] }]);
    expect(each.projectedMs).toBeCloseTo(SORT_SWAPS * 100);
  });
});
