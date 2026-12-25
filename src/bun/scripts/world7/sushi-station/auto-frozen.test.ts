// Auto on Frozen Frames (#243, ADR 0012, ADR 0016): a Frame that stays
// byte-identical after an action a newer Save shows ends the Cycle with no
// more input and backs off, 1 min doubling to 10 while frozen. A locked or
// disconnected session alone no longer stops a Cycle; on Frozen Frames the
// session state is logged.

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
import { UnfinishedGameStands } from "../../_shared/unfinished-game";
import {
  type AutoMemory,
  COOK_BUTTON,
  COOK_WAIT_MS,
  createAutoMemory,
  runAutoCycle,
} from "./auto";
import { createFrozenState, type FrozenState } from "./frozen";
import { runSushiMode } from "./sushi-modes";
import { VERIFY_TIMEOUT_MS } from "./sushi-modes";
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

/** A Cycle whose Cook wait shows the same Frame twice while a newer Save shows the Cook. */
const frozenCycle = (frozen: FrozenState, memory = createAutoMemory()) =>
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
    frozen,
    memory,
    saveFrom(
      1,
      playing({ rows: ["5 4 ."], fuel: 113, cookTier: 4, receivedAt: 6_000 })
    )
  );

describe("a locked or disconnected session plays on (ADR 0016)", () => {
  test("a Cycle with the session reported locked throughout runs to its end", async () => {
    const { replay, lines, cycle } = await run(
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
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("done");
    expect(lines.map((l) => l.msg).join("\n")).not.toContain("Frozen Frames");
  });
});

/** The frozen Cycle, its Cook's wait on a session the Game reports as `session`. */
const frozenOn = async (session: () => Promise<boolean>) => {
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
  const cycle = await runAutoCycle({
    game: { ...replay.game, sessionLocked: session },
    save: saveFrom(
      1,
      playing({ rows: ["5 4 ."], fuel: 113, cookTier: 4, receivedAt: 6_000 })
    )(replay),
    token,
    settings: noShop,
    overlay: createUpgradeOverlay(),
    memory: createAutoMemory(),
    frozen: createFrozenState(),
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
  });
  return { replay, lines, cycle };
};

describe("the session state in the log on Frozen Frames (#273, ADR 0016)", () => {
  test("a locked or disconnected session is logged", async () => {
    const { replay, lines, cycle } = await frozenOn(async () => true);

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("frozen");
    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-auto: Frozen Frames — the Windows session reports locked or disconnected (for the log: a locked session plays on, ADR 0016)",
    });
  });

  test("an unlocked session is logged as such", async () => {
    const { lines } = await frozenOn(async () => false);

    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-auto: Frozen Frames — the Windows session reports unlocked (for the log: a locked session plays on, ADR 0016)",
    });
  });

  test("a session check that fails changes nothing: the Cycle still ends frozen with its back-off", async () => {
    const { replay, lines, cycle } = await frozenOn(async () => {
      throw new Error("no session");
    });

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("frozen");
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
    expect(lines).toContainEqual({
      level: "info",
      msg: "sushi-auto: Frozen Frames — the Windows session state could not be read: no session",
    });
  });
});

describe("the back-off after Frozen Frames", () => {
  test("the wait doubles while the Frames stay frozen, up to 10 min", async () => {
    const frozen = createFrozenState();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      const { cycle } = await frozenCycle(frozen);
      expect(cycle.summary.result).toBe("frozen");
      waits.push((cycle.nextRunAt - NOW) / MIN);
    }
    expect(waits).toEqual([1, 2, 4, 8, 10, 10]);
  });

  test("the Cycle after drops what Auto remembered; one that does not end frozen starts the wait over", async () => {
    const frozen = createFrozenState();
    await frozenCycle(frozen);
    const memory = createAutoMemory();
    memory.cookTier = { tier: 4, at: 4_000 };
    memory.fuel = { fuel: 30, at: 4_000 };
    // A gate Auto would skip the shop on (#305): the screen may have moved on.
    memory.shopGate = { firstLocked: 18, saveResearch: 40, at: 4_000 };

    // Not frozen this time: the Cycle stops for want of a Save.
    const { lines } = await run(recording([{ looks: [] }]), frozen, memory);

    expect(memory).toEqual(createAutoMemory());
    expect(lines[0]).toEqual({
      level: "info",
      msg: "sushi-auto: the Cycle after Frozen Frames — the Cook tier, fuel and Research gate Auto remembered are dropped; the Board is read and planned afresh",
    });
    const { cycle } = await frozenCycle(frozen);
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
  });
});

describe("a Board wait that times out", () => {
  test("a byte-identical Frame twice and a newer Save that shows the Cook: Frozen Frames, no more input", async () => {
    const { replay, lines, cycle } = await frozenCycle(createFrozenState());

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("frozen");
    expect(cycle.nextRunAt).toBe(NOW + 1 * MIN);
    expect(cycle.work).toEqual({
      kind: "failed",
      why: "Frozen Frames: the Frame stays byte-identical after an action a newer Save shows",
      mayTryAgain: true,
    });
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
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([cook]);
    expect(cycle.summary.result).toBe("done");
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      "sushi-auto: cook — the Cook at r0c1 showed no sushi in 1500 ms: fuel below cost on screen, though the Save and generation counted 165 for a cost of 52, 0 generated since the last fuel read; no more Cooks this Cycle",
    ]);
  });

  test("a drag on a byte-identical Frame and no newer Save: the drag was dropped and Auto sends it again", async () => {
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
      ),
      createFrozenState()
    );

    expect(replay.input).toEqual([drag(1, 0), drag(1, 0), cook]);
    expect(cycle.summary).toMatchObject({ result: "done", merges: 1 });
    // Sent again at once (#244 soak 5): no re-plan, and no Frozen Frames.
    expect(
      lines.map((l) => l.msg).filter((m) => /re-plan|Frozen/.test(m))
    ).toEqual([]);
  });
});

describe("while an unfinished Minehead game stands", () => {
  const games = () => {
    const token = createCancellationToken();
    const replay = createReplayGame(
      recording([], [saveRead(dir, playing({ rows: ["5 4 ."], fuel: 1 }))]),
      { token }
    );
    const lines: string[] = [];
    return {
      replay,
      lines,
      run: {
        game: replay.game,
        save: bindSave(replay.save, token),
        token,
        overlay: createUpgradeOverlay(),
        log: (_: string, msg: string) => lines.push(msg),
        now: () => NOW,
        noGameStands: () => Promise.reject(new UnfinishedGameStands(true)),
      },
    };
  };

  test("a Cycle looks at nothing, sends nothing, and comes back", async () => {
    const { replay, lines, run: deps } = games();
    const cycle = await runAutoCycle({
      ...deps,
      settings: noShop,
      memory: createAutoMemory(),
      frozen: createFrozenState(),
    });
    expect(replay.input).toEqual([]);
    expect(lines.join()).toContain("an unfinished Minehead game stands");
    expect(cycle.summary.result).toBe("failed");
    expect(cycle.nextRunAt).toBeGreaterThan(NOW);
    expect(cycle.work).toEqual({
      kind: "failed",
      why: expect.stringContaining("an unfinished Minehead game stands"),
      mayTryAgain: true,
    });
  });

  test("another mode ends with why", async () => {
    const { replay, run: deps } = games();
    await expect(runSushiMode({ ...deps, mode: "park" })).rejects.toThrow(
      "an unfinished Minehead game stands"
    );
    expect(replay.input).toEqual([]);
  });
});
