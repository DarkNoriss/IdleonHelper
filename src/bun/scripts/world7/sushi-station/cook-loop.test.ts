// The Cook Script's loop (ADR 0119): cook, sort, Merge, round after round, and
// Organize at its end or by itself. On the stand-in station, which holds a real
// Board and takes the drags by the game's rules.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { type CookRun, createCookMemory } from "./cook";
import { runCook } from "./cook-loop";
import { runOrganize } from "./organize";
import { stationSim } from "./testing/station-sim";
import { recording, type SaveSpec, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-loop-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const COOK_TIER = 4;
/** Fuel for one Cook of the Cook tier, and less than two. */
const ONE_COOK = 60;
/** Out of order, with one empty Slot. */
const ROW = "1 2 3 4 .";

const station = (row: string, spec: Partial<SaveSpec> = {}) => {
  const token = createCancellationToken();
  const save: SaveSpec = {
    rows: [row],
    cookTier: COOK_TIER,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 29: 1 },
    ...spec,
  };
  const replay = createReplayGame(recording([], [saveRead(dir, save)]), {
    token,
  });
  const sim = stationSim(replay.game, {
    board: parseBoard([row]),
    cookTier: COOK_TIER,
    context: defaultContext(63, {
      wind: (save.upgrades?.[29] ?? 0) > 0,
      comboMeter: false,
    }),
  });
  const lines: string[] = [];
  let t = 5_000;
  const run: CookRun = {
    game: sim.game,
    save: bindSave(replay.save, token),
    token,
    settings: { letScriptPickCookTier: false },
    overlay: createUpgradeOverlay(),
    memory: createCookMemory(),
    log: (_, msg) => lines.push(msg),
    now: () => t,
    wait: async (ms) => {
      t += ms;
    },
  };
  return {
    run,
    token,
    lines,
    inputs: sim.inputs,
    /** The Slots of the row now. */
    row: () =>
      formatBoard(sim.board())[0]!
        .split(" ")
        .slice(0, row.split(" ").length)
        .join(" "),
  };
};

/** The steps a log line starts, in the order they were logged, once in a row. */
const STEPS = ["cook — ", "sort — descending", "plan — ", "organize — "];
const stepsOf = (lines: readonly string[]): string[] =>
  lines
    .map((l) => STEPS.find((s) => l.replace(/^sushi-\w+: /, "").startsWith(s)))
    .filter((s) => s !== undefined)
    .map((s) => s.split(" ")[0]!)
    .filter((s, i, all) => s !== all[i - 1]);

describe("the loop (ADR 0119)", () => {
  test("cook, sort, Merge, and again: round after round while the fuel comes, until it is stopped", async () => {
    // A Cook's fuel comes in about half a minute: there is always a next one.
    const at = station(ROW, {
      fuel: ONE_COOK,
      upgrades: { 43: 1, 6: 3, 29: 1, 11: 2 },
    });
    const done = () =>
      at.lines.filter((l) => l.startsWith("sushi-cook: done in")).length;
    const wait = at.run.wait!;
    const played = runCook({
      ...at.run,
      wait: async (ms) => {
        if (done() >= 3) {
          at.token.cancel();
          throw new OperationCancelledError();
        }
        await wait(ms);
      },
    });
    await expect(played).rejects.toBeInstanceOf(OperationCancelledError);

    expect(stepsOf(at.lines).slice(0, 6)).toEqual([
      "cook",
      "sort",
      "plan",
      "cook",
      "sort",
      "plan",
    ]);
    // A stop sends nothing more, and the log says what that leaves.
    expect(stepsOf(at.lines)).not.toContain("organize");
    expect(at.lines.at(-1)).toMatch(
      /^sushi-cook: stopped after 3 rounds, \d+ Cooks, \d+ Merges — the Board is not organized, as a stop sends no more input: Organize does it$/
    );
  });

  test("nothing more to Cook or Merge: it ends by itself, and organizes the Board last", async () => {
    const at = station(ROW, { fuel: ONE_COOK });
    const total = await runCook(at.run);

    expect(stepsOf(at.lines)).toEqual(["cook", "sort", "plan", "organize"]);
    // The second round found nothing to do, and that ended it.
    expect(total).toEqual({ rounds: 2, cooks: 1, merges: 2 });
    expect(at.inputs.slice(0, 3)).toEqual(["cook", "swap 0>4", "swap 1>3"]);
    expect(at.row()).toBe("5 4 3 . .");
  });

  test("a Board with nothing to Cook or Merge from the start is organized too", async () => {
    const at = station("4 6 5", { fuel: 0 });
    expect(await runCook(at.run)).toEqual({ rounds: 1, cooks: 0, merges: 0 });
    expect(at.inputs.every((i) => i.startsWith("swap"))).toBe(true);
    expect(at.row()).toBe("6 5 4");
  });

  test("Push tier too is sorted before its Merges, with the Wind", async () => {
    const at = station(ROW, { fuel: ONE_COOK });
    await runCook({
      ...at.run,
      settings: { ...at.run.settings, priority: "push-tier" },
    });
    expect(stepsOf(at.lines).slice(0, 3)).toEqual(["cook", "sort", "plan"]);
  });

  test("a failed round fails the Run, and nothing is organized after it", async () => {
    const at = station(ROW, { upgrades: { 6: 3 } });
    await expect(runCook(at.run)).rejects.toThrow(
      "stop — Sushi Tier Vision is not owned"
    );
    expect(at.inputs).toEqual([]);
  });

  test("it buys nothing and uses no Shaker, with the bucks and the Shakers there for it", async () => {
    const at = station(ROW, {
      fuel: ONE_COOK,
      bucks: 1e30,
      research: 200,
      shakers: [5, 5, 5],
      upgrades: { 43: 1, 6: 3, 29: 1, 17: 1, 18: 1, 19: 1 },
    });
    await runCook(at.run);
    // Every input is a Cook or a drag on the Board: no tab, no button.
    expect(at.inputs.filter((i) => i.startsWith("click"))).toEqual([]);
  });
});

describe("Organize by itself (ADR 0119)", () => {
  test("the highest Tiers go on the best Slots; nothing is Cooked or Merged, with a pair and the fuel there for it", async () => {
    const at = station("4 6 4 . 5", { fuel: 160 });
    await runOrganize(at.run);

    expect(new Set(at.inputs.map((i) => i.split(" ")[0]))).toEqual(
      new Set(["swap", "move"])
    );
    expect(at.row()).toBe("6 5 4 4 .");
    expect(at.lines.at(-1)).toBe(
      "sushi-organize: done — the highest sushi sit on the best Slots"
    );
  });

  test("a Board already organized gets no input", async () => {
    const at = station("6 5 4 . .", { fuel: 160 });
    await runOrganize(at.run);
    expect(at.inputs).toEqual([]);
  });

  test("a stop ends it at once", async () => {
    const at = station("4 6 5");
    at.token.cancel();
    await expect(runOrganize(at.run)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect(at.inputs).toEqual([]);
  });
});
