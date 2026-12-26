// The one-use modes make a Cycle's trip (#753, ADR 0117). The trip itself is
// tested in trip.test.ts.

import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RecordingStep } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type { ExitCleanup } from "../../define-script";
import { GLOVE } from "./station";
import { type ManualMode, type ModeRun, runSushiMode } from "./sushi-modes";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import {
  boardLook,
  firesLook,
  gloveLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
} from "./testing/sushi-recording";
import type { CycleTrip } from "./trip";

const dir = mkdtempSync(join(tmpdir(), "sushi-mode-trip-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A trip that does this around the mode's work. */
const tripOf =
  (around: (work: () => Promise<void>) => Promise<void>): CycleTrip =>
  (work) =>
    around(work as () => Promise<void>);

/** One Run; `events` has the trip's ends and the input in between. */
const start = (
  mode: ManualMode,
  steps: RecordingStep[],
  spec: SaveSpec | null,
  extra: Partial<ModeRun> = {}
) => {
  const token = extra.token ?? createCancellationToken();
  const replay = createReplayGame(
    recording(steps, spec === null ? [] : [saveRead(dir, spec)]),
    { token }
  );
  const events: string[] = [];
  const cleanups = new Set<ExitCleanup>();
  const result = runSushiMode({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    mode,
    log: () => {},
    now: () => 5_000,
    onExit: (cleanup) => {
      cleanups.add(cleanup);
      return () => cleanups.delete(cleanup);
    },
    noGameStands: async () => void events.push("asked for a game"),
    trip: tripOf(async (work) => {
      events.push("in the town");
      try {
        await work();
      } finally {
        events.push(`leaves after ${replay.input.length} inputs`);
      }
    }),
    ...extra,
  });
  return { result, events, replay, cleanups };
};

const DONE = ["5 4 ."];

test.each(["merge", "wind"] as const)(
  "%s works between the way there and the way back",
  async (mode) => {
    const { result, events } = start(
      mode,
      [{ looks: [...readyLooks(), boardLook(DONE)] }],
      { rows: DONE, highestTierEver: 5, upgrades: { 29: 1 } }
    );
    await result;
    expect(events).toEqual([
      "asked for a game",
      "in the town",
      "leaves after 0 inputs",
    ]);
  }
);

test("upgrade makes it too", async () => {
  const { result, events } = start(
    "upgrade",
    [{ looks: readyLooks() }],
    { rows: DONE, highestTierEver: 5 },
    { buys: [] }
  );
  await result;
  expect(events).toContain("in the town");
});

test("a mode that is refused makes no trip", async () => {
  const { result, events } = start("merge", [], null);
  await result;
  expect(events).toEqual([]);
});

test("why there is no trip is the Run's failure", async () => {
  const { result } = start(
    "merge",
    [],
    { rows: DONE, highestTierEver: 5 },
    { trip: () => Promise.reject(new Error("Research took the character")) }
  );
  await expect(result).rejects.toThrow("Research took the character");
});

test("MOVE mode goes off before the character leaves the town", async () => {
  const board = ["5 . # .", "."];
  const gloveClick = {
    op: "click",
    point: GLOVE,
    options: SUSHI_CLICK_OPTIONS,
  } as const;
  const { result, events, cleanups } = start(
    "park",
    [
      {
        looks: [...readyLooks(), boardLook(board), firesLook()],
        input: gloveClick,
      },
      {
        looks: [gloveLook("on")],
        input: { op: "drag", start: slotPoint(15), end: slotPoint(2) },
      },
      { looks: [gloveLook("on")], input: gloveClick },
      { looks: [gloveLook("off")] },
    ],
    { rows: board, upgrades: { 43: 1, 42: 1 }, highestTierEver: 5 },
    { settings: { letAutoSetFires: false } }
  );
  // The Recording ends after the drag: the mode fails there.
  await expect(result).rejects.toThrow();
  expect(events.at(-1)).toBe("leaves after 3 inputs");
  expect(cleanups.size).toBe(0);
});

test("a stop is a stop to the trip, and sends no more", async () => {
  const seen: unknown[] = [];
  const token = createCancellationToken();
  const { result, replay } = start(
    "merge",
    [{ looks: readyLooks() }],
    { rows: DONE, highestTierEver: 5 },
    {
      token,
      trip: tripOf(async (work) => {
        token.cancel();
        await work().catch((error: unknown) => {
          seen.push(error);
          throw error;
        });
      }),
    }
  );
  await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
  expect(seen[0]).toBeInstanceOf(OperationCancelledError);
  expect(replay.input).toEqual([]);
});
