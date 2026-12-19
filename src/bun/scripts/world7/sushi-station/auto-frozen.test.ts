// Auto on Frozen Frames (#243, ADR 0012): a locked session or a Frame that
// stays byte-identical after an action ends the Cycle with no more input and
// backs off, 1 min doubling to 10 while frozen.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { RawJson } from "@/types/raw-json";
import type { SushiSettings } from "@/types/scripts";
import type {
  RecordedInput,
  RecordedLook,
  Recording,
} from "../../../game/recording";
import { createReplayGame, type Replay } from "../../../game/replay-game";
import { bindSave, type RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { createCancellationToken } from "../../../utils/cancellation-token";
import type { ExitCleanup } from "../../define-script";
import {
  type AutoMemory,
  COOK_BUTTON,
  COOK_WAIT_MS,
  createAutoMemory,
  runAutoCycle,
} from "./auto";
import { createFrozenState, type FrozenState } from "./frozen";
import { SLOT_MOVE_WAIT_MS } from "./slot-layout";
import { GLOVE } from "./station";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";
import {
  boardLook,
  firesLook,
  gloveLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-frozen-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const MIN = 60_000;

const noShop: SushiSettings = {
  letAutoBuyUpgrades: false,
  letAutoSetFires: false,
};

const playing = (spec: Partial<SaveSpec> & { rows: string[] }): SaveSpec => ({
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 5,
  cookTier: 2,
  ...spec,
});

const locked = (on: boolean): RecordedLook => ({
  op: "sessionLocked",
  locked: on,
});

const click = (point: { x: number; y: number }): RecordedInput => ({
  op: "click",
  point,
  options: SUSHI_CLICK_OPTIONS,
});

const drag = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
  options: SUSHI_DRAG_OPTIONS,
});

const run = async (
  rec: Recording,
  frozen: FrozenState,
  memory: AutoMemory = createAutoMemory(),
  saveOf: (replay: Replay) => RunSave = (replay) =>
    bindSave(replay.save, createCancellationToken())
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const cycle = await runAutoCycle({
    game: replay.game,
    save: saveOf(replay),
    token,
    settings: noShop,
    overlay: createUpgradeOverlay(),
    memory,
    frozen,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  });
  return { replay, lines, cycle };
};

describe("a locked session at the start of a Cycle", () => {
  test("no input, one warn line, the next Cycle in 1 min", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [{ looks: [locked(true)] }],
        [saveRead(dir, playing({ rows: ["5 . ."] }))]
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([]);
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
    expect(cycle.summary.result).toBe("frozen");
    expect(lines).toEqual([
      {
        level: "warn",
        msg: expect.stringMatching(
          /^sushi-auto: Cycle frozen in 0 s; .*; next Cycle at \d\d:\d\d — Frozen Frames: the Windows session is locked; no input sent, tried again in 1 min$/
        ),
      },
    ]);
  });

  test("the wait doubles while the Frames stay frozen, up to 10 min", async () => {
    const frozen = createFrozenState();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const { cycle } = await run(
        recording(
          [{ looks: [locked(true)] }],
          [saveRead(dir, playing({ rows: ["5 . ."] }))]
        ),
        frozen
      );
      waits.push((cycle.nextRunAt - NOW) / MIN);
    }
    expect(waits).toEqual([1, 2, 4, 8, 10, 10]);
  });

  test("the first Cycle after drops what Auto remembered and starts the wait over", async () => {
    const frozen = createFrozenState();
    await run(recording([{ looks: [locked(true)] }]), frozen);
    const memory = createAutoMemory();
    memory.cookTier = { tier: 4, at: 4_000 };
    memory.fuel = { fuel: 30, at: 4_000 };

    // Unlocked now; the Cycle then stops for want of a Save.
    const { lines } = await run(recording([{ looks: [] }]), frozen, memory);

    expect(memory).toEqual(createAutoMemory());
    expect(lines[0]).toEqual({
      level: "info",
      msg: "sushi-auto: the Frames are live again after Frozen Frames — the Cook tier and fuel Auto remembered are dropped; the Board is read and planned afresh",
    });
    const { cycle } = await run(recording([{ looks: [locked(true)] }]), frozen);
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
  });
});

/** A readSlots look whose result carries the hash of the Frame it read. */
const framed = (look: RecordedLook, frame: string): RecordedLook =>
  look.op === "readSlots"
    ? { ...look, result: { ...look.result, frame } }
    : look;

/** The read after a Cook: waits on the first empty Slot `at` to show a sushi. */
const cookLook = (
  previous: readonly string[],
  at: number,
  rows: readonly string[]
) => verifyLook(previous, [at], COOK_WAIT_MS, rows, rows === previous);

/** A merge's first verify read waits 1 250 + 1 500 ms with no lifts. */
const VERIFY = 2750;

const cook = click(COOK_BUTTON);

/** The Save the test hands the Cycle from Replay step `from` on, instead of the recorded one. */
const saveFrom = (from: number, spec: SaveSpec) => {
  const read = saveRead(dir, spec);
  const snapshot: SaveSnapshot = {
    save: JSON.parse(readFileSync(read.answer!.file, "utf8")) as RawJson,
    lastUpdated: null,
    receivedAt: read.answer!.receivedAt,
    fromCache: false,
  };
  return (replay: Replay): RunSave => {
    const inner = bindSave(replay.save, createCancellationToken());
    return {
      ...inner,
      latest: () => (replay.step() >= from ? snapshot : inner.latest()),
    };
  };
};

describe("a Board wait that times out", () => {
  const b0 = ["5 . ."];

  test("a locked session: no more input after the Cook, the next Cycle in 1 min", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [locked(false), ...readyLooks(), boardLook(b0), firesLook()],
            input: cook,
          },
          { looks: [cookLook(b0, 1, b0), locked(true)] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("frozen");
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
    expect(lines.filter((l) => l.level === "warn")).toEqual([
      {
        level: "warn",
        msg: expect.stringMatching(
          /; next Cycle at \d\d:\d\d — Frozen Frames: the Windows session is locked; no input sent, tried again in 1 min$/
        ),
      },
    ]);
  });

  test("a byte-identical Frame twice and a newer Save that shows the Cook: Frozen Frames, no more input", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), framed(boardLook(b0), "a1"), firesLook()],
            input: cook,
          },
          { looks: [framed(cookLook(b0, 1, b0), "a1")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      createFrozenState(),
      createAutoMemory(),
      saveFrom(
        1,
        playing({ rows: ["5 4 ."], fuel: 113, cookTier: 4, receivedAt: 6_000 })
      )
    );

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("frozen");
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      expect.stringMatching(
        /— Frozen Frames: the Frame stays byte-identical after an action a newer Save shows; no input sent, tried again in 1 min$/
      ),
    ]);
  });

  test("a byte-identical Frame twice and no newer Save: the Cook was dropped, the Cycle goes on as before", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [...readyLooks(), framed(boardLook(b0), "a1"), firesLook()],
            input: cook,
          },
          { looks: [framed(cookLook(b0, 1, b0), "a1"), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("done");
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52; no more Cooks this Cycle",
    ]);
  });

  test("a drag on a byte-identical Frame and no newer Save: the drag was dropped and Auto replans", async () => {
    const pair = ["4 4 4 4"];
    const merged = ["5 . 4 4"];
    const refilled = ["5 4 4 4"];
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              framed(boardLook(pair), "a1"),
              firesLook(),
            ],
            input: drag(1, 0),
          },
          {
            looks: [framed(verifyLook(pair, [1, 0], VERIFY, pair, true), "a1")],
            input: drag(1, 0),
          },
          {
            looks: [framed(verifyLook(pair, [1, 0], VERIFY, merged), "b2")],
            input: cook,
          },
          { looks: [cookLook(merged, 1, refilled), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: pair, fuel: 60, cookTier: 4 }))]
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([drag(1, 0), drag(1, 0), cook]);
    expect(cycle.summary).toMatchObject({ result: "done", merges: 1 });
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: re-plan — step 1 of 1 (merge r0c1 onto r0c0): nothing on the Board changed, the drag was not taken"
    );
  });
});

describe("Frozen Frames during Slot moves", () => {
  test("the Cycle ends frozen with MOVE on: the exit cleanup sends no input, though the session is unlocked again by then", async () => {
    const b0 = ["5 . # .", "."];
    const token = createCancellationToken();
    const replay = createReplayGame(
      recording(
        [
          {
            looks: [locked(false), ...readyLooks(), boardLook(b0), firesLook()],
            input: click(GLOVE),
          },
          { looks: [gloveLook("on")], input: drag(15, 2) },
          {
            looks: [
              verifyLook(b0, [15, 2], SLOT_MOVE_WAIT_MS, b0, true),
              // The wait's session check, then the cleanup's: unlocked again.
              locked(true),
              locked(false),
              gloveLook("on"),
            ],
          },
        ],
        [
          saveRead(
            dir,
            playing({ rows: b0, cookTier: 4, upgrades: { 43: 1, 6: 3, 42: 1 } })
          ),
        ]
      ),
      { token }
    );
    const cleanups = new Set<ExitCleanup>();
    const cycle = await runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: noShop,
      overlay: createUpgradeOverlay(),
      memory: createAutoMemory(),
      frozen: createFrozenState(),
      log: () => {},
      now: () => NOW,
      onExit: (cleanup) => {
        cleanups.add(cleanup);
        return () => cleanups.delete(cleanup);
      },
    });
    // What the engine does when the Run ends.
    for (const cleanup of cleanups) {
      await cleanup(replay.cleanup);
    }

    expect(cycle.summary.result).toBe("frozen");
    expect(replay.input).toEqual([click(GLOVE), drag(15, 2)]);
  });
});
