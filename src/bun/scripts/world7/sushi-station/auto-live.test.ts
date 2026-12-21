// The Live Cycle Auto publishes (#278), on the full Cycle's Recording of
// auto.test.ts: every state is seen (send window 0).

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LiveCycle } from "@/shared/sushi/live-cycle";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { SushiSettings } from "@/types/scripts";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  COOK_BUTTON,
  COOK_TIER_SUSHI,
  COOK_WAIT_MS,
  createAutoMemory,
  runAutoCycle,
} from "./auto";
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

const dir = mkdtempSync(join(tmpdir(), "sushi-auto-live-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const MIN = 60_000;
const VERIFY = VERIFY_TIMEOUT_MS;

const click = (point: { x: number; y: number }, times = 1): RecordedInput => ({
  op: "click",
  point,
  options:
    times === 1 ? SUSHI_CLICK_OPTIONS : { ...SUSHI_CLICK_OPTIONS, times },
});
const drag = (from: number, to: number): RecordedInput => ({
  op: "drag",
  start: slotPoint(from),
  end: slotPoint(to),
  options: SUSHI_DRAG_OPTIONS,
});
const cookLook = (
  previous: readonly string[],
  at: number,
  rows: readonly string[]
) => verifyLook(previous, [at], COOK_WAIT_MS, rows, rows === previous);

const playing = (spec: Partial<SaveSpec> & { rows: string[] }): SaveSpec => ({
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 5,
  cookTier: 2,
  ...spec,
});
const noShop: SushiSettings = {
  letAutoBuyUpgrades: false,
  letAutoSetFires: false,
};

/** The full Cycle of auto.test.ts: Cook tier, 2 Cooks, a Burst, a Cook, park. */
const fullCycle = (): Recording => {
  const b0 = ["4 4 . ."];
  const b1 = ["4 4 4 ."];
  const b2 = ["4 4 4 4"];
  const b3 = ["5 . 4 4"];
  const b4 = ["5 4 4 4"];
  return recording(
    [
      {
        looks: [...readyLooks(), boardLook(b0), fuelBarLook(2), firesLook()],
        input: click(COOK_TIER_SUSHI, 2),
      },
      { looks: [fuelBarLook(4)], input: click(COOK_BUTTON) },
      { looks: [cookLook(b0, 2, b1)], input: click(COOK_BUTTON) },
      { looks: [cookLook(b1, 3, b2)], input: drag(1, 0) },
      {
        looks: [verifyLook(b2, [1, 0], VERIFY, b3)],
        input: click(COOK_BUTTON),
      },
      { looks: [cookLook(b3, 1, b4), gloveLook("off")] },
    ],
    [saveRead(dir, playing({ rows: b0, fuel: 160 }))]
  );
};

const playWithSink = async (
  rec: Recording,
  onLog: (msg: string, token: { cancel: () => void }) => void = () => {},
  sent: LiveCycle[] = []
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const cycle = await runAutoCycle({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    settings: noShop,
    overlay: createUpgradeOverlay(),
    memory: createAutoMemory(),
    log: (_level, msg) => onLog(msg, token),
    now: () => NOW,
    live: {
      sessionId: "item-7",
      cycle: 4,
      sendMs: 0,
      publish: (s) => sent.push(s),
    },
  });
  return { sent, cycle, replay };
};

/** The now step(s) of each state, consecutive repeats dropped. */
const nowSteps = (sent: readonly LiveCycle[]): string[] =>
  sent
    .map((s) =>
      s.steps
        .filter((x) => x.state === "now")
        .map((x) => x.kind)
        .join("+")
    )
    .filter((k, i, all) => k !== "" && k !== all[i - 1]);

describe("the Live Cycle of a full Cycle", () => {
  test("publishes the planned steps in the order Auto plays them, then the next Cycle's steps", async () => {
    const { sent, cycle } = await playWithSink(fullCycle());
    expect(sent[0]).toMatchObject({
      sessionId: "item-7",
      cycle: 4,
      startedAt: NOW,
      phase: "running",
      steps: [],
    });
    expect(sent.slice(0, -1).every((s) => s.phase === "running")).toBe(true);
    expect(
      sent.find((s) => s.steps.length > 0)!.steps.map((s) => s.kind)
    ).toEqual(["buy", "cook-tier", "cook", "burst", "park", "sleep"]);
    // The second Burst finds no Merge and the round ends.
    expect(nowSteps(sent)).toEqual([
      "cook-tier",
      "cook",
      "burst",
      "cook",
      "burst",
      "park",
    ]);
    expect(
      Object.fromEntries(sent.at(-1)!.steps.map((s) => [s.kind, s.state]))
    ).toEqual({
      // Off in the settings: the player buys.
      buy: "skipped",
      "cook-tier": "done",
      cook: "done",
      burst: "done",
      park: "done",
      sleep: "skipped",
    });
    const last = sent.at(-1)!;
    expect(last.phase).toBe("between");
    expect(last.counters).toMatchObject({
      cooks: 3,
      merges: 1,
      filled: 4,
      owned: 4,
      fuelAt: null,
    });
    expect(last.end).toMatchObject({
      at: NOW,
      nextCycleAt: NOW + 60 * MIN,
      why: "60 min at most",
    });
    expect(last.end!.steps!.map((s) => s.kind)).toContain("sleep");
    // The last line before the end: the sleep step.
    expect(last.now?.text).toBe(
      "sleep 60 min — the next useful action: 60 min at most"
    );
    expect(cycle.summary.cooks).toBe(3);
  });

  test("counts each Cook as it lands", async () => {
    const { sent } = await playWithSink(fullCycle());
    const cooks = sent.map((s) => s.counters.cooks);
    expect(cooks).toContain(1);
    expect(cooks).toContain(2);
    expect(sent.find((s) => s.counters.merges === 1)!.counters.cooks).toBe(2);
  });

  test("plays exactly the same input as without a sink", async () => {
    const { replay } = await playWithSink(fullCycle());
    expect(replay.input).toEqual([
      click(COOK_TIER_SUSHI, 2),
      click(COOK_BUTTON),
      click(COOK_BUTTON),
      drag(1, 0),
      click(COOK_BUTTON),
    ]);
  });

  test("a Stop mid-Cycle publishes stopped, where it stood", async () => {
    const sent: LiveCycle[] = [];
    const played = playWithSink(
      fullCycle(),
      (msg, token) => {
        if (msg.startsWith("sushi-auto: cook —")) {
          token.cancel();
        }
      },
      sent
    );
    await expect(played).rejects.toThrow("cancelled");
    const last = sent.at(-1)!;
    expect(last.phase).toBe("stopped");
    expect(last.steps.find((s) => s.state === "now")?.kind).toBe("burst");
    expect(last.end).toMatchObject({
      at: NOW,
      nextCycleAt: null,
      why: "Auto was stopped",
    });
    expect(last.counters.cooks).toBe(2);
  });
});
