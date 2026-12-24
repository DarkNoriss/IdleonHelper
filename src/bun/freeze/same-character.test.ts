// The Queue goes on only with the character the game froze with (#461), on the
// game sim with the app's Queue around it, on the fake clock (ADR 0043). The
// sim fails a test by itself when the app sends input, closes or starts.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { BlockedQueue } from "../../shared/freeze";
import type { ScriptContext } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { clearLogs, getLogs } from "../utils/logger";
import {
  checkGameSims,
  createGameSim,
  SIM_NAMES,
  type SimOptions,
} from "./testing/game-sim";
import { createSimQueue, type SimQueue } from "./testing/sim-queue";

const SEC = 1000;
const MIN = 60 * SEC;
/** The limit of the sim's save and the resize, with some to spare. */
const PROVEN_BY = 5 * MIN;
/** A look with its second Frame, and one that waits 5 s for the bar. */
const LOOKED = 8 * SEC;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const busy = async ({ game, token }: ScriptContext<unknown[]>) => {
  for (;;) {
    await game.look({ image: "nowhere" });
    await delay(SEC, token);
  }
};

const open: SimQueue[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
  clearLogs();
});
afterEach(async () => {
  for (const queue of open.splice(0)) {
    queue.close();
  }
  await new Promise<void>((resolve) => setImmediate(resolve));
  jest.useRealTimers();
  checkGameSims();
});

/** A Queue blocked by the proof of a Frozen game. */
const frozen = async (options: SimOptions = {}, id = "busy") => {
  const sim = createGameSim(options);
  const queue = createSimQueue(sim, {
    busy: { recurring: false, startsOver: () => true, run: busy },
    once: { recurring: false, run: busy },
  });
  open.push(queue);
  const item = queue.enqueue(id);
  await advance(5 * SEC);
  sim.freeze();
  await advance(PROVEN_BY);
  expect(queue.block.isBlocked()).toBe(true);
  const look = async (): Promise<void> => {
    queue.block.lookNow();
    await advance(LOOKED);
  };
  const blocked = () => queue.activity() as BlockedQueue | null;
  return { sim, queue, item, look, blocked };
};

describe("what is kept at the proof", () => {
  test("the name, AUTO and the place, from the Frame of the proof and the save", async () => {
    const { queue } = await frozen({ inPlay: "Pebble", auto: "on" });
    expect(queue.block.frozen()?.character).toEqual({
      name: { kind: "name-picture" },
      auto: "on",
      place: { index: 1, count: 3 },
      calledInSave: "Pebble",
    });
  });

  test("no bar: no name, and any character in play ends the block", async () => {
    const { sim, queue, look } = await frozen({ noBar: true });
    expect(queue.block.frozen()?.character).toMatchObject({
      name: null,
      place: { index: 0 },
    });
    sim.playerRestarts("Pebble");
    await look();
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.backs).toMatchObject([
      { isRestarted: true, character: "unknown" },
    ]);
  });

  test("a name that is not in the list has no place", async () => {
    const { queue } = await frozen({ inSave: "Nobody" });
    expect(queue.block.frozen()?.character?.place).toBeNull();
  });

  test("a check without proof keeps no character: any ends the block", async () => {
    const { sim, queue, look, blocked } = await frozen({
      localSave: "unreadable",
    });
    expect(blocked()?.reason.kind).toBe("no-proof");
    expect(queue.block.frozen()?.character).toBeNull();
    sim.playerRestarts("Pebble");
    await look();
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.backs).toMatchObject([
      { isRestarted: true, character: "unknown" },
    ]);
  });
});

describe("a Blocked Queue with a kept character", () => {
  test("goes on with the same one, and says that the game was restarted", async () => {
    const { sim, queue, look, blocked } = await frozen();
    const before = queue.block.frozen()!.process;
    sim.playerRestarts("Mudkip");
    await look();
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(blocked()).toBeNull();
    expect(queue.backs).toHaveLength(1);
    expect(queue.backs[0]).toMatchObject({
      isRestarted: true,
      character: "same",
    });
    expect(queue.backs[0]!.process.id).not.toBe(before.id);
    expect(queue.block.frozen()).toBeNull();
  });

  test("a game that woke by itself is the same one", async () => {
    const { sim, queue, look } = await frozen();
    sim.wake();
    await look();
    expect(queue.backs).toMatchObject([
      { isRestarted: false, character: "same" },
    ]);
  });

  test("another one: nothing is done, the player reads who it was, and the right one ends it", async () => {
    const { sim, queue, item, look, blocked } = await frozen();
    const resizes = sim.resizes();
    sim.playerRestarts("Pebble");
    await look();
    expect(blocked()).toMatchObject({
      reason: { kind: "other-character", frozeWith: "Mudkip" },
      buttons: ["go-on", "look-now"],
      nextLookAt: expect.any(Number),
      nextTryAt: null,
    });
    await advance(60 * MIN);
    expect(queue.starts).toEqual(["busy"]);
    expect(queue.engine.get().queue.map((i) => i.itemId)).toEqual([item]);
    expect(sim.inputs).toEqual([]);
    expect(sim.resizes()).toBe(resizes);

    sim.playerSwitchesTo("Mudkip");
    await advance(11 * MIN);
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.backs).toMatchObject([{ character: "same" }]);
  });

  test("the Frame of the proof decides, not an older Local save", async () => {
    const { sim, queue, look, blocked } = await frozen({
      inPlay: "Pebble",
      inSave: "Mudkip",
    });
    sim.playerRestarts("Mudkip");
    await look();
    expect(blocked()?.reason.kind).toBe("other-character");
    sim.playerSwitchesTo("Pebble");
    await look();
    expect(queue.block.isBlocked()).toBe(false);
  });

  test("go on with this character: it does, whoever it is", async () => {
    const { sim, queue, look } = await frozen();
    sim.playerRestarts("Pebble");
    await look();
    queue.block.goOnWithAnyone();
    await advance(LOOKED);
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.backs).toMatchObject([
      { isRestarted: true, character: "other" },
    ]);
  });

  test("the engine's resume means the same", async () => {
    const { sim, queue } = await frozen();
    queue.engine.pause();
    sim.playerRestarts("Pebble");
    queue.engine.resume();
    await advance(LOOKED);
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.backs).toMatchObject([{ character: "other" }]);
  });

  test("pressed during a look it holds for that look", async () => {
    const { sim, queue } = await frozen();
    sim.playerRestarts("Pebble");
    queue.block.lookNow();
    await advance(500);
    queue.block.goOnWithAnyone();
    await advance(LOOKED);
    expect(queue.backs).toMatchObject([{ character: "other" }]);
  });

  test("with nobody in play it goes on with nobody, and does not hold for later", async () => {
    const { sim, queue, blocked } = await frozen();
    queue.block.goOnWithAnyone();
    await advance(LOOKED);
    expect(blocked()?.reason.kind).toBe("frozen");
    sim.playerRestarts("Pebble");
    await advance(2 * MIN);
    expect(blocked()?.reason.kind).toBe("other-character");
    expect(queue.starts).toEqual(["busy"]);
  });

  test("a bar that comes late is waited for; one that does not come is not sure", async () => {
    const { sim, queue, look, blocked } = await frozen();
    sim.playerRestarts("Mudkip");
    sim.showBar(false);
    await look();
    expect(blocked()?.reason.kind).toBe("other-character");
    queue.block.lookNow();
    await advance(3 * SEC);
    sim.showBar(true);
    await advance(3 * SEC);
    expect(queue.backs).toMatchObject([{ character: "same" }]);
  });
});

describe("what was kept is dropped", () => {
  const ways: [string, (queue: SimQueue, item: string) => void][] = [
    ["clear all", (queue) => queue.engine.clear()],
    ["the × of the last item", (queue, item) => queue.engine.remove(item)],
    ["panic", (queue) => void queue.engine.stopAll()],
  ];
  for (const [way, empty] of ways) {
    test(`by ${way}; then any character ends the block`, async () => {
      const { sim, queue, item, look } = await frozen();
      empty(queue, item);
      expect(queue.block.frozen()?.character).toBeNull();
      queue.enqueue("busy");
      sim.playerRestarts("Pebble");
      await look();
      expect(queue.starts).toEqual(["busy", "busy"]);
      expect(queue.backs).toMatchObject([{ character: "unknown" }]);
    });
  }

  test("not when the last item ended because it does not start over", async () => {
    const { queue } = await frozen({}, "once");
    expect(queue.engine.get().queue).toEqual([]);
    expect(queue.block.frozen()?.character).not.toBeNull();
  });

  test("not while an item is left", async () => {
    const { queue, item } = await frozen();
    queue.enqueue("busy");
    queue.engine.remove(item);
    expect(queue.block.frozen()?.character).not.toBeNull();
  });

  test("with another one in play an emptied Queue is not blocked any longer", async () => {
    const { sim, queue, look } = await frozen();
    sim.playerRestarts("Pebble");
    await look();
    queue.engine.clear();
    await advance(LOOKED);
    expect(queue.block.isBlocked()).toBe(false);
  });
});

test("no name is in the log, and the player is shown no picture of one", async () => {
  const { sim, queue, look, blocked } = await frozen();
  sim.playerRestarts("Pebble");
  await look();
  expect(JSON.stringify(blocked())).not.toContain("picture");
  queue.block.goOnWithAnyone();
  await advance(LOOKED);
  const log = JSON.stringify(getLogs());
  expect(log).toContain("kept of the character");
  for (const name of SIM_NAMES) {
    expect(log).not.toContain(name);
  }
});
