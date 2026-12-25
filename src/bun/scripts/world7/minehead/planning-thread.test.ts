// Minehead's planning off the Bun main thread (ADR 0014), checked without a
// clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";
import { startGame } from "@/shared/minehead/game";
import * as planningModule from "@/shared/minehead/planning";
import { LIVE, LIVE_BASE_DAMAGE } from "@/shared/minehead/testing/kits";
import { SAMPLE } from "@/shared/minehead/testing/sample-account";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createGamePlayer } from "./game-player";
import { createMineheadMemory, NOTHING_KEPT } from "./minehead-memory";
import { createMineheadPlanning } from "./planning-thread";
import { createMineheadSim } from "./testing/minehead-sim";

const lines: string[] = [];
afterEach(() => {
  lines.length = 0;
});
const options = {
  workerPath: new URL(
    "../../../workers/minehead-planning.worker.ts",
    import.meta.url
  ),
  log: (_: "warn", msg: string) => void lines.push(msg),
};
const noWorker = {
  ...options,
  workerPath: new URL("./no-such.worker.ts", import.meta.url),
};

const start = startGame(LIVE, 500, 1);
/** With so little per hour it passes over what it cannot pay. */
const few = { ...SAMPLE, mineCurrency: 20_000, currencyPerHour: 1 };
const here = {
  rule: planningModule.answerMinehead({
    job: "playRule",
    kit: LIVE,
    game: start,
  }),
  chance: planningModule.answerMinehead({ job: "chance", kit: LIVE, hp: 500 }),
  buys: planningModule.answerMinehead({ job: "buys", input: few }),
  strength: planningModule.answerMinehead({ job: "strength", kit: LIVE }),
};

describe("Minehead's planning off the Bun main thread", () => {
  const planning = createMineheadPlanning(options, createCancellationToken());
  afterAll(() => planning.dispose());

  test("answers as planning in place, and the thread plans nothing", async () => {
    const spy = spyOn(planningModule, "answerMinehead");
    expect(await planning.forGame().playRule(LIVE, start)).toEqual(here.rule);
    expect(await planning.chance(LIVE, 500)).toEqual(here.chance);
    expect(await planning.buys(few)).toEqual(here.buys);
    expect(await planning.strength(LIVE)).toBe(here.strength);
    expect(here.strength).toBeGreaterThan(0);
    expect(here.buys?.buys.length).toBeGreaterThan(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(lines).toEqual([]);
  });

  test("a stop ends the wait", async () => {
    const token = createCancellationToken();
    const stopped = createMineheadPlanning(options, token);
    const game = stopped.forGame();
    await game.playRule(LIVE, start);
    const answers = [stopped.buys(SAMPLE), game.playRule(LIVE, start)];
    token.cancel();
    for (const answer of answers) {
      await expect(answer).rejects.toBeInstanceOf(OperationCancelledError);
    }
    stopped.dispose();
  });
});

describe("without the planning worker", () => {
  test("nothing is bought and no game started, and the thread plans nothing", async () => {
    const spy = spyOn(planningModule, "answerMinehead");
    const planning = createMineheadPlanning(
      noWorker,
      createCancellationToken()
    );
    for (const ask of [
      () => planning.buys(few),
      () => planning.strength(LIVE),
      () => planning.chance(LIVE, 500),
      () => planning.forGame().playRule(LIVE, start),
    ]) {
      await expect(ask()).rejects.toBeInstanceOf(WorkerUnavailableError);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    planning.dispose();
  });
});

describe("a planning worker that dies in a game", () => {
  /** Starts the real worker so many times, then one that is not there. */
  const dying = (starts: number) => {
    const real = globalThis.Worker;
    const workers: Worker[] = [];
    const spy = spyOn(globalThis, "Worker").mockImplementation(((
      path: string | URL
    ) => {
      const worker = new real(
        workers.length < starts ? path : noWorker.workerPath
      );
      workers.push(worker);
      return worker;
    }) as never);
    const planning = createMineheadPlanning(options, createCancellationToken());
    return {
      planning,
      die: () => workers.at(-1)!.terminate(),
      end: () => {
        planning.dispose();
        spy.mockRestore();
      },
    };
  };

  test("is started again once", async () => {
    const { planning, die, end } = dying(2);
    const game = planning.forGame();
    await game.playRule(LIVE, start);
    die();
    expect(await game.playRule(LIVE, start)).toEqual(here.rule);
    end();
  });

  test("leaves the last Play rule for that game, and none for the next", async () => {
    const spy = spyOn(planningModule, "answerMinehead");
    const { planning, die, end } = dying(1);
    const game = planning.forGame();
    const last = await game.playRule(LIVE, start);
    die();
    const later = { ...start, hp: 40, lives: 1 };
    expect(await game.playRule(LIVE, later)).toEqual(last);
    expect(lines.at(-1)).toContain("the last one stands");
    await expect(
      planning.forGame().playRule(LIVE, start)
    ).rejects.toBeInstanceOf(WorkerUnavailableError);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    end();
  });

  test("the last Play rule is played to the end of the game", async () => {
    const { planning, die, end } = dying(1);
    const grid = { columns: 7, rows: 4 };
    const sim = createMineheadSim({
      kit: LIVE,
      grid,
      opponent: 11,
      baseDamage: LIVE_BASE_DAMAGE,
    });
    const forGame = planning.forGame();
    let asked = 0;
    const player = createGamePlayer(
      {
        ...sim,
        log: () => {},
        keepFrame: async () => {},
        memory: createMineheadMemory(() => {}, {
          read: () => NOTHING_KEPT,
          write: () => {},
        }),
        planning: {
          playRule: async (kit, game) => {
            const rule = await forGame.playRule(kit, game);
            if (++asked === 1) {
              die();
            }
            return rule;
          },
        },
      },
      {
        opponent: 11,
        setup: () => ({ grid, kit: LIVE }),
        baseDamage: LIVE_BASE_DAMAGE,
        assumed: { combo: false, square166: false, cuts: false },
      }
    );
    expect(await player.toEnd()).toBe(sim.isWon() ? "won" : "lost");
    const rules = player.played()!.turns.map(({ rule }) => rule);
    expect(rules.length).toBeGreaterThan(1);
    expect(rules).toEqual(rules.map(() => rules[0]!));
    expect(lines.at(-1)).toContain("the last one stands");
    end();
  });
});
