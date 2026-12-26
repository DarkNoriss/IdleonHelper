// The one-use modes make a Cycle's trip (#753, ADR 0117). The trip itself is
// tested in trip.test.ts.

import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { idAt } from "@/shared/sushi/upgrades";
import type { Game } from "../../../game/game";
import { GameError } from "../../../game/protocol";
import type { RecordedInput, RecordingStep } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type { ExitCleanup } from "../../define-script";
import { scrollPoint, upgradeButton } from "./shop";
import { GLOVE } from "./station";
import {
  type ManualMode,
  type ModeRun,
  runSushiMode,
  VERIFY_TIMEOUT_MS,
} from "./sushi-modes";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import {
  bannerLook,
  boardLook,
  firesLook,
  gloveLook,
  gloveWaitLook,
  handleLook,
  lvConfirmLook,
  lvLook,
  readyLooks,
  recording,
  type SaveSpec,
  SUSHI_TAB_POINT,
  saveRead,
  slotPoint,
  tabLook,
  tabWaitLook,
  UPGRADE_TAB_POINT,
  verifyLook,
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
  extra: Partial<ModeRun> = {},
  /** What the Run plays on, instead of the Replay. */
  gameOf: (replay: { game: Game; input: RecordedInput[] }) => Game = ({
    game,
  }) => game
) => {
  const token = extra.token ?? createCancellationToken();
  const replay = createReplayGame(
    recording(steps, spec === null ? [] : [saveRead(dir, spec)]),
    { token }
  );
  const events: string[] = [];
  const cleanups = new Set<ExitCleanup>();
  const result = runSushiMode({
    game: gameOf(replay),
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

const drag = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
});
/** What was sent, each drag without its options. */
const sent = (input: readonly RecordedInput[]): RecordedInput[] =>
  input.map((one) =>
    one.op === "drag" ? { op: "drag", start: one.start, end: one.end } : one
  );
const PAIRS = ["5 5 3 3 ."];
const ONE_LEFT = ["6 . 3 3 ."];
/** Two Merges. */
const MERGES: RecordingStep[] = [
  { looks: [...readyLooks(), boardLook(PAIRS)], input: drag(1, 0) },
  {
    looks: [verifyLook(PAIRS, [1, 0], VERIFY_TIMEOUT_MS, ONE_LEFT)],
    input: drag(3, 2),
  },
  {
    looks: [verifyLook(ONE_LEFT, [3, 2], VERIFY_TIMEOUT_MS, ["6 . 4 . ."])],
  },
];
const PAIRS_SPEC: SaveSpec = { rows: PAIRS, highestTierEver: 5 };

test("merge works between the way there and the way back", async () => {
  const { result, events, replay } = start("merge", MERGES, PAIRS_SPEC);
  await result;
  expect(sent(replay.input)).toEqual([drag(1, 0), drag(3, 2)]);
  expect(events).toEqual([
    "asked for a game",
    "in the town",
    "leaves after 2 inputs",
  ]);
});

test("wind does", async () => {
  const board = ["5 5 4 . ."];
  const { result, events, replay } = start(
    "wind",
    [
      { looks: [...readyLooks(), boardLook(board)], input: drag(0, 1) },
      {
        looks: [
          verifyLook(board, [0, 1, 2, 3], VERIFY_TIMEOUT_MS, [". 6 5 . ."]),
        ],
      },
    ],
    { rows: board, highestTierEver: 20, upgrades: { 29: 1 } }
  );
  await result;
  expect(sent(replay.input)).toEqual([drag(0, 1)]);
  expect(events.at(-1)).toBe("leaves after 1 inputs");
});

test("upgrade does", async () => {
  const click = (point: { x: number; y: number }) =>
    ({ op: "click", point }) as const;
  const COMBO_METER = { position: 12, id: 39 } as const;
  const { result, events } = start(
    "upgrade",
    [
      {
        looks: [...readyLooks(), tabLook("sushi")],
        input: click(UPGRADE_TAB_POINT),
      },
      {
        looks: [tabWaitLook("sushi", "upgrade"), handleLook(0)],
        input: click(scrollPoint(17)),
      },
      {
        looks: [handleLook(17), bannerLook([1])],
        input: click(scrollPoint(12)),
      },
      {
        looks: [handleLook(12), lvLook(0, 11)],
        input: click(upgradeButton(0)),
      },
      {
        looks: [lvConfirmLook(0, 11, 12), tabLook("upgrade")],
        input: click(SUSHI_TAB_POINT),
      },
      { looks: [tabWaitLook("upgrade", "sushi")] },
    ],
    {
      rows: DONE,
      highestTierEver: 5,
      // Combo Meter opens with the rows before it.
      upgrades: Object.fromEntries(
        Array.from({ length: 12 }, (_, p) => [idAt(p), 1]).filter(
          ([id]) => id !== 0
        )
      ),
      research: 40,
      bucks: 1e6,
    },
    { buys: [COMBO_METER], overlay: createUpgradeOverlay(), doubler: null }
  );
  await result;
  expect(events.slice(1)).toEqual(["in the town", "leaves after 5 inputs"]);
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

test("MOVE mode that came on late goes off in the town too, after a mode that ended well", async () => {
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
        looks: [
          gloveLook("off"),
          gloveWaitLook("off", "off"),
          // The cleanup sees it on after all.
          gloveLook("on"),
        ],
        input: gloveClick,
      },
      { looks: [gloveLook("off")] },
    ],
    { rows: board, upgrades: { 42: 1 }, highestTierEver: 8 },
    { settings: { letAutoSetFires: false } }
  );
  await result;
  expect(events.at(-1)).toBe("leaves after 2 inputs");
  expect(cleanups.size).toBe(0);
});

test("a stop in the middle of the work is a stop to the trip, and sends no more", async () => {
  const seen: unknown[] = [];
  const { result, replay } = start(
    "merge",
    MERGES,
    PAIRS_SPEC,
    {
      trip: tripOf((work) =>
        work().catch((error: unknown) => {
          seen.push(error);
          throw error;
        })
      ),
    },
    // The backend's own word for it, on the read after the first drag.
    ({ game, input }) => ({
      ...game,
      readSlots: async (...request) => {
        if (input.length > 0) {
          throw new GameError("cancelled", "the Run was cancelled");
        }
        return game.readSlots(...request);
      },
    })
  );
  await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
  expect(seen[0]).toBeInstanceOf(OperationCancelledError);
  expect(sent(replay.input)).toEqual([drag(1, 0)]);
});
