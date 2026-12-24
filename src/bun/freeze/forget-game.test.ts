// After a freeze every Script forgets the game when it is another start of it,
// and none when it only stalled (#457), on the game sim with the app's Queue
// around it, on the fake clock (ADR 0043).

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ScriptContext } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { checkGameSims, createGameSim } from "./testing/game-sim";
import { createSimQueue, type SimQueue } from "./testing/sim-queue";

const SEC = 1000;
const MIN = 60 * SEC;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const open: SimQueue[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
});
afterEach(async () => {
  for (const queue of open.splice(0)) {
    queue.close();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
  jest.useRealTimers();
  checkGameSims();
});

const setUp = async () => {
  const heard: string[] = [];
  const listening = (id: string) => ({
    recurring: false,
    onGameRestarted: () => heard.push(`${id} forgets`),
    onCharacterBack: (who: string) => heard.push(`${id} ${who}`),
  });
  const sim = createGameSim();
  const queue = createSimQueue(sim, {
    busy: {
      ...listening("busy"),
      startsOver: () => true,
      run: async ({ game, token }: ScriptContext<unknown[]>) => {
        heard.push("busy runs");
        for (;;) {
          await game.look({ image: "nowhere" });
          await delay(SEC, token);
        }
      },
    },
    waiting: { ...listening("waiting"), run: async () => {} },
  });
  open.push(queue);
  queue.enqueue("busy");
  await advance(5 * SEC);
  sim.freeze();
  return { sim, queue, heard };
};

test("the player restarts the Frozen game: every Script forgets before the next Run", async () => {
  const { sim, queue, heard } = await setUp();
  await advance(5 * MIN);
  expect(queue.block.isBlocked()).toBe(true);
  sim.playerRestarts();
  queue.block.lookNow();
  await advance(8 * SEC);
  expect(heard).toEqual([
    "busy runs",
    "busy forgets",
    "busy same",
    "waiting forgets",
    "waiting same",
    "busy runs",
  ]);
});

test("a game that wakes while the Queue is blocked makes no Script forget", async () => {
  const { sim, queue, heard } = await setUp();
  await advance(5 * MIN);
  sim.wake();
  queue.block.lookNow();
  await advance(8 * SEC);
  expect(heard).toEqual([
    "busy runs",
    "busy same",
    "waiting same",
    "busy runs",
  ]);
});

test("a stall that ends during the check tells no Script anything", async () => {
  const { sim, heard } = await setUp();
  await advance(MIN);
  sim.wake();
  await advance(MIN);
  expect(heard).toEqual(["busy runs"]);
});
