// Cook on Frozen Frames (#243, ADR 0016, 0119): a Frame that stays
// byte-identical after an action a newer Save shows ends the Run with no more
// input, and the Run fails. A locked or disconnected session alone does not
// stop a Run; on Frozen Frames the session state is logged.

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
import { FrozenFrames } from "../../_shared/back-off";
import type { ExitCleanup, OnExit } from "../../define-script";
import { VERIFY_TIMEOUT_MS } from "./carry-out";
import {
  type CookMemory,
  COOK_BUTTON,
  COOK_WAIT_MS,
  createCookMemory,
  runCookRound,
} from "./cook";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";
import {
  boardLook,
  firesLook,
  fuelBarLook,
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

const noFires: SushiSettings = {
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
  memory: CookMemory = createCookMemory(),
  saveOf: (replay: Replay) => RunSave = (replay) =>
    bindSave(replay.save, createCancellationToken())
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const ended = await runCookRound({
    game: replay.game,
    save: saveOf(replay),
    token,
    settings: noFires,
    overlay: createUpgradeOverlay(),
    memory,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  }).catch((error: unknown) => error);
  return { replay, lines, ended };
};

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
const VERIFY = VERIFY_TIMEOUT_MS;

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

const b0 = ["5 . ."];

/** A Run whose Cook wait shows the same Frame twice while a newer Save shows the Cook. */
const frozenRun = (memory = createCookMemory()) =>
  run(
    recording(
      [
        {
          looks: [
            ...readyLooks(),
            framed(boardLook(b0), "a1"),
            fuelBarLook(4),
            firesLook(),
          ],
          input: cook,
        },
        { looks: [framed(cookLook(b0, 1, b0), "a1")] },
      ],
      [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
    ),
    memory,
    saveFrom(
      1,
      playing({ rows: ["5 4 ."], fuel: 113, cookTier: 4, receivedAt: 6_000 })
    )
  );

describe("a locked or disconnected session plays on (ADR 0016)", () => {
  test("a Run with the session reported locked throughout runs to its end", async () => {
    const { replay, lines, ended } = await run(
      recording(
        [
          {
            looks: [
              locked(true),
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: cook,
          },
          // The Cook's wait times out with the session still reported locked.
          { looks: [locked(true), cookLook(b0, 1, b0), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      )
    );

    expect(replay.input).toEqual([cook]);
    expect(ended).toMatchObject({ result: "done" });
    expect(lines.map((l) => l.msg).join("\n")).not.toContain("Frozen Frames");
  });
});

/** The frozen Run, its Cook's wait on a session the Game reports as `session`. */
const frozenOn = async (session: () => Promise<boolean>, onExit?: OnExit) => {
  const token = createCancellationToken();
  const replay = createReplayGame(
    recording(
      [
        {
          looks: [
            ...readyLooks(),
            framed(boardLook(b0), "a1"),
            fuelBarLook(4),
            firesLook(),
          ],
          input: cook,
        },
        { looks: [framed(cookLook(b0, 1, b0), "a1")] },
      ],
      [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
    ),
    { token }
  );
  const lines: { level: string; msg: string }[] = [];
  const ended = await runCookRound({
    game: { ...replay.game, sessionLocked: session },
    save: saveFrom(
      1,
      playing({ rows: ["5 4 ."], fuel: 113, cookTier: 4, receivedAt: 6_000 })
    )(replay),
    token,
    settings: noFires,
    overlay: createUpgradeOverlay(),
    memory: createCookMemory(),
    ...(onExit === undefined ? {} : { onExit }),
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  }).catch((error: unknown) => error);
  return { replay, lines, ended };
};

describe("the session state in the log on Frozen Frames (#273, ADR 0016)", () => {
  test("a locked or disconnected session is logged", async () => {
    const { replay, lines, ended } = await frozenOn(async () => true);

    expect(replay.input).toEqual([cook]);
    expect(ended).toBeInstanceOf(FrozenFrames);
    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-cook: Frozen Frames — the Windows session reports locked or disconnected (for the log: a locked session plays on, ADR 0016)",
    });
  });

  test("an unlocked session is logged as such", async () => {
    const { lines } = await frozenOn(async () => false);

    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-cook: Frozen Frames — the Windows session reports unlocked (for the log: a locked session plays on, ADR 0016)",
    });
  });

  test("a session check that fails changes nothing: the Run still ends frozen", async () => {
    const { replay, lines, ended } = await frozenOn(async () => {
      throw new Error("no session");
    });

    expect(replay.input).toEqual([cook]);
    expect(ended).toBeInstanceOf(FrozenFrames);
    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-cook: Frozen Frames — the Windows session state could not be read: no session",
    });
  });
});

describe("what a frozen Run leaves", () => {
  test("the Cook tier and the fuel it remembered are dropped: the next Run reads the screen afresh", async () => {
    const memory = createCookMemory();
    memory.cookTier = { tier: 4, at: 4_000 };
    memory.fuel = { fuel: 165, at: 4_000 };
    memory.pace = 0.98;
    await frozenRun(memory);
    expect(memory).toEqual({ ...createCookMemory(), pace: 0.98 });
  });

  test("its exit cleanups send no input", async () => {
    const cleanups: ExitCleanup[] = [];
    const { replay, lines } = await frozenOn(
      async () => false,
      (cleanup) => {
        cleanups.push(cleanup);
        return () => {};
      }
    );
    for (const cleanup of cleanups) {
      await cleanup(replay.game);
    }
    expect(replay.input).toEqual([cook]);
    expect(
      lines.filter((l) => l.msg.includes("exit cleanup skipped"))
    ).toHaveLength(cleanups.length);
  });
});

describe("a Board wait that times out", () => {
  test("a byte-identical Frame twice and a newer Save that shows the Cook: Frozen Frames, no more input", async () => {
    const { replay, lines, ended } = await frozenRun();

    expect(replay.input).toEqual([cook]);
    expect(ended).toBeInstanceOf(FrozenFrames);
    expect((ended as Error).message).toContain(
      "the Frame stays byte-identical after an action a newer Save shows"
    );
    expect(lines.join()).not.toContain("organize");
  });

  test("a byte-identical Frame twice and no newer Save: the Cook was dropped, the Run goes on as before", async () => {
    const { replay, lines, ended } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              framed(boardLook(b0), "a1"),
              fuelBarLook(4),
              firesLook(),
            ],
            input: cook,
          },
          { looks: [framed(cookLook(b0, 1, b0), "a1"), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ rows: b0, fuel: 165, cookTier: 4 }))]
      )
    );

    expect(replay.input).toEqual([cook]);
    expect(ended).toMatchObject({ result: "done" });
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-cook: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52, 0 generated since the last fuel read; the fuel is counted from 0 at this Cook, and it is tried again if a Cook's fuel comes inside the 1 min floor",
    ]);
  });

  test("a drag on a byte-identical Frame and no newer Save: the drag was dropped and Cook sends it again", async () => {
    const pair = ["4 4 4 4"];
    const merged = ["5 . 4 4"];
    const refilled = ["5 4 4 4"];
    const { replay, lines, ended } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              framed(boardLook(pair), "a1"),
              fuelBarLook(4),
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
      )
    );

    expect(replay.input).toEqual([drag(1, 0), drag(1, 0), cook]);
    expect(ended).toMatchObject({ result: "done", merges: 1 });
    // Sent again at once (#244 soak 5): no re-plan, and no Frozen Frames.
    expect(
      lines.map((l) => l.msg).filter((m) => /re-plan|Frozen/.test(m))
    ).toEqual([]);
  });
});
