// The Freeze check (#459) on the game sim, with the app's Queue around it: the
// real limits on the fake clock (ADR 0043). The sim fails a test by itself
// when input is sent during a check or after a proof.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRecording } from "../game/recording";
import type { ScriptContext } from "../scripts/define-script";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { clearLogs, getLogs } from "../utils/logger";
import {
  checkGameSims,
  createGameSim,
  type GameSim,
  type SimOptions,
} from "./testing/game-sim";
import { createSimQueue, type SimQueue } from "./testing/sim-queue";

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const START = 1_700_000_000_000;
/** 30 s, the write gap of the sim's save (177 s) and 30 s, then the resize's 10 s. */
const PROVEN_BY = 5 * MIN;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const NOWHERE = { image: "nowhere" };

/** Looks and clicks once a second until its Run is cancelled. */
const busy = async ({ game, token }: ScriptContext<unknown[]>) => {
  for (;;) {
    await game.look(NOWHERE);
    await game.click({ x: 1, y: 1 });
    await delay(SEC, token);
  }
};

const said = (part: string): number =>
  getLogs().filter(({ message }) => message.includes(part)).length;

const open: SimQueue[] = [];

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  clearLogs();
});
afterEach(async () => {
  for (const queue of open.splice(0)) {
    queue.close();
  }
  // Lets what was going on end, also after a test on real time.
  await new Promise<void>((resolve) => setImmediate(resolve));
  jest.useRealTimers();
  checkGameSims();
});

const setUp = (
  options: SimOptions = {},
  scripts: Parameters<typeof createSimQueue>[1] = {}
): { sim: GameSim; queue: SimQueue } => {
  const sim = createGameSim(options);
  const queue = createSimQueue(sim, {
    busy: { recurring: false, startsOver: () => true, run: busy },
    ...scripts,
  });
  open.push(queue);
  return { sim, queue };
};

/** A Queue whose Run is under way when the game does `what`. */
const during = async (
  what: (sim: GameSim) => void,
  options: SimOptions = {}
) => {
  const both = setUp(options);
  both.queue.enqueue("busy");
  await advance(5 * SEC);
  what(both.sim);
  return both;
};

const inputsSince = (sim: GameSim, at: number): number =>
  sim.inputs.filter((i) => i.at >= at).length;

describe("the suspicion", () => {
  test("a stall that ends at 9 s raises none", async () => {
    const { sim, queue } = await during((s) => s.stall(9 * SEC));
    await advance(20 * SEC);
    expect(queue.published).toEqual([]);
    expect(sim.readsAt).toEqual([]);
    expect(inputsSince(sim, START + 14 * SEC)).toBeGreaterThan(5);
  });

  test("10 s of the same picture and one more look: the Run waits and the player is told", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    await advance(9 * SEC);
    expect(queue.activity()).toBeNull();
    await advance(3.5 * SEC);
    const activity = queue.activity();
    if (activity?.kind !== "checking") {
      throw new Error("no check");
    }
    expect(activity.since - START).toBeWithin(5 * SEC, 6 * SEC + 1);
    expect(Math.round(activity.limitMs / SEC)).toBe(237);
    const sent = sim.inputs.length;
    await advance(MIN);
    expect(sim.inputs).toHaveLength(sent);
    expect(queue.engine.get().runningItem?.scriptId).toBe("busy" as never);
    expect(said("the picture stands still since")).toBe(1);
  });

  test("a picture that changes in the look after the 10 s raises none", async () => {
    const { queue } = await during((s) => s.stall(10.9 * SEC));
    await advance(20 * SEC);
    expect(queue.published).toEqual([]);
  });

  test("looks every second at first, then every 5 s; reads the Local save every 15 s", async () => {
    const { sim } = await during((s) => s.freeze());
    await advance(2 * MIN);
    const looks = sim.looksAt.filter((at) => at > START + 30 * SEC);
    for (const [i, at] of looks.slice(1).entries()) {
      expect(at - looks[i]!).toBe(5 * SEC);
    }
    const first = sim.looksAt.filter(
      (at) => at > START + 17 * SEC && at < START + 26 * SEC
    );
    expect(first.length).toBeGreaterThan(6);
    expect(sim.readsAt.length).toBeWithin(6, 10);
  });

  test("an ad-hoc Run and a Probe start no check", async () => {
    const { sim, queue } = setUp(
      {},
      {
        wait: ({ game }) => game.waitFor(NOWHERE, { timeoutMs: MIN }),
      }
    );
    sim.freeze();
    queue.runAdhoc("wait");
    await advance(30 * SEC);
    await queue.engine.runProbe("look", [NOWHERE]);
    await advance(MIN);
    expect(queue.published).toEqual([]);
    expect(sim.readsAt).toEqual([]);
  });

  test("the next Queue item is held when the picture stood still before it", async () => {
    const { sim, queue } = setUp(
      {},
      {
        wait: ({ game }) => game.waitFor(NOWHERE, { timeoutMs: 20 * SEC }),
      }
    );
    sim.freeze();
    queue.runAdhoc("wait");
    await advance(25 * SEC);
    queue.enqueue("busy");
    await advance(2 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    expect(sim.inputs).toEqual([]);
  });

  test("a still picture of long ago does not hold the next item", async () => {
    const { sim, queue } = setUp(
      {},
      {
        wait: ({ game }) => game.waitFor(NOWHERE, { timeoutMs: 20 * SEC }),
      }
    );
    sim.freezeFrame(25 * SEC);
    queue.runAdhoc("wait");
    await advance(30 * SEC);
    queue.enqueue("busy");
    await advance(0.5 * SEC);
    expect(sim.inputs.length).toBeGreaterThan(0);
    expect(queue.published).toEqual([]);
  });
});

describe("the check ends and the Run goes on", () => {
  test("a stall of 3 min: the picture moves again", async () => {
    const { sim, queue } = await during((s) => s.stall(3 * MIN));
    await advance(3 * MIN + 6 * SEC);
    expect(queue.activity()).toBeNull();
    expect(queue.published.at(-1)).toBe("none");
    expect(inputsSince(sim, START + 3 * MIN + 5 * SEC)).toBeGreaterThan(0);
    expect(queue.ends).toEqual([]);
    expect(sim.resizes()).toBe(0);
    expect(said("the picture moves again")).toBe(1);
  });

  test("a second freeze after that is checked again", async () => {
    const { sim, queue } = await during((s) => s.stall(MIN));
    await advance(MIN + 10 * SEC);
    sim.freeze();
    await advance(13 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    await advance(PROVEN_BY);
    expect(queue.activity()?.kind).toBe("blocked");
  });

  test("a Frozen Frame: a newer Heartbeat, and the same picture raises no second suspicion", async () => {
    const { sim, queue } = await during((s) => s.freezeFrame());
    await advance(4 * MIN);
    expect(queue.activity()).toBeNull();
    expect(sim.resizes()).toBe(0);
    expect(said("the game runs behind a still picture")).toBe(1);
    const shown = queue.published.length;
    const sent = sim.inputs.length;
    await advance(10 * MIN);
    expect(sim.inputs.length - sent).toBeGreaterThan(500);
    expect(queue.published).toHaveLength(shown);
  });

  test("a Run that fails on that same picture is not checked again", async () => {
    let ends = 0;
    const { sim, queue } = setUp(
      {},
      {
        fails: async (ctx) => {
          await Promise.race([busy(ctx), delay(6 * MIN, ctx.token)]);
          ends = Date.now();
          throw new Error("seen nothing");
        },
      }
    );
    sim.freezeFrame();
    queue.enqueue("fails");
    await advance(6 * MIN + 2 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "failed" }]);
    expect(queue.ends[0]!.at - ends).toBeLessThan(1.5 * SEC);
    expect(said("the picture stands still since")).toBe(1);
  });

  test("no Frame any more: the Run goes on and meets that itself", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    await advance(MIN);
    sim.vanish();
    await advance(25 * SEC);
    expect(queue.activity()).toBeNull();
    expect(queue.ends).toMatchObject([{ outcome: "failed" }]);
    expect(queue.block.isBlocked()).toBe(false);
  });
});

describe("a Frozen game", () => {
  test("picture and Heartbeat still for the whole limit, one resize: cut off, blocked, not closed", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    const item = queue.enqueue("busy");
    await advance(3 * MIN + 50 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    expect(sim.resizes()).toBe(0);
    await advance(40 * SEC);
    const activity = queue.activity();
    expect(activity).toMatchObject({
      kind: "blocked",
      reason: { kind: "frozen" },
    });
    expect(sim.resizes()).toBe(1);
    expect(queue.published.slice(0, 1)).toEqual(["checking"]);
    expect(queue.published).not.toContain("none");
    expect(queue.ends).toMatchObject([{ id: "busy", outcome: "cancelled" }]);
    const ids = queue.engine.get().queue.map((i) => i.itemId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(item);
    expect(said("the resize woke the game: no")).toBe(1);
    expect(said("a Frozen game")).toBe(1);
  });

  test("a bigger save is written less often, so the limit is longer", async () => {
    const { queue } = await during((s) => s.freeze(), {
      saveBytes: 10_300_000,
    });
    await advance(PROVEN_BY);
    expect(queue.activity()?.kind).toBe("checking");
    await advance(3 * MIN);
    expect(queue.activity()?.kind).toBe("blocked");
  });

  test("a Run that already ended, and its exit cleanup, wait for the check; none is sent", async () => {
    const { sim, queue } = setUp(
      {},
      {
        candy: {
          recurring: false,
          run: async ({ game, onExit }) => {
            onExit((g) => g.click({ x: 2, y: 2 }));
            await game.waitFor(NOWHERE, { timeoutMs: 30 * SEC });
            await game.click({ x: 1, y: 1 });
          },
        },
      }
    );
    sim.freeze();
    queue.enqueue("candy");
    await advance(PROVEN_BY + 30 * SEC);
    expect(queue.activity()?.kind).toBe("blocked");
    expect(sim.inputs).toEqual([]);
    expect(queue.engine.get().queue).toEqual([]);
    expect(queue.notices()).toMatchObject([
      { kind: "ended", scriptName: "candy", frozeAt: START },
    ]);
  });

  test("a last write that comes late: the count starts again, once, and the player reads it", async () => {
    const { queue } = await during((s) => s.freeze(), { lateWrite: true });
    await advance(3 * MIN + 10 * SEC);
    expect(said("the Heartbeat rose; the count starts again")).toBe(1);
    const activity = queue.activity();
    expect(activity?.kind === "checking" && activity.limitMs / SEC).toBeWithin(
      237 + 160,
      237 + 195
    );
    await advance(3 * MIN);
    expect(queue.activity()?.kind).toBe("checking");
    await advance(2 * MIN);
    expect(queue.activity()?.kind).toBe("blocked");
    expect(said("the count starts again")).toBe(1);
  });

  test("a clock set back: a Heartbeat that keeps rising proves nothing, though it is older than the picture", async () => {
    const { sim, queue } = await during((s) => s.freezeFrame());
    await advance(5 * SEC);
    sim.setClockBack(20 * MIN);
    await advance(19 * MIN);
    expect(queue.activity()?.kind).toBe("checking");
    expect(sim.resizes()).toBe(0);
    await advance(6 * MIN);
    expect(queue.activity()).toBeNull();
    expect(queue.ends).toEqual([]);
    expect(said("the game runs behind a still picture")).toBe(1);
  });

  test("a PC that slept starts the count again", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    await advance(3 * MIN);
    sim.sleepPc(8 * HOUR);
    await advance(3 * MIN + 50 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    expect(said("the count starts again")).toBe(1);
    await advance(MIN);
    expect(queue.activity()?.kind).toBe("blocked");
  });

  test("a PC that sleeps while the resize is watched is resized again after a new count", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    while (sim.resizes() === 0) {
      await advance(SEC);
    }
    sim.sleepPc(8 * HOUR);
    await advance(3 * MIN + 50 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    await advance(MIN);
    expect(sim.resizes()).toBe(2);
    expect(queue.activity()?.kind).toBe("blocked");
  });

  test("a PC that sleeps in the very last read proves nothing", async () => {
    let slept = false;
    const { sim, queue } = await during((s) => s.freeze(), {
      onRead: () => {
        if (sim.resizes() === 1 && !slept) {
          slept = true;
          sim.sleepPc(8 * HOUR);
          sim.wake();
        }
      },
    });
    await advance(PROVEN_BY + 10 * SEC);
    expect(slept).toBe(true);
    expect(queue.activity()).toBeNull();
    expect(queue.ends).toEqual([]);
  });

  test("the resize wakes it: the Run goes on", async () => {
    const { sim, queue } = await during((s) => s.freeze(), {
      resize: "wakes",
    });
    await advance(PROVEN_BY);
    expect(sim.resizes()).toBe(1);
    expect(queue.activity()).toBeNull();
    expect(queue.ends).toEqual([]);
    expect(inputsSince(sim, START + 4.5 * MIN)).toBeGreaterThan(0);
    expect(said("the resize woke the game: yes")).toBe(1);
  });

  for (const resize of ["changes-one-frame", "fails"] as const) {
    test(`a resize that ${resize} is no waking`, async () => {
      const { sim, queue } = await during((s) => s.freeze(), { resize });
      await advance(PROVEN_BY);
      expect(sim.resizes()).toBe(1);
      expect(queue.activity()).toMatchObject({
        kind: "blocked",
        reason: { kind: "frozen" },
      });
    });
  }
});

describe("no proof possible: blocked with its own reason", () => {
  const blockedBecause = async (
    because: string,
    options: SimOptions,
    before: (sim: GameSim) => void = () => {}
  ) => {
    const { sim, queue } = await during((s) => {
      before(s);
      s.freeze();
    }, options);
    await advance(3 * MIN + 50 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    await advance(30 * SEC);
    expect(queue.activity()).toMatchObject({
      kind: "blocked",
      reason: { kind: "no-proof", because },
    });
    expect(queue.engine.get().queue).toHaveLength(1);
    expect(sim.resizes()).toBe(0);
    expect(said(`no proof possible, ${because}`)).toBe(1);
  };

  test("the Local save is missing", () =>
    blockedBecause("local-save", { localSave: "no-save" }));

  test("the Local save cannot be read", () =>
    blockedBecause("local-save", { localSave: "no-worker" }));

  test("the Heartbeat is older than the process", () =>
    blockedBecause("no-character", { nobodyPicked: true }));

  test("the main menu", () =>
    blockedBecause("main-menu", {}, (s) => s.toMainMenu()));

  test("a Local save that is back in time counts", async () => {
    const { sim, queue } = await during((s) => s.freeze(), {
      localSave: "unreadable",
    });
    await advance(2 * MIN);
    sim.setLocalSave(null);
    await advance(PROVEN_BY - 2 * MIN);
    expect(queue.activity()).toMatchObject({ reason: { kind: "frozen" } });
  });
});

describe("a Run that ends before the 10 s are over", () => {
  /** A Run that waits 3 s for something, then ends as said. */
  const short = (how: "completes" | "fails") => ({
    short: {
      recurring: false,
      run: async ({ game, onExit }: ScriptContext<unknown[]>) => {
        onExit((g) => g.click({ x: 2, y: 2 }));
        await game.waitFor(NOWHERE, { timeoutMs: 3 * SEC });
        if (how === "fails") {
          throw new Error("seen nothing");
        }
      },
    },
  });

  for (const how of ["fails", "completes"] as const) {
    test(`${how} on a frozen game: the 10 s are waited out, then the check decides`, async () => {
      const { sim, queue } = setUp({}, short(how));
      sim.freeze();
      queue.enqueue("short");
      await advance(9 * SEC);
      expect(queue.published).toEqual([]);
      expect(queue.ends).toEqual([]);
      await advance(3 * SEC);
      expect(queue.activity()?.kind).toBe("checking");
      await advance(PROVEN_BY);
      expect(queue.ends).toMatchObject([{ outcome: "cancelled" }]);
      expect(queue.notices()).toHaveLength(1);
      expect(sim.inputs).toEqual([]);
    });
  }

  test("completes, and no proof is possible: its own outcome, no notice, no cleanup, then blocked", async () => {
    const { sim, queue } = setUp({ localSave: "no-save" }, short("completes"));
    sim.freeze();
    queue.enqueue("short");
    queue.enqueue("busy");
    await advance(PROVEN_BY);
    expect(queue.ends).toMatchObject([{ id: "short", outcome: "completed" }]);
    expect(queue.notices()).toEqual([]);
    expect(queue.activity()).toMatchObject({ reason: { kind: "no-proof" } });
    expect(queue.engine.get().queue.map((i) => i.scriptName)).toEqual(["busy"]);
    expect(queue.starts).toEqual(["short"]);
    expect(sim.inputs).toEqual([]);
  });

  test("fails, and no proof is possible: it counts as cut off", async () => {
    const { sim, queue } = setUp({ localSave: "no-save" }, short("fails"));
    sim.freeze();
    queue.enqueue("short");
    await advance(PROVEN_BY);
    expect(queue.ends).toMatchObject([{ outcome: "cancelled" }]);
    expect(queue.notices()).toMatchObject([{ kind: "ended" }]);
    expect(sim.inputs).toEqual([]);
  });

  test("fails in a healthy game: held for one look 1.1 s later, then its own outcome", async () => {
    const { sim, queue } = setUp({}, short("fails"));
    queue.enqueue("short");
    await advance(10 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "failed" }]);
    expect(queue.ends[0]!.at - START).toBeWithin(4.1 * SEC, 4.5 * SEC);
    expect(sim.inputs.map((i) => i.op)).toEqual(["click"]);
  });

  test("completes in a healthy game: not held", async () => {
    const { queue } = setUp({}, short("completes"));
    queue.enqueue("short");
    await advance(10 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "completed" }]);
    expect(queue.ends[0]!.at - START).toBeLessThan(3.2 * SEC);
  });

  test("completes when the picture stood for under 1.1 s: not held", async () => {
    const { sim, queue } = setUp({}, short("completes"));
    queue.enqueue("short");
    await advance(2.2 * SEC);
    sim.freeze();
    await advance(1.2 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "completed" }]);
  });

  test("a stall that ends within the 10 s: its own outcome counts", async () => {
    const { sim, queue } = setUp({}, short("fails"));
    sim.stall(7 * SEC);
    queue.enqueue("short");
    await advance(9 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "failed" }]);
    expect(queue.published).toEqual([]);
  });

  test("cancelled: never held", async () => {
    const { sim, queue } = setUp({}, short("fails"));
    sim.freeze();
    const id = queue.enqueue("short");
    await advance(2 * SEC);
    sim.playerActs();
    queue.engine.remove(id);
    await advance(0.2 * SEC);
    expect(queue.ends).toMatchObject([{ outcome: "cancelled" }]);
    expect(queue.published).toEqual([]);
  });
});

describe("stop and pause", () => {
  for (const act of ["remove", "pause"] as const) {
    test(`${act} ends the wait at once`, async () => {
      const { sim, queue } = await during((s) => s.freeze());
      await advance(MIN + 1);
      expect(queue.activity()?.kind).toBe("checking");
      sim.playerActs();
      if (act === "remove") {
        queue.engine.remove(queue.engine.get().runningItem!.itemId);
      } else {
        queue.engine.pause();
      }
      await advance(1);
      expect(queue.ends).toMatchObject([{ outcome: "cancelled" }]);
      expect(queue.activity()).toBeNull();
      const looks = sim.looksAt.length;
      await advance(10 * MIN);
      expect(sim.looksAt).toHaveLength(looks);
      expect(queue.block.isBlocked()).toBe(false);
    });
  }

  test("stop while an ended Run is held", async () => {
    const { sim, queue } = setUp(
      {},
      {
        fails: async ({ game }) => {
          await game.look(NOWHERE);
          throw new Error("no");
        },
      }
    );
    sim.freeze();
    const id = queue.enqueue("fails");
    await advance(20 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
    sim.playerActs();
    queue.engine.remove(id);
    await advance(1);
    expect(queue.engine.get()).toMatchObject({ engineState: "idle" });
    expect(queue.activity()).toBeNull();
  });

  test("the item after a stopped one is checked on the same picture", async () => {
    const { sim, queue } = await during((s) => s.freeze());
    await advance(MIN);
    queue.enqueue("busy");
    sim.playerActs();
    queue.engine.remove(queue.engine.get().runningItem!.itemId);
    await advance(3 * SEC);
    expect(queue.activity()?.kind).toBe("checking");
  });
});

describe("the Blocked Queue's look", () => {
  const frozen = async () => {
    const both = await during((s) => s.freeze());
    await advance(PROVEN_BY);
    expect(both.queue.activity()?.kind).toBe("blocked");
    return both;
  };

  test("the same process and Frame: the same frozen game, with one Frame", async () => {
    const { sim, queue } = await frozen();
    const looks = sim.looksAt.length;
    queue.block.lookNow();
    await advance(2 * SEC);
    expect(sim.looksAt.length - looks).toBe(1);
    expect(queue.block.isBlocked()).toBe(true);
  });

  test("it moves by itself: logged as a false proof, once, and the item starts over", async () => {
    const { sim, queue } = await frozen();
    sim.wake();
    queue.block.lookNow();
    await advance(5 * SEC);
    expect(said("FALSE PROOF")).toBe(1);
    expect(queue.starts).toEqual(["busy", "busy"]);
    expect(queue.activity()).toBeNull();
  });

  test("the player restarted it: no false proof", async () => {
    const { sim, queue } = await frozen();
    sim.playerRestarts();
    queue.block.lookNow();
    await advance(5 * SEC);
    expect(said("FALSE PROOF")).toBe(0);
    expect(queue.starts).toEqual(["busy", "busy"]);
  });
});

describe("a recorded Run", () => {
  test("keeps the calls and nothing of the wait", async () => {
    const folder = mkdtempSync(join(tmpdir(), "freeze-recording-"));
    try {
      const { sim, queue } = setUp(
        {},
        {
          twice: async ({ game }) => {
            await game.waitFor(NOWHERE, { timeoutMs: 12 * SEC });
            await game.click({ x: 1, y: 1 });
          },
        }
      );
      sim.stall(MIN);
      queue.enqueue("twice", folder);
      await advance(2 * MIN);
      jest.useRealTimers();
      while (queue.engine.get().runningItem !== null) {
        await new Promise((r) => setTimeout(r, 5));
      }
      const { steps } = await loadRecording(folder);
      expect(steps.map((s) => s.looks.map((l) => l.op))).toEqual([["waitFor"]]);
      expect(steps[0]!.input).toMatchObject({ op: "click" });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("the sim", () => {
  test("fails at input during a check, at a close and at a start", async () => {
    const sim = createGameSim();
    const game = sim.game();
    sim.freeze();
    await game.look(NOWHERE);
    await advance(11 * SEC);
    await game.look(NOWHERE);
    await expect(game.click({ x: 1, y: 1 })).rejects.toThrow("forbidden");
    const run = { runId: "r", token: createCancellationToken() };
    await expect(
      sim.control.closeGame(run, {
        process: { id: 7, startedAt: 1 },
        frame: "a",
      })
    ).rejects.toThrow("forbidden");
    await expect(sim.control.startGame(run)).rejects.toThrow("forbidden");
    expect(sim.takeFaults()).toHaveLength(3);
  });
});
