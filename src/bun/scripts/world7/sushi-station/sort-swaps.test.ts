// The sort's Swaps on the stand-in station (#840, ADR 0124): all in one batch,
// one read, then a repair with a read after each (#836, ADR 0123), where one
// that shows late is not swapped back. A clock moves with the drags and the
// reads: a read that times out takes its whole timeout, any other `READ_MS`.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { Game } from "../../../game/game";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import { SORT_GAP_MS } from "./carry-batch";
import { SWAP_BACK_MS } from "./carry-out";
import { type CookRun, createCookMemory, runCookRound } from "./cook";
import { runOrganize } from "./organize";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";
import { stationSim, type StationSimSpec } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-sort-swaps-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const DRAG_MS = 100;
const READ_MS = 50;
/** What a lost first send costs: the wait of its read (ADR 0037). */
const LOST_MS = 1500;

/** A full Board whose sort takes four Swaps. */
const FULL = "1 2 4 5 6 7 8 8";
const SORTED = "8 8 7 6 5 4 2 1";

type SimSpec = Partial<Pick<StationSimSpec, "takesDrag" | "lateDrags">> & {
  /** How long after it was sent the n-th drag (from 1) lands, on the clock and
   *  in the order sent. A read then waits for a change as the game's does. */
  landsAfterMs?: (n: number) => number;
  /** Called as the n-th drag (from 1) is sent. */
  onDrag?: (n: number, stop: () => void) => void;
};

const station = (row: string, sim: SimSpec) => {
  const token = createCancellationToken();
  const save = saveRead(dir, {
    rows: [row],
    cookTier: 4,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 29: 1 },
    fuel: 0,
  });
  const replay = createReplayGame(recording([], [save]), { token });
  const at = stationSim(replay.game, {
    board: parseBoard([row]),
    cookTier: 4,
    context: defaultContext(63, { wind: true, comboMeter: false }),
    ...sim,
  });
  const clock = { t: 5_000 };
  /** When each drag was sent. */
  const sentAt: number[] = [];
  /** The wait after each drag's release. */
  const intervals: (number | undefined)[] = [];
  /** Drags sent that have not landed yet (`landsAfterMs`). */
  const flying: { at: number; land: () => Promise<void> }[] = [];
  const landUntil = async (t: number): Promise<void> => {
    while (flying[0] !== undefined && flying[0].at <= t) {
      await flying.shift()!.land();
    }
  };
  const game: Game = {
    ...at.game,
    // As the live Game: nothing is asked of a stopped Run's.
    readSlots: async (request, options) => {
      token.throwIfCancelled();
      if (sim.landsAfterMs !== undefined) {
        const end = clock.t + (request.until?.timeoutMs ?? 0);
        for (;;) {
          clock.t += READ_MS;
          await landUntil(clock.t);
          const result = await at.game.readSlots(request, options);
          if (!result.timedOut || clock.t >= end) {
            return result;
          }
        }
      }
      const result = await at.game.readSlots(request, options);
      clock.t +=
        result.timedOut && request.until !== undefined
          ? request.until.timeoutMs
          : READ_MS;
      return result;
    },
    drag: async (from, to, options) => {
      token.throwIfCancelled();
      sentAt.push(clock.t);
      intervals.push(options?.interval);
      sim.onDrag?.(sentAt.length, token.cancel);
      clock.t += DRAG_MS;
      const land = () => at.game.drag(from, to, options);
      if (sim.landsAfterMs === undefined) {
        await land();
        return;
      }
      flying.push({
        at: Math.max(
          flying.at(-1)?.at ?? 0,
          clock.t + sim.landsAfterMs(sentAt.length)
        ),
        land,
      });
    },
  };
  const lines: string[] = [];
  const run: CookRun = {
    game,
    save: bindSave(replay.save, token),
    token,
    settings: { letScriptPickCookTier: false },
    overlay: createUpgradeOverlay(),
    memory: createCookMemory(),
    log: (_, msg) => lines.push(msg),
    now: () => clock.t,
    wait: async (ms) => {
      clock.t += ms;
    },
  };
  return {
    run,
    lines,
    inputs: at.inputs,
    sentAt,
    intervals,
    /** Lets every drag still on its way land. */
    landAll: () => landUntil(Infinity),
    row: () =>
      formatBoard(at.board())[0]!
        .split(" ")
        .slice(0, row.split(" ").length)
        .join(" "),
  };
};

/** Plays a round up to its sort, as the Spice Script does. */
const sort = async (sim: SimSpec = {}, row = FULL, at = station(row, sim)) => {
  await runCookRound({ ...at.run, onFilled: async () => {} });
  return {
    ...at,
    /** The time from each drag to the next one. */
    gaps: at.sentAt.slice(1).map((t, i) => t - at.sentAt[i]!),
    sortLines: at.lines
      .map((l) => l.replace("sushi-cook: ", ""))
      .filter(
        (l) => /^(sort|repair|re-plan|stop) —/.test(l) && !/forecast/.test(l)
      ),
  };
};

const lost = (...drags: number[]): SimSpec => ({
  takesDrag: (n) => !drags.includes(n),
});

/** The Swaps in the order a sort with nothing lost sends them, as "a>b". */
const swapsOf = (inputs: readonly string[]): string[] =>
  inputs.map((i) => i.split(" ")[1]!);

describe("the sort's batch and its repair (#840, ADR 0124)", () => {
  test("nothing lost: every Swap at the gap, one read, and the Board is sorted", async () => {
    const at = await sort();
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(4);
    expect(at.gaps).toEqual(Array(3).fill(DRAG_MS));
    expect(at.intervals).toEqual(Array(4).fill(SORT_GAP_MS));
    expect(at.sortLines).toEqual([
      "sort — 4 Swaps in 0.5 s: batch of 4 at 60 ms, none repaired, 0 guard reads",
    ]);
  });

  test("a lost Swap is repaired after the batch, with a read after it", async () => {
    const at = await sort(lost(2));
    expect(at.inputs.map((i) => i.split(" ")[0])).toEqual([
      "swap",
      "lost",
      "swap",
      "swap",
      "swap",
    ]);
    expect(at.row()).toBe(SORTED);
    expect(at.gaps).toEqual([
      ...Array(3).fill(DRAG_MS),
      // The last Swap shows, so nothing is waited for.
      DRAG_MS + READ_MS,
    ]);
    expect(at.intervals.at(-1)).toBe(SUSHI_DRAG_OPTIONS.interval);
    expect(at.sortLines).toEqual([
      "repair — batch of 4: 2 Slots not as predicted, r0c1 T2/T8 r0c6 T8/T2 (read/predicted)",
      "sort — 4 Swaps in 0.6 s: batch of 4 at 60 ms, 1 repaired (r0c1 onto r0c6), 0 guard reads",
    ]);
  });

  test("the last Swap lost: it is waited for, sent again and looked at", async () => {
    const at = await sort(lost(4));
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(5);
    expect(at.gaps.at(-1)).toBeGreaterThanOrEqual(LOST_MS);
    expect(at.sortLines.at(-1)).toContain("1 repaired (");
  });

  test("a streak of three lost leaves no wrong Slot, and no re-plan", async () => {
    for (const streak of [
      [1, 2, 3],
      [2, 3, 4],
    ]) {
      const at = await sort(lost(...streak));
      expect(at.row()).toBe(SORTED);
      expect(at.inputs).toHaveLength(7);
      expect(at.sortLines.at(-1)).toContain("3 repaired (");
      expect(at.sortLines.at(-1)).not.toContain("re-plan");
    }
  });

  test("a repair lost three times lands on its fourth send", async () => {
    const at = await sort(lost(2, 5, 6, 7));
    expect(new Set(swapsOf(at.inputs.slice(4))).size).toBe(1);
    expect(at.inputs).toHaveLength(8);
    expect(at.row()).toBe(SORTED);
    expect(at.sortLines.slice(1, 4)).toEqual(
      [2, 3, 4].map((n) => `sort — r0c1 onto r0c6: not taken, send ${n} of 4`)
    );
    expect(at.sortLines.at(-1)).toEndWith(
      "; 1 sent again: r0c1 onto r0c6 (4 sends)"
    );
  });

  test("a repair lost four times is planned again and still ends right", async () => {
    const at = await sort(lost(2, 5, 6, 7, 8));
    expect(at.row()).toBe(SORTED);
    expect(at.sortLines.filter((l) => l.startsWith("re-plan"))).toEqual([
      "re-plan — step 1 of 1 (swap r0c1 onto r0c6): nothing on the Board changed, the drag was not taken, sent 4 times",
    ]);
    expect(at.sortLines.at(-1)).toContain("sort — 4 Swaps in ");
    expect(at.sortLines.at(-1)).toEndWith("; 1 re-plan");
  });

  test("a stop in the batch or the repair: nothing more is sent", async () => {
    for (const nth of [2, 5]) {
      const at = station(FULL, {
        ...lost(1),
        onDrag: (n, stop) => {
          if (n === nth) {
            stop();
          }
        },
      });
      await expect(sort({}, FULL, at)).rejects.toThrow(OperationCancelledError);
      expect(at.sentAt).toHaveLength(nth);
    }
  });

  test("a game that takes no drag any more ends the Run at the limit", async () => {
    let sent = 0;
    await expect(
      sort({
        takesDrag: (n) => {
          sent = n;
          return false;
        },
      })
    ).rejects.toThrow("stop — the game took none of the last 13 drags");
    // The batch of 4 counts as one drag; then three times a Swap's 4 sends.
    expect(sent).toBe(4 + 12);
  });
});

describe("a Swap that shows late (ADR 0123, 0124)", () => {
  test("within the wait after the batch: nothing is sent again", async () => {
    const at = await sort({ landsAfterMs: (n) => (n === 4 ? 1200 : 60) });
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(4);
  });

  test("a repair that shows one read late: the swap back is seen, and it is made again", async () => {
    const at = await sort({
      ...lost(4),
      lateDrags: (n) => (n === 5 ? 1 : 0),
    });
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(7);
    expect(new Set(swapsOf(at.inputs.slice(3))).size).toBe(1);
    expect(at.sortLines.join("\n")).toContain(
      "showed late and was swapped back, send 3 of 4"
    );
    expect(at.sortLines.join("\n")).not.toContain("re-plan");
  });

  for (const second of [60, 900, 1500]) {
    for (const first of [1600, 1800, 2100]) {
      test(`the batch's last Swap lands after ${first} ms and its repair after ${second} ms: the Board is sorted at the end`, async () => {
        const at = await sort({
          landsAfterMs: (n) => (n === 4 ? first : n === 5 ? second : 60),
        });
        await at.landAll();
        expect(at.row()).toBe(SORTED);
      });
    }
  }

  test("the whole batch lands after its wait: the Board is sorted at the end", async () => {
    for (const late of [1700, 2500]) {
      const at = await sort({
        landsAfterMs: (n) => (n === 1 ? late + 300 : 60),
      });
      await at.landAll();
      expect(at.row()).toBe(SORTED);
      expect(at.inputs.join()).not.toContain("merge");
    }
  });

  test("a game that swaps every resend back ends the Run after 3 plans", async () => {
    let sent = 0;
    await expect(
      sort({
        ...lost(4),
        lateDrags: (n) => {
          sent = n;
          return n > 4 ? n % 2 : 0;
        },
      })
    ).rejects.toThrow(
      "stop — 3 plans in a row ended on a Swap that showed late and was swapped back"
    );
    expect(sent).toBe(4 + 12);
  });
});

test("Organize goes the same way: a batch, and lost drags repaired", async () => {
  const plain = station(FULL, {});
  await runOrganize(plain.run);
  const at = station(FULL, lost(1, 2, 3));
  await runOrganize(at.run);
  const count = plain.inputs.length;
  expect(count).toBeGreaterThan(3);
  expect(at.intervals.slice(0, count)).toEqual(Array(count).fill(SORT_GAP_MS));
  expect(at.row()).toBe(plain.row());
  expect(at.inputs.join()).not.toContain("merge");
  const lines = at.lines.join("\n");
  expect(lines).not.toContain("re-plan");
  expect(lines).toMatch(
    /organize — \d+ Swaps in \S+ s: batch of \d+ at 60 ms, 3 repaired/
  );
});

test("the look for a swap back is right to run out: no Frozen Frames are judged on it", async () => {
  const { run } = station(FULL, {});
  let judged = 0;
  const reader = createBoardReader({
    game: run.game,
    save: run.save,
    log: () => {},
    onTimedOut: async (wait) => {
      judged++;
      return wait.result;
    },
  });
  const { read } = await reader.read();
  const until = { previous: read, watch: [0], timeoutMs: SWAP_BACK_MS };
  await reader.read({ until: { ...until, mayRunOut: true } });
  expect(judged).toBe(0);
  await reader.read({ until });
  expect(judged).toBe(1);
});
