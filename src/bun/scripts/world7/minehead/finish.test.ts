// The `finish` mode from the first look to the closed screen, on a game that
// plays by the rules module (#568).

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PlayedGame, replayTurn } from "@/shared/minehead/played-game";
import {
  accountWith,
  LIVE,
  LIVE_BASE_DAMAGE,
} from "@/shared/minehead/testing/kits";
import type {
  MineheadMeasured,
  MineheadState,
  MineheadTriesSeen,
} from "@/types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { finishGame, type FinishDeps } from "./finish";
import { createMineheadMemory, NOTHING_KEPT } from "./minehead-memory";
import { createStateStore } from "./state-store";
import { createMineheadSim, type SimOptions } from "./testing/minehead-sim";

const GRID = { columns: 7, rows: 4 };

const setUp = (
  given: Partial<SimOptions> = {},
  account: Partial<ReturnType<typeof accountOf>> | string = {}
) => {
  const sim = createMineheadSim({
    kit: LIVE,
    grid: GRID,
    baseDamage: LIVE_BASE_DAMAGE,
    ...given,
  });
  const logs: string[] = [];
  const frames: string[] = [];
  const tries: number[] = [];
  const kept: PlayedGame[] = [];
  const states: MineheadState[] = [];
  let workers = 0;
  const memory = createMineheadMemory((state) => states.push(state), {
    read: () => NOTHING_KEPT,
    write: () => {},
  });
  const deps: FinishDeps = {
    game: sim.game,
    token: sim.token,
    wait: sim.wait,
    now: sim.now,
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    memory,
    account: () =>
      typeof account === "string"
        ? account
        : { ...accountOf(given.opponent ?? 3), ...account },
    planning: () => {
      workers++;
      return {
        playRule: async () => ({
          attackAfter: 2,
          spendBlock: false,
          goldenFirst: false,
          button: "never",
        }),
      };
    },
    keep: (played) => kept.push(played),
    keepFrame: async (why) => void frames.push(why),
    sawTries: (left) => void tries.push(left),
  };
  return {
    sim,
    logs,
    frames,
    tries,
    kept,
    states,
    memory,
    deps,
    workers: () => workers,
    finish: () => finishGame(deps),
  };
};

const accountOf = (opponent: number | null) => ({
  opponent,
  setup: () => ({ grid: GRID, kit: LIVE }),
  baseDamage: LIVE_BASE_DAMAGE as number | null,
  assumed: { combo: false, square166: false, cuts: false },
});

const FORBIDDEN = ["START", "Doubler switch"];

describe("finish", () => {
  test("plays a game to its end, asks the Opponent tab and closes the screen", async () => {
    const { sim, finish, logs, kept, memory, states } = setUp({ opponent: 10 });
    await finish();
    expect(sim.shown()).toBe("town");
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      result: sim.isWon() ? "won" : "lost",
      confirmed: true,
    });
    expect(logs.at(-1)).toContain("by the Opponent tab");
    expect(states.at(-1)?.unfinished).toBeNull();
    expect(memory.game()).toBeNull();
    expect(sim.sent.filter(({ what }) => FORBIDDEN.includes(what))).toEqual([]);
    expect(sim.keys()).toBe(0);
  });

  test("a lost game is told by the same Opponent", async () => {
    const { finish, kept } = setUp({ opponent: 20 });
    await finish();
    expect(kept[0]).toMatchObject({ result: "lost", confirmed: true });
  });

  test("ends with 'no game stands' and no input when there is none", async () => {
    const { sim, finish, logs, kept, workers } = setUp();
    sim.showTown();
    await finish();
    expect(logs.at(-1)).toContain("no game stands");
    expect(sim.sent).toEqual([]);
    expect(kept).toEqual([]);
    expect(workers()).toBe(0);
  });

  test("a second press finds no game", async () => {
    const { sim, finish, logs } = setUp({ opponent: 3 });
    await finish();
    const sent = sim.sent.length;
    await finish();
    expect(logs.at(-1)).toContain("no game stands");
    expect(sim.sent).toHaveLength(sent);
  });

  test("a Lava message hides the game: it is closed first", async () => {
    const { sim, finish } = setUp({ opponent: 3 });
    sim.playerOpens(0);
    sim.showLava();
    await finish();
    expect(sim.sent[0]).toMatchObject({ what: "lava", point: { y: 50 } });
    expect(sim.shown()).toBe("town");
  });

  test("sends nothing when it cannot tell", async () => {
    const { sim, deps } = setUp();
    const game = {
      ...sim.game,
      readSlots: async (request: never) => {
        const read = await sim.game.readSlots(request);
        // Half of what a game shows, as while its screen opens
        return {
          ...read,
          slots: read.slots.map((slot, i) =>
            i % 4 === 0 ? { ...slot, hsv: { h: 0, s: 0, v: 0 } } : slot
          ),
        };
      },
    } as FinishDeps["game"];
    await expect(finishGame({ ...deps, game })).rejects.toThrow(
      "cannot be told"
    );
    expect(sim.sent).toEqual([]);
  });

  test("without a Save that says the grid it says why and clicks nothing", async () => {
    const { sim, finish, memory } = setUp({}, "there is no Save yet");
    await expect(finish()).rejects.toThrow("there is no Save yet");
    expect(sim.sent).toEqual([]);
    expect(memory.stillStands(1)).not.toBeNull();
  });

  test("a stop says that a game stands, and a later Run ends it", async () => {
    const { sim, finish, logs, states, kept, deps } = setUp({ opponent: 11 });
    const stopped = { at: 4 };
    sim.watch(() => {
      if (sim.sent.length === stopped.at) {
        stopped.at = -1;
        throw new OperationCancelledError();
      }
    });
    await expect(finish()).rejects.toBeInstanceOf(OperationCancelledError);
    expect(logs.at(-1)).toMatch(
      /^warn: stopped: the Minehead game stands unfinished, with [\d,]+ HP and \d lives left/
    );
    expect(states.at(-1)?.unfinished).toMatchObject({
      hp: expect.any(Number),
      lives: expect.any(Number),
    });
    expect(kept[0]).toMatchObject({ result: "stands" });
    await finishGame(deps);
    expect(kept).toHaveLength(2);
    expect(states.at(-1)?.unfinished).toBeNull();
  });

  describe("the lives a stop leaves (#650)", () => {
    /** A Turn whose first tiles are Depth Charges, stopped once `when`. */
    const stopIn = async (
      charges: readonly number[],
      when: (run: ReturnType<typeof setUp>) => boolean,
      lastLife = false
    ) => {
      const run = setUp({ opponent: 11 });
      const { sim } = run;
      sim.lay(
        Array.from({ length: 28 }, (_, i) => (charges.includes(i) ? 0 : 5))
      );
      if (lastLife) {
        Object.assign(sim.state(), { lives: 1, blocks: 0 });
      }
      sim.watch(() => {
        if (when(run)) {
          sim.token.cancel();
        }
      });
      await expect(run.finish()).rejects.toBeInstanceOf(
        OperationCancelledError
      );
      return {
        unfinished: run.states.at(-1)?.unfinished,
        message: run.logs.at(-1),
        turn: run.kept[0]!.turns.at(-1)!,
      };
    };

    test("are those after a Depth Charge ended the Turn", async () => {
      const { unfinished, message, turn } = await stopIn(
        [0, 1],
        ({ sim }) => sim.turn() === 2
      );
      expect(turn).toMatchObject({ end: "life", lives: LIVE.lives - 1 });
      expect(unfinished).toMatchObject({ lives: LIVE.lives - 1, turn: 1 });
      expect(message).toContain(`${LIVE.lives - 1} lives left`);
    });

    test("are the same inside the Turn after it", async () => {
      const { unfinished, message } = await stopIn(
        [0, 1],
        ({ sim }) => sim.sent.length === 3
      );
      expect(unfinished).toMatchObject({ lives: LIVE.lives - 1, turn: 2 });
      expect(message).toContain(`${LIVE.lives - 1} lives left`);
    });

    test("are all kept when a Block was taken", async () => {
      const { unfinished, message, turn } = await stopIn(
        [0],
        ({ sim }) => sim.sent.length === 2
      );
      expect(turn).toMatchObject({
        end: "cut",
        moves: [{ move: "depthCharge", took: "block" }],
      });
      expect(replayTurn(LIVE, turn)).toMatchObject({
        lives: LIVE.lives,
        blocks: LIVE.blocks - 1,
      });
      expect(unfinished).toMatchObject({ lives: LIVE.lives });
      expect(message).toContain(`${LIVE.lives} lives left`);
    });

    test("are none once the last one went", async () => {
      const { unfinished, message } = await stopIn(
        [0],
        ({ states }) => states.at(-1)?.unfinished?.lives === 0,
        true
      );
      expect(unfinished).toMatchObject({ lives: 0 });
      expect(message).toContain("0 lives left");
    });
  });

  test("the Opponent tab wins over what was seen", async () => {
    const { sim, finish, kept, logs } = setUp({ opponent: 3, onTab: 3 });
    await finish();
    expect(sim.isWon()).toBe(true);
    expect(kept[0]).toMatchObject({ result: "lost", confirmed: true });
    expect(logs.at(-1)).toContain("it had looked won");
  });

  test("an end that the tab does not confirm is said, with a Kept Frame", async () => {
    const { sim, finish, logs, kept, frames } = setUp({ opponent: 3 });
    const { readText } = sim.game;
    sim.game.readText = async (request, options) =>
      sim.shown() === "tab"
        ? { text: "", places: [] }
        : readText(request, options);
    await finish();
    expect(kept[0]).toMatchObject({ result: "won", confirmed: false });
    expect(logs.at(-1)).toContain("did not confirm");
    expect(frames).toEqual(["end-unconfirmed"]);
    expect(sim.shown()).toBe("town");
  });

  test("opens and closes the screen again when a click is lost", async () => {
    let lost = 0;
    const { sim, finish, kept } = setUp({
      opponent: 3,
      fault: (_, what) =>
        (what === "town" || what === "close") && lost++ % 2 === 0
          ? "lost"
          : undefined,
    });
    await finish();
    expect(sim.shown()).toBe("town");
    expect(kept[0]).toMatchObject({ confirmed: true });
  });
});

describe("the state that is kept", () => {
  test("stands again after a restart of the app", () => {
    const dir = mkdtempSync(join(tmpdir(), "minehead-"));
    try {
      const file = join(dir, "deeper", "state.json");
      const warnings: string[] = [];
      const start = () => {
        const states: MineheadState[] = [];
        const memory = createMineheadMemory(
          (state) => states.push(state),
          createStateStore(
            () => file,
            (msg) => warnings.push(msg)
          )
        );
        memory.tell();
        return { memory, first: states[0] };
      };
      const one = start();
      expect(one.first).toEqual(NOTHING_KEPT);
      const unfinished = { hp: 1000, lives: 2, turn: 3, seenAt: 4 };
      one.memory.stopBuying(1234);
      one.memory.pressesStart();
      one.memory.stands(unfinished);
      one.memory.couldNotRead(["HP"], { at: 5, reset: 6 });
      const two = start();
      expect(two.first).toEqual({
        ...NOTHING_KEPT,
        unfinished: { ...unfinished, byApp: true },
        buyingStoppedAt: 1234,
        unread: { runs: { HP: 1 }, at: 5, reset: 6 },
      });
      two.memory.allowBuying();
      two.memory.saw(false, 5);
      two.memory.couldRead();
      expect(start().first).toEqual(one.first!);
      expect(warnings).toEqual([]);
      writeFileSync(file, "{");
      expect(start().first?.buyingStoppedAt).not.toBeNull();
      expect(warnings).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("keeps what was measured and the tries seen, and nothing broken", () => {
    const dir = mkdtempSync(join(tmpdir(), "minehead-"));
    try {
      const file = join(dir, "state.json");
      const start = () =>
        createMineheadMemory(
          () => {},
          createStateStore(
            () => file,
            () => {}
          )
        );
      const memory = start();
      memory.measure(MEASURED);
      memory.sawTries(TRIES);
      memory.boughtOnly({ at: 7, reset: null });
      expect(start().measured()).toEqual(MEASURED);
      expect(start().triesSeen()).toEqual(TRIES);
      expect(start().state().boughtOn).toEqual({ at: 7, reset: null });
      writeFileSync(
        file,
        JSON.stringify({
          ...NOTHING_KEPT,
          measured: { ...MEASURED, baseDamage: "?" },
          triesSeen: { left: 1 },
          boughtOn: { reset: 5 },
        })
      );
      expect(start().measured()).toBeNull();
      expect(start().triesSeen()).toBeNull();
      expect(start().state().boughtOn).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const MEASURED: MineheadMeasured = {
  seenAt: 5,
  character: 2,
  baseDamage: 9522,
  currencyPerHour: 11_541,
  serverHp: 1.01,
  serverCost: 1.31,
  account: accountWith({ numbas: 7 }),
};
const TRIES: MineheadTriesSeen = { left: 2, seenAt: 1_000_000, saveClock: 500 };

describe("whose game it is", () => {
  const memory = createMineheadMemory(() => {}, {
    read: () => NOTHING_KEPT,
    write: () => {},
  });
  const seen = { hp: 9, lives: 1, turn: 1, seenAt: 2 };

  test("is the player's when it is only seen, and the app's from its START on", () => {
    memory.saw(true, 1);
    expect(memory.stillStands(1)?.byApp).toBe(false);
    memory.stands(seen);
    expect(memory.stillStands(2)?.byApp).toBe(false);
    memory.saw(false, 3);
    memory.pressesStart();
    memory.saw(true, 4);
    memory.stands(seen);
    memory.saw(true, 5);
    expect(memory.stillStands(6)?.byApp).toBe(true);
    memory.forgetGame();
    memory.saw(true, 7);
    expect(memory.stillStands(7)?.byApp).toBe(false);
  });
});

describe("a Save that comes", () => {
  const memoryWith = () => {
    const memory = createMineheadMemory(() => {}, {
      read: () => ({ ...NOTHING_KEPT, measured: MEASURED, triesSeen: TRIES }),
      write: () => {},
    });
    return memory;
  };
  const later = TRIES.seenAt + 6 * 60_000;

  test("that is newer says how many tries are left from then on", () => {
    const memory = memoryWith();
    memory.saveCame({ character: 2, clock: 600, at: later });
    expect(memory.triesSeen()).toBeNull();
    expect(memory.measured()).toEqual(MEASURED);
  });

  test("that is the one of before, or was on its way, changes nothing", () => {
    const memory = memoryWith();
    memory.saveCame({ character: 2, clock: 500, at: later });
    memory.saveCame({ character: 2, clock: 600, at: TRIES.seenAt + 60_000 });
    memory.saveCame({ character: null, clock: 600, at: TRIES.seenAt });
    expect(memory.triesSeen()).toEqual(TRIES);
    expect(memory.measured()).toEqual(MEASURED);
  });

  test("of another character drops all that was seen", () => {
    const memory = memoryWith();
    memory.saveCame({ character: 3, clock: 500, at: TRIES.seenAt });
    expect(memory.triesSeen()).toBeNull();
    expect(memory.measured()).toBeNull();
  });

  test("of another character drops what no Run could read, with nothing measured", () => {
    const memory = createMineheadMemory(() => {}, {
      read: () => NOTHING_KEPT,
      write: () => {},
    });
    memory.saveCame({ character: 2, clock: 1, at: 1 });
    memory.couldNotRead(["HP"], { at: 2, reset: null });
    memory.saveCame({ character: 2, clock: 2, at: 3 });
    expect(memory.unread()?.runs).toEqual({ HP: 1 });
    memory.saveCame({ character: 3, clock: 3, at: 4 });
    expect(memory.unread()).toBeNull();
  });

  test("a Game restart drops the tries seen and keeps what was measured", () => {
    const memory = memoryWith();
    memory.gameRestarted();
    expect(memory.triesSeen()).toBeNull();
    expect(memory.measured()).toEqual(MEASURED);
  });

  test("a rate that did not read this time leaves the one before", () => {
    const memory = memoryWith();
    memory.measure({ ...MEASURED, currencyPerHour: null });
    expect(memory.measured()?.currencyPerHour).toBe(11_541);
    memory.measure({ ...MEASURED, character: 4, currencyPerHour: null });
    expect(memory.measured()?.currencyPerHour).toBeNull();
  });

  test("the levels that were bought stand until a Save written after them", () => {
    const memory = memoryWith();
    const { seenAt } = TRIES;
    memory.levelsBought({ levels: [7], currency: 50, seenAt, saveClock: 500 });
    memory.saveCame({ character: 2, clock: 600, at: seenAt + 60_000 });
    expect(memory.levelsAhead()).toEqual([7]);
    expect(memory.currencyAhead()).toBe(50);
    memory.saveCame({ character: 2, clock: 900, at: seenAt + 600_000 });
    expect(memory.levelsAhead()).toBeNull();
    expect(memory.currencyAhead()).toBeNull();
    memory.levelsBought({ levels: [7], currency: 50, seenAt, saveClock: 500 });
    memory.gameRestarted();
    expect(memory.levelsAhead()).toBeNull();
  });
});
