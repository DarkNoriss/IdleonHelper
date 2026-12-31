// The sort's Swaps on the stand-in station (#836, ADR 0123): a read after
// each, a lost one sent again before the next, and one that shows late not
// swapped back. A clock moves with the drags and the reads: a read that times
// out takes its whole timeout, any other `READ_MS`.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { Game } from "../../../game/game";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader } from "./board-reader";
import { SWAP_BACK_MS } from "./carry-out";
import { type CookRun, createCookMemory, runCookRound } from "./cook";
import { runOrganize } from "./organize";
import { stationSim, type StationSimSpec } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-sort-swaps-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const DRAG_MS = 100;
const READ_MS = 50;
/** What a lost first send costs: the wait of its read (ADR 0037). */
const LOST_MS = 1500;
/** What a second send costs more: the look whether it swapped back (ADR 0123). */
const CHECK_MS = 1500;

/** A full Board whose sort takes four Swaps. */
const FULL = "1 2 4 5 6 7 8 8";
const SORTED = "8 8 7 6 5 4 2 1";

type SimSpec = Partial<Pick<StationSimSpec, "takesDrag" | "lateDrags">> & {
  /** How long after it was sent the n-th drag (from 1) lands, on the clock and
   *  in the order sent. A read then waits for a change as the game's does. */
  landsAfterMs?: (n: number) => number;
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
  /** Drags sent that have not landed yet (`landsAfterMs`). */
  const flying: { at: number; land: () => Promise<void> }[] = [];
  const landUntil = async (t: number): Promise<void> => {
    while (flying[0] !== undefined && flying[0].at <= t) {
      await flying.shift()!.land();
    }
  };
  const game: Game = {
    ...at.game,
    readSlots: async (request, options) => {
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
      sentAt.push(clock.t);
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
const sort = async (sim: SimSpec = {}, row = FULL) => {
  const at = station(row, sim);
  await runCookRound({ ...at.run, onFilled: async () => {} });
  return {
    ...at,
    /** The time from each drag to the next one. */
    gaps: at.sentAt.slice(1).map((t, i) => t - at.sentAt[i]!),
    sortLines: at.lines
      .map((l) => l.replace("sushi-cook: ", ""))
      .filter((l) => /^(sort|re-plan|stop) —/.test(l) && !/forecast/.test(l)),
  };
};

const lost = (...drags: number[]): SimSpec => ({
  takesDrag: (n) => !drags.includes(n),
});

/** The Swaps in the order a sort with nothing lost sends them, as "a>b". */
const swapsOf = (inputs: readonly string[]): string[] =>
  inputs.map((i) => i.split(" ")[1]!);

describe("the sort reads after every Swap (#836)", () => {
  test("nothing lost: one drag and one read a Swap, and the Board is sorted", async () => {
    const at = await sort();
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(4);
    expect(at.gaps).toEqual(Array(3).fill(DRAG_MS + READ_MS));
    expect(at.sortLines).toEqual(["sort — 4 Swaps in 0.6 s, none sent again"]);
  });

  test("a lost Swap is sent again before the next one", async () => {
    const plain = swapsOf((await sort()).inputs);
    const at = await sort(lost(2));
    expect(at.inputs).toEqual([
      `swap ${plain[0]}`,
      `lost ${plain[1]}`,
      `swap ${plain[1]}`,
      `swap ${plain[2]}`,
      `swap ${plain[3]}`,
    ]);
    expect(at.row()).toBe(SORTED);
    expect(at.gaps).toEqual([
      DRAG_MS + READ_MS,
      DRAG_MS + LOST_MS,
      DRAG_MS + READ_MS + CHECK_MS,
      DRAG_MS + READ_MS,
    ]);
    expect(at.sortLines).toEqual([
      "sort — r0c1 onto r0c6: not taken, send 2 of 4",
      "sort — 4 Swaps in 3.7 s, 1 sent again: r0c1 onto r0c6 (2 sends)",
    ]);
  });

  test("a Swap lost three times in a row lands on the fourth send", async () => {
    const at = await sort(lost(2, 3, 4));
    expect(new Set(swapsOf(at.inputs.slice(1, 5))).size).toBe(1);
    expect(at.inputs).toHaveLength(7);
    expect(at.row()).toBe(SORTED);
    expect(at.sortLines.at(-1)).toContain("1 sent again");
    expect(at.sortLines.at(-1)).toContain("(4 sends)");
    expect(at.sortLines.join("\n")).not.toContain("re-plan");
  });

  test("two drags lost in a row leave no wrong Slot, and no re-plan", async () => {
    const at = await sort(lost(3, 4));
    expect(at.row()).toBe(SORTED);
    expect(at.inputs).toHaveLength(6);
    expect(at.sortLines.join("\n")).not.toContain("re-plan");
  });

  test("a Swap lost four times: the sort is planned again and still ends right", async () => {
    const at = await sort(lost(2, 3, 4, 5));
    expect(at.row()).toBe(SORTED);
    expect(at.sortLines.filter((l) => l.startsWith("re-plan"))).toEqual([
      "re-plan — step 2 of 4 (swap r0c1 onto r0c6): nothing on the Board changed, the drag was not taken, sent 4 times",
    ]);
    expect(at.sortLines.at(-1)).toEndWith("; 1 re-plan");
  });

  test("a sort that was lost for good once and then planned again counts the Swaps, not the sends", async () => {
    const at = await sort(lost(2, 3, 4, 5));
    expect(at.sortLines.at(-1)).toContain("sort — 4 Swaps in ");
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
    ).rejects.toThrow("stop — the game took none of the last 12 drags");
    // Three times one Swap's 4 sends: the first multiple past the limit of 10.
    expect(sent).toBe(12);
  });
});

describe("a Swap that shows late (#836)", () => {
  test("after the resend: the swap back is seen, and the Swap is made again", async () => {
    // The first send shows one read late, so it is sent again; the next read
    // shows the first, and the one after it the second, which swapped back.
    const at = await sort({ lateDrags: (n) => (n === 2 ? 1 : 0) });
    expect(at.row()).toBe(SORTED);
    const same = swapsOf(at.inputs)[1]!;
    expect(swapsOf(at.inputs).slice(1, 4)).toEqual([same, same, same]);
    expect(at.inputs).toHaveLength(6);
    expect(at.sortLines.slice(0, 2)).toEqual([
      "sort — r0c1 onto r0c6: not taken, send 2 of 4",
      "sort — r0c1 onto r0c6: showed late and was swapped back, send 3 of 4",
    ]);
    expect(at.sortLines.join("\n")).not.toContain("re-plan");
  });

  test("the last Swap too, with no Swap after it to show it", async () => {
    const at = await sort({ lateDrags: (n) => (n === 4 ? 1 : 0) });
    expect(at.row()).toBe(SORTED);
  });

  for (const second of [900, 1500]) {
    for (const first of [1600, 1800, 2100]) {
      test(`the last Swap lands after ${first} ms and its resend after ${second} ms: the Board is sorted at the end`, async () => {
        const at = await sort({
          landsAfterMs: (n) => (n === 4 ? first : n === 5 ? second : 60),
        });
        await at.landAll();
        expect(at.row()).toBe(SORTED);
      });
    }
  }

  test("a game that swaps every resend back ends the Run after 3 plans", async () => {
    let sent = 0;
    await expect(
      sort({
        lateDrags: (n) => {
          sent = n;
          return n % 2;
        },
      })
    ).rejects.toThrow(
      "stop — 3 plans in a row ended on a Swap that showed late and was swapped back"
    );
    expect(sent).toBe(12);
  });
});

test("Organize sends a lost drag again the same way, up to 4 times", async () => {
  const plain = station(FULL, {});
  await runOrganize(plain.run);
  const at = station(FULL, lost(1, 2, 3));
  await runOrganize(at.run);
  expect(plain.inputs.length).toBeGreaterThan(1);
  expect(at.inputs).toHaveLength(plain.inputs.length + 3);
  expect(at.row()).toBe(plain.row());
  const lines = at.lines.join("\n");
  expect(lines).not.toContain("re-plan");
  expect(lines).toContain("not taken, send 4 of 4");
  expect(lines).toContain("1 sent again");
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
