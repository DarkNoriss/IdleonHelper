// Auto on Frozen Frames (#243, ADR 0012): a locked session or a Frame that
// stays byte-identical after an action ends the Cycle with no more input and
// backs off, 1 min doubling to 10 while frozen.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { SushiSettings } from "@/types/scripts";
import type { RecordedLook, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { type AutoMemory, createAutoMemory, runAutoCycle } from "./auto";
import { createFrozenState, type FrozenState } from "./frozen";
import { recording, saveRead, type SaveSpec } from "./sushi-recording";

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

const run = async (
  rec: Recording,
  frozen: FrozenState,
  memory: AutoMemory = createAutoMemory()
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const cycle = await runAutoCycle({
    game: replay.game,
    save: bindSave(replay.save, token),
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
