// The Cook Script's loop (ADR 0119): cook, sort, Merge, round after round, and
// Organize at its end or by itself. On the stand-in station, which holds a real
// Board and takes the drags by the game's rules.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, formatBoard, parseBoard } from "@/shared/sushi/board";
import { fuelCost } from "@/shared/sushi/optimizer";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { SushiSettings } from "@/types/scripts";
import type { Game } from "../../../game/game";
import type { RecordedLook } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import type { ExitCleanup } from "../../define-script";
import { type CookRun, createCookMemory } from "./cook";
import { LOST_PRESS_ROUNDS_LIMIT, runCook } from "./cook-loop";
import { runOrganize } from "./organize";
import { type StationSimSpec, stationSim } from "./testing/station-sim";
import {
  gloveLook,
  recording,
  type SaveSpec,
  saveRead,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-loop-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const COOK_TIER = 4;
/** Fuel for one Cook of the Cook tier, and less than two. */
const ONE_COOK = 60;
/** Out of order, with one empty Slot. */
const ROW = "1 2 3 4 .";

const gloveOn = gloveLook("on") as Extract<RecordedLook, { op: "readSlots" }>;

const station = (
  row: string,
  spec: Partial<SaveSpec> = {},
  takesDrag?: (n: number) => boolean,
  simSpec: Partial<StationSimSpec> = {}
) => {
  const token = createCancellationToken();
  /** A Board of more than one row has a "/" between them. */
  const rows = row.split(" / ");
  const save: SaveSpec = {
    rows,
    cookTier: COOK_TIER,
    highestTierEver: 63,
    upgrades: { 43: 1, 6: 3, 29: 1 },
    ...spec,
  };
  const replay = createReplayGame(recording([], [saveRead(dir, save)]), {
    token,
  });
  const sim = stationSim(replay.game, {
    board: parseBoard(rows),
    cookTier: save.cookTier ?? COOK_TIER,
    ...(takesDrag === undefined ? {} : { takesDrag }),
    ...simSpec,
    context: defaultContext(63, {
      wind: (save.upgrades?.[29] ?? 0) > 0,
      comboMeter: (save.upgrades?.[39] ?? 0) > 0,
    }),
  });
  const lines: string[] = [];
  /** The waits for fuel, ms. */
  const waits: number[] = [];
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
      waits.push(ms);
      t += ms;
    },
  };
  return {
    run,
    token,
    lines,
    waits,
    /** The glove as read while MOVE is on. */
    moveOn: async () => gloveOn.result,
    inputs: sim.inputs,
    /** The Slots of the row now. */
    row: () =>
      formatBoard(sim.board())[0]!
        .split(" ")
        .slice(0, row.split(" ").length)
        .join(" "),
  };
};

/** Two empty Slots, so a Board that waits for no fuel ends with one. */
const LONG_ROW = "1 2 3 4 . .";
/** Two sushi of one Tier in a row of the Board. */
const PAIR = /\b(\d+)\b.*\b\1\b/;

/** Plays until `rounds` rounds are done and the next one waits for fuel. */
const stopAfterRounds = (
  at: ReturnType<typeof station>,
  rounds: number,
  settings: SushiSettings = {}
) =>
  runCook({
    ...at.run,
    settings: { ...at.run.settings, ...settings },
    wait: async (ms) => {
      const done = at.lines.filter((l) =>
        /^sushi-cook: (done|refused) in/.test(l)
      ).length;
      if (done >= rounds) {
        at.token.cancel();
        throw new OperationCancelledError();
      }
      await at.run.wait!(ms);
    },
  });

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
    const played = stopAfterRounds(at, 3);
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
      /^sushi-cook: stopped in round 4, after \d+ Cooks, \d+ Merges — the Board is not organized, as a stop sends no more input: Organize does it$/
    );
  });

  test("nothing more to Cook or Merge: it ends by itself, and organizes the Board last", async () => {
    const at = station(ROW, { fuel: ONE_COOK });
    const total = await runCook(at.run);

    expect(stepsOf(at.lines)).toEqual(["cook", "sort", "plan", "organize"]);
    // The second round found nothing to do, and that ended it.
    expect(total).toEqual({ rounds: 2, cooks: 1, merges: 1 });
    expect(at.inputs.slice(0, 3)).toEqual(["cook", "swap 0>4", "swap 1>3"]);
    expect(at.row()).toBe("5 4 3 2 .");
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

  // PR 823's read: these ended after two rounds with the fuel still coming.
  test.each([
    ["Push tier", LONG_ROW, { 29: 1 }, { priority: "push-tier" }],
    ["no Heat of the East Wind", LONG_ROW, {}, {}],
    // Lower Tiers than a Cook's would fill this Board: nothing Merges them.
    [
      "Combo record without Combo Meter",
      "5 4 . . . .",
      {},
      { priority: "combo-record" },
    ],
    [
      "the same with the Wind",
      "5 4 . . . .",
      { 29: 1 },
      { priority: "combo-record" },
    ],
  ] as const)(
    "%s: it waits for the next Cook's fuel too, and goes on for many rounds",
    async (_, row, owned, settings) => {
      const at = station(row, {
        fuel: ONE_COOK,
        upgrades: { 43: 1, 6: 3, 11: 2, ...owned },
      });
      const played = stopAfterRounds(at, 6, settings);
      await expect(played).rejects.toBeInstanceOf(OperationCancelledError);
      expect(at.waits.length).toBeGreaterThan(3);
      expect(at.inputs.filter((i) => i === "cook").length).toBeGreaterThan(4);
      expect(
        at.inputs.filter((i) => i.startsWith("merge")).length
      ).toBeGreaterThan(3);
    }
  );

  test("'Limit time on the Game window' on: it does not wait for more fuel, and ends", async () => {
    const at = station(LONG_ROW, {
      fuel: ONE_COOK,
      upgrades: { 43: 1, 6: 3, 29: 1, 11: 2 },
    });
    await runCook({
      ...at.run,
      settings: { ...at.run.settings, limitGameWindow: true },
    });
    expect(at.waits).toEqual([]);
    // Its one Cook leaves a Slot empty: the pairs are kept for the next Run.
    expect(at.row()).toBe("4 4 3 2 1 .");
    expect(at.lines).toContain(
      "sushi-cook: nothing more to Cook — 2 rounds, 1 Cook, 0 Merges; 1 pair is kept for a Burst on a fuller Board"
    );
  });

  test.each([
    ["a full Board, the Wind", "5 3 3 2 1 1", { 29: 1 }, {}],
    [
      "a full Board, Push tier",
      "5 3 3 2 1 1",
      { 29: 1 },
      { priority: "push-tier" },
    ],
    ["no Heat of the East Wind", "5 3 3 2 1 1 .", {}, {}],
    [
      "Combo record without Combo Meter",
      "5 3 3 2 1 1 .",
      {},
      { priority: "combo-record" },
    ],
  ] as const)(
    "%s: no end with a pair the Board can still Merge",
    async (_, row, owned, settings) => {
      // No fuel comes: a Slot freed now is worth nothing to the planner.
      const at = station(row, {
        fuel: 0,
        upgrades: { 43: 1, 6: 3, ...owned },
      });
      await runCook({
        ...at.run,
        settings: { ...at.run.settings, ...settings },
      });
      expect(at.inputs).not.toContain("cook");
      expect(at.row()).not.toMatch(PAIR);
      expect(at.lines.at(-1)).toMatch(/^sushi-organize: done/);
    }
  );

  test("a pair above the Tier limit is merged too", async () => {
    const at = station("63 63 5 .", { fuel: 0 });
    await runCook(at.run);
    expect(at.row()).not.toMatch(PAIR);
  });

  test("a pair of the Top Tier is left: its Merge would lose a sushi", async () => {
    const at = station("64 64 5", { fuel: 0 });
    await runCook(at.run);
    expect(at.row()).toBe("64 64 5");
  });

  test("a stop in the middle of a round counts what the round did", async () => {
    const at = station("5 4 4 4 4 .", { fuel: ONE_COOK });
    const played = runCook({
      ...at.run,
      game: {
        ...at.run.game,
        drag: async (...args) => {
          // The first Merge, and then the stop.
          if (at.inputs.some((i) => i.startsWith("merge"))) {
            at.token.cancel();
            throw new OperationCancelledError();
          }
          await at.run.game.drag(...args);
        },
      },
    });
    await expect(played).rejects.toBeInstanceOf(OperationCancelledError);
    expect(at.lines.at(-1)).toMatch(
      /^sushi-cook: stopped in round 1, after 1 Cook, 1 Merge — the Board is not organized/
    );
  });

  test("a stop while the Board is organized says so: a part of it may be done", async () => {
    const at = station("4 6 5", { fuel: 0 });
    const played = runCook({
      ...at.run,
      game: {
        ...at.run.game,
        drag: async () => {
          at.token.cancel();
          throw new OperationCancelledError();
        },
      },
    });
    await expect(played).rejects.toBeInstanceOf(OperationCancelledError);
    expect(at.lines.at(-1)).toBe(
      "sushi-cook: stopped while the Board was organized, after 1 round, 0 Cooks, 0 Merges — it may be organized in part, as a stop sends no more input: Organize does the rest"
    );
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

describe("the highest pair first, and no sweep without fodder (ADR 0121)", () => {
  /** The Tiers each Merge joins, in the order sent, on a row already sorted. */
  const merges = (at: ReturnType<typeof station>): string[] =>
    at.inputs.filter((i) => i.startsWith("merge"));
  /** The Cook bonus (7) makes the Cook band Tier 4 and 5. */
  const WITH_METER = { 43: 1, 6: 3, 7: 1, 29: 1, 39: 1 };

  test.each([
    ["Priority Auto", {}],
    ["the Combo record Priority", { priority: "combo-record" }],
    ["Push tier", { priority: "push-tier" }],
  ] as const)(
    "%s: the Burst opens with the highest pair, and goes on with the pair that makes",
    async (_, settings) => {
      // The planner would open with the 4s, or lift the 5 first.
      const at = station("8 7 6 6 5 4 4", { fuel: 0, upgrades: WITH_METER });
      await runCook({
        ...at.run,
        settings: { ...at.run.settings, ...settings },
      });
      // 6 + 6 makes a 7, 7 + 7 an 8, 8 + 8 a 9.
      expect(merges(at).slice(0, 3)).toEqual([
        "merge 2>3",
        "merge 1>3",
        "merge 0>3",
      ]);
    }
  );

  test("a lost drag does not change the order: the Merge is planned again from the Board as read", async () => {
    const at = station(
      "8 7 6 6 5 4 4",
      { fuel: 0, upgrades: WITH_METER },
      (n) => n > 3
    );
    await runCook(at.run);
    expect(merges(at).slice(0, 3)).toEqual([
      "merge 2>3",
      "merge 1>3",
      "merge 0>3",
    ]);
  });

  const PRIORITIES = [
    ["Priority Auto", {}],
    ["Push tier", { priority: "push-tier" }],
    ["a refused Priority", { priority: "combo-record" }],
  ] as const;

  test.each(PRIORITIES)(
    "%s: no fodder, a Slot empty and no fuel: the pairs the Wind could chain from are kept, one above the Tier limit is merged",
    async (_, settings) => {
      // The 63s are Stranded sushi: their Merge spends no sweep.
      const at = station("9 7 8 8 7 63 63 .", { fuel: 0 });
      const total = await runCook({
        ...at.run,
        settings: { ...at.run.settings, ...settings },
      });
      expect(total).toEqual({ rounds: 2, cooks: 0, merges: 1 });
      expect(merges(at)).toEqual(["merge 6>5"]);
      expect(stepsOf(at.lines)).not.toContain("sort");
      expect(at.lines.join("\n")).toContain(
        "no Burst yet — the Board has 2 empty Slots"
      );
      expect(at.lines).toContain(
        "sushi-cook: nothing more to Cook — 2 rounds, 0 Cooks, 1 Merge; 2 pairs are kept for a Burst on a fuller Board"
      );
    }
  );

  test.each(PRIORITIES)(
    "%s: a full Board of pairs with no fodder merges to free a Slot, and Cooks go on",
    async (_, settings) => {
      const at = station("9 8 8 7 7 6 6", { fuel: 400 });
      const total = await runCook({
        ...at.run,
        settings: { ...at.run.settings, ...settings },
      });
      expect(merges(at)[0]).toBe("merge 1>2");
      // Until the Board is one staircase, with no pair left to Merge.
      expect(total.cooks).toBe(3);
      expect(at.row()).toBe("10 9 8 7 6 5 4");
    }
  );

  test.each(PRIORITIES)(
    "%s: a full Board with pairs above the Tier limit merges those first, and Cooks into their Slots",
    async (_, settings) => {
      const at = station("63 63 62 62 9 8 7", { fuel: 200 });
      const total = await runCook({
        ...at.run,
        settings: { ...at.run.settings, ...settings },
      });
      expect(at.row()).toMatch(/\b64\b/);
      expect(merges(at).slice(0, 2)).toEqual(["merge 3>2", "merge 1>0"]);
      expect(total.cooks).toBeGreaterThanOrEqual(3);
    }
  );

  test("Push tier merges the pair above the Tier limit before any Burst, while the fuel comes", async () => {
    const at = station("63 63 9 8 4 4 . .", {
      fuel: ONE_COOK,
      upgrades: { 43: 1, 6: 3, 29: 1, 11: 2 },
    });
    const played = stopAfterRounds(at, 2, { priority: "push-tier" });
    await expect(played).rejects.toBeInstanceOf(OperationCancelledError);
    expect(merges(at)[0]).toBe("merge 1>0");
    expect(at.row()).toMatch(/\b64\b/);
  });

  test("one Cook and many empty Slots, with no more fuel: no Burst, though that Cook is fodder", async () => {
    const at = station("12 11 10 9 8 7 6 6 6 . . . . . .", {
      fuel: ONE_COOK,
    });
    const total = await runCook(at.run);
    expect(total).toEqual({ rounds: 2, cooks: 1, merges: 0 });
    expect(at.lines.join("\n")).toMatch(
      /no Burst yet — the Board has 5 empty Slots, and a Burst on it now is worth \d+ % of one on the full Board/
    );
  });

  test("the fuel is out with one Slot left of a Board of fodder: the Burst is worth it, and is played", async () => {
    const at = station("9 8 7 6 6 5 5 4 4 4 .", { fuel: 0 });
    const total = await runCook(at.run);
    expect(total.merges).toBeGreaterThan(2);
  });

  test("a refused Priority merges the highest pair first too", async () => {
    const at = station("8 7 6 6 5 4 4", {
      fuel: 0,
      upgrades: { 43: 1, 6: 3, 7: 1, 29: 1 },
    });
    await runCook({
      ...at.run,
      settings: { ...at.run.settings, priority: "combo-record" },
    });
    expect(merges(at).slice(0, 3)).toEqual([
      "merge 2>3",
      "merge 1>3",
      "merge 0>3",
    ]);
  });

  test("fodder goes as high as the Cook bonus: up to the Cook tier without one, two Tiers over it past 100 %", async () => {
    const lastLine = async (level: number) => {
      const at = station("9 8 8 7 6 5", {
        fuel: 0,
        upgrades: { 43: 1, 6: 3, 29: 1, 7: level },
      });
      await runCook(at.run);
      return at.lines.join("\n");
    };
    expect(await lastLine(0)).toContain("Cook band (Tier 4)");
    expect(await lastLine(60)).toContain("Cook band (Tier 5)");
    expect(await lastLine(200)).toContain("Cook band (Tier 6)");
  });

  test("the Burst stops when a Merge lifts the last fodder: the pairs left are kept", async () => {
    // 8 + 8 makes a second 9 and lifts the 7, the 6 and the 5, the last fodder.
    const at = station("9 8 8 7 6 5", {
      fuel: 0,
      upgrades: { 43: 1, 6: 3, 29: 1, 7: 1 },
    });
    const total = await runCook(at.run);
    expect(merges(at)).toEqual(["merge 1>2"]);
    expect(total.merges).toBe(1);
    expect(at.lines.join("\n")).toContain("no fodder is left");
    expect(at.lines.join("\n")).toContain("; 1 pair is kept");
  });

  test("no fodder yet, and a Cook's fuel comes: it waits for it, Cooks, and merges then", async () => {
    const at = station("9 8 8 7 7 .", {
      fuel: 0,
      upgrades: { 43: 1, 6: 3, 29: 1, 11: 2 },
    });
    const played = stopAfterRounds(at, 1);
    await expect(played).rejects.toBeInstanceOf(OperationCancelledError);
    expect(at.waits.length).toBeGreaterThan(0);
    expect(at.inputs[0]).toBe("cook");
    expect(merges(at)[0]).toBe("merge 1>2");
  });

  test("without the Wind there is no sweep to waste: the pairs are merged with no fodder too", async () => {
    const at = station("9 8 8 7 7 .", { fuel: 0, upgrades: { 43: 1, 6: 3 } });
    await runCook(at.run);
    expect(at.row()).not.toMatch(PAIR);
  });
});

describe("lost presses of the Cook button do not end the loop (ADR 0119, 0121)", () => {
  /** 20 Slots, 10 of them empty, with 3 pairs and no fodder. */
  const HALF = "12 11 10 9 8 8 7 7 6 6 . . . . . / . . . . .";
  /** The Wind, and a bank that pays every Cook. */
  const RICH = { 43: 1, 6: 3, 29: 1, 4: 100, 5: 300 };
  const FUEL = 60 * fuelCost(COOK_TIER);
  const lossy = (
    takesCook: (n: number) => boolean,
    { readsFuel = true, spec = {} as Partial<SaveSpec> } = {}
  ) =>
    station(HALF, { fuel: FUEL, upgrades: RICH, ...spec }, undefined, {
      takesCook,
      ...(readsFuel ? { fuelCooks: 60, fuelCost: fuelCost(COOK_TIER) } : {}),
    });
  const endLine = (at: ReturnType<typeof station>) =>
    at.lines.findLast((l) => l.startsWith("sushi-cook: nothing more to"));

  test.each([
    ["the fuel line reads", 3, true, RICH, {}],
    [
      "the fuel line does not read, and fuel comes",
      2,
      false,
      { ...RICH, 11: 2 },
      {},
    ],
    ["the fuel line does not read, and it comes slowly", 1, false, RICH, {}],
    ["the Limited mode", 3, true, RICH, { limitGameWindow: true }],
    [
      "the Limited mode, and the fuel line does not read",
      1,
      false,
      RICH,
      { limitGameWindow: true },
    ],
  ] as const)(
    "%s: the first presses of the Run are lost, and the next round Cooks the Board full",
    async (_, lost, readsFuel, upgrades, settings) => {
      const at = lossy((n) => n > lost, { readsFuel, spec: { upgrades } });
      const done = stopAfterRounds(at, 3, settings).catch(() => undefined);
      await done;
      expect(at.inputs.slice(0, lost + 1)).toEqual([
        ...Array(lost).fill("lost cook"),
        "cook",
      ]);
      expect(at.inputs.filter((i) => i === "cook").length).toBeGreaterThan(9);
      expect(at.inputs.some((i) => i.startsWith("merge"))).toBe(true);
    }
  );

  test("a burst of lost presses in a later round does not end it either", async () => {
    const lastBefore = 14;
    const played = async (takes: (n: number) => boolean) => {
      const at = lossy(takes);
      const total = await runCook(at.run);
      return { at, total };
    };
    const clean = await played(() => true);
    const { at, total } = await played((n) => n < lastBefore || n > 20);
    expect(clean.total.cooks).toBeGreaterThan(20);
    expect(at.inputs.filter((i) => i === "lost cook").length).toBe(7);
    expect(total.cooks).toBeGreaterThanOrEqual(clean.total.cooks - 1);
  });

  test("no press is ever taken: it ends after a limit of such rounds, and names the presses, not the Board", async () => {
    const at = lossy(() => false);
    const total = await runCook(at.run);
    expect(total).toEqual({
      rounds: LOST_PRESS_ROUNDS_LIMIT,
      cooks: 0,
      merges: 0,
    });
    expect(at.inputs.filter((i) => i === "lost cook").length).toBe(
      3 * LOST_PRESS_ROUNDS_LIMIT
    );
    expect(endLine(at)).toBeUndefined();
    expect(at.lines).toContain(
      `sushi-cook: stop — the game took none of the last ${3 * LOST_PRESS_ROUNDS_LIMIT} presses of the Cook button, ${LOST_PRESS_ROUNDS_LIMIT} rounds in a row, though Slots are empty and the fuel counted pays for a Cook — ${LOST_PRESS_ROUNDS_LIMIT} rounds, 0 Cooks, 0 Merges; 3 pairs are kept`
    );
    expect(at.lines.join("\n")).not.toContain("a Burst on it now is worth");
  });

  test.each([
    ["the Wind", { ...RICH }],
    ["no Wind", { ...RICH, 29: 0 }],
  ])("%s, and no pair on the Board: it goes on too", async (_, upgrades) => {
    const at = station("9 8 7 . .", { fuel: FUEL, upgrades }, undefined, {
      takesCook: (n) => n > 3,
      fuelCooks: 60,
      fuelCost: fuelCost(COOK_TIER),
    });
    expect((await runCook(at.run)).cooks).toBeGreaterThan(1);
  });

  test("the fuel on screen is short: that is no lost press, and it ends at once", async () => {
    const at = station(HALF, { fuel: FUEL, upgrades: RICH }, undefined, {
      fuelCooks: 0.5,
      fuelCost: fuelCost(COOK_TIER),
    });
    expect((await runCook(at.run)).rounds).toBe(1);
    expect(endLine(at)).toContain("3 pairs are kept");
  });
});

describe("a Cook that can never be paid (ADR 0121)", () => {
  /** The Cook tier set by hand: it costs more than the fuel cap. */
  const UNPAID = 14;
  const at = (row: string) =>
    station(row, {
      fuel: 100,
      cookTier: UNPAID,
      upgrades: { 43: 1, 6: 3, 29: 1, 11: 2 },
    });

  test("the Burst starts with Slots empty: no Cook comes to wait for", async () => {
    const poor = at("20 19 18 17 16 15 15 14 13 13 . . . . . / . . . . .");
    const total = await runCook(poor.run);
    expect(total.cooks).toBe(0);
    expect(total.merges).toBeGreaterThan(1);
    expect(total.rounds).toBeLessThan(4);
  });

  test("with no fodder the pairs are kept, and the end line does not promise Cooks", async () => {
    const poor = at("20 19 18 18 17 17 . . . .");
    expect(await runCook(poor.run)).toMatchObject({ cooks: 0, merges: 0 });
    expect(poor.lines).toContain(
      "sushi-cook: nothing more to Cook — 1 round, 0 Cooks, 0 Merges; 2 pairs are kept, as no fodder is left, and no Cook of this Cook tier can ever be paid: set a lower one"
    );
  });
});

describe("a Board that is one full staircase (ADR 0121)", () => {
  test("the end line says so, and that a Slot is to be bought", async () => {
    const full = station("9 8 7 6 5 #", { fuel: 200 });
    await runCook(full.run);
    expect(full.lines).toContain(
      "sushi-cook: nothing more to Cook or Merge — 1 round, 0 Cooks, 0 Merges; the Board is one full staircase with no pair to Merge, so no Slot can be freed for a Cook: buy a Slot to go on"
    );
  });

  test("a Board with a Slot empty is not said to be full", async () => {
    const roomy = station("9 8 7 6 5 . #", { fuel: 0 });
    await runCook(roomy.run);
    expect(roomy.lines.join("\n")).not.toContain("full staircase");
  });
});

describe("Frozen Frames in a later round, or while the Board is organized", () => {
  /** A Run whose first glove click never turns MOVE on: the round leaves an
   *  exit cleanup that would click the glove. Then the Game freezes. */
  const freezes = async (
    row: string,
    isTime: (lines: readonly string[]) => boolean
  ) => {
    // Movement Mittens (id 42) owned, and a Slot out of its band.
    const at = station(row, {
      fuel: ONE_COOK,
      upgrades: { 43: 1, 6: 3, 29: 1, 27: 1, 42: 1 },
    });
    const left = new Set<ExitCleanup>();
    const ended = await runCook({
      ...at.run,
      settings: { ...at.run.settings, letAutoSetFires: false },
      onExit: (cleanup) => {
        left.add(cleanup);
        return () => left.delete(cleanup);
      },
      game: {
        ...at.run.game,
        look: async (...args: Parameters<Game["look"]>) => {
          if (isTime(at.lines)) {
            throw new FrozenFrames("the Frame stays the same");
          }
          return at.run.game.look(...args);
        },
      } as Game,
    }).catch((error: unknown) => error);
    const cleanups = [...left];
    const inputs: string[] = [];
    for (const cleanup of cleanups) {
      await cleanup({
        click: async () => {
          inputs.push("click");
        },
        // MOVE shows on: the glove came on late.
        readSlots: at.moveOn,
      } as unknown as Game);
    }
    return { at, ended, inputs, cleanups };
  };
  const roundIsDone = (lines: readonly string[]) =>
    lines.some((l) => l.startsWith("sushi-cook: done in"));

  test("round 1 leaves a cleanup, round 2 freezes: no input after it", async () => {
    const { at, ended, inputs } = await freezes("7h . 5 4 .h", roundIsDone);
    expect(at.lines.join("\n")).toContain("MOVE mode did not turn on");
    expect(ended).toBeInstanceOf(FrozenFrames);
    expect(inputs).toEqual([]);
  });

  test("the Organize at the end freezes: no input after it", async () => {
    const { at, ended, inputs } = await freezes("7h . 5 4 .h", (lines) =>
      lines.some((l) => l.includes("nothing more to Cook"))
    );
    expect(at.lines.join("\n")).toContain("MOVE mode did not turn on");
    expect(ended).toBeInstanceOf(FrozenFrames);
    expect(inputs).toEqual([]);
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
