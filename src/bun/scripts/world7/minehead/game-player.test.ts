// A Minehead game that stands, played to its end on a game that plays by the
// rules module and loses or delays clicks (#568, ADR 0075).

import { describe, expect, test } from "bun:test";
import { type GameKit, hit } from "@/shared/minehead/game";
import { replayTurn } from "@/shared/minehead/played-game";
import { gridSize, opponentHp } from "@/shared/minehead/rules";
import type { PlayRule } from "@/shared/minehead/simulator";
import type { GridSize } from "@/shared/minehead/tables";
import {
  accountWith,
  kitWith,
  LIVE,
  LIVE_BASE_DAMAGE,
  RICH,
} from "@/shared/minehead/testing/kits";
import { seeded } from "@/shared/seeded";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { MineheadState } from "@/types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import {
  createGamePlayer,
  InputNotTaken,
  type PlayerDeps,
} from "./game-player";
import type { MineheadAccountNow } from "./minehead-account";
import { createMineheadMemory, NOTHING_KEPT } from "./minehead-memory";
import { createMineheadSim, type SimOptions } from "./testing/minehead-sim";

const GRID = { columns: 7, rows: 4 };
const RULE: PlayRule = {
  attackAfter: 2,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
};

const memoryOf = (stoppedAt: number | null = null) => {
  const states: MineheadState[] = [];
  let kept: MineheadState = { ...NOTHING_KEPT, buyingStoppedAt: stoppedAt };
  const memory = createMineheadMemory((state) => states.push(state), {
    read: () => kept,
    write: (state) => {
      kept = state;
    },
  });
  return { memory, states, kept: () => kept.buyingStoppedAt };
};

type Setup = Partial<SimOptions> & {
  rule?: PlayRule;
  /** What the Save says, when it is not true. */
  savedBase?: number | null;
  savedKit?: GameKit;
  savedGrid?: GridSize;
  kept?: ReturnType<typeof memoryOf>;
  playRule?: PlayerDeps["planning"]["playRule"];
};

const setUp = ({
  rule = RULE,
  savedBase = LIVE_BASE_DAMAGE,
  savedKit,
  savedGrid,
  kept = memoryOf(),
  playRule,
  ...given
}: Setup = {}) => {
  const kit = given.kit ?? LIVE;
  const sim = createMineheadSim({
    grid: GRID,
    baseDamage: LIVE_BASE_DAMAGE,
    ...given,
    kit,
  });
  const logs: string[] = [];
  const frames: string[] = [];
  const asked: { hp: number; revealed: number }[] = [];
  const account: MineheadAccountNow = {
    opponent: given.opponent ?? 3,
    setup: () => ({ grid: savedGrid ?? sim.setup.grid, kit: savedKit ?? kit }),
    baseDamage: savedBase,
    assumed: { combo: false, square166: false, cuts: false },
  };
  const play = () =>
    createGamePlayer(
      {
        game: sim.game,
        wait: sim.wait,
        now: sim.now,
        log: (level, msg) => logs.push(`${level}: ${msg}`),
        memory: kept.memory,
        keepFrame: async (why) => void frames.push(why),
        planning: {
          playRule: async (askedKit, game) => {
            asked.push({ hp: game.hp, revealed: game.turn.revealed });
            return playRule?.(askedKit, game) ?? rule;
          },
        },
      },
      account
    );
  return { sim, logs, frames, asked, kept, play };
};

/** 28 plain tiles of this number, with others at places. */
const tiles = (number: number, others: Record<number, number> = {}) =>
  Array.from({ length: 28 }, (_, i) => others[i] ?? number);

const isTile = ({ what }: { what: string }) => what.startsWith("tile");

describe("plays to the end", () => {
  test("wins a weak Opponent's game and sends nothing after it", async () => {
    const { sim, play, logs } = setUp();
    const player = play();
    expect(await player.toEnd()).toBe("won");
    expect(sim.isWon()).toBe(true);
    expect(sim.sent.at(-1)?.what).toBe("attack");
    expect(logs.filter((line) => /Turn \d+:/.test(line))).toHaveLength(
      sim.attacks.length + (LIVE.lives - sim.state().lives)
    );
  });

  test("loses against one it cannot beat, and says so", async () => {
    const { sim, play } = setUp({ opponent: 20 });
    expect(await play().toEnd()).toBe("lost");
    expect(sim.state().lives).toBe(0);
  });

  test("attacks at once when the Hit beats the Opponent", async () => {
    const { sim, play } = setUp({
      opponent: 0,
      rule: { ...RULE, attackAfter: 20 },
    });
    sim.lay(tiles(7));
    expect(await play().toEnd()).toBe("won");
    expect(sim.sent.filter(isTile)).toHaveLength(1);
  });

  test("asks for the Play rule once a Turn, and not in it", async () => {
    const { sim, play, asked } = setUp({ opponent: 12 });
    await play().toEnd();
    expect(asked).toHaveLength(
      sim.attacks.length + (LIVE.lives - sim.state().lives)
    );
    expect(asked.every(({ revealed }) => revealed === 0)).toBe(true);
  });

  test("sends nothing when there is no worker to ask first", async () => {
    const { sim, play } = setUp({
      playRule: async () => {
        throw new WorkerUnavailableError("gone");
      },
    });
    await expect(play().toEnd()).rejects.toBeInstanceOf(WorkerUnavailableError);
    expect(sim.sent).toEqual([]);
  });
});

describe("one seen input at a time", () => {
  // The last four once took a late press of the button for something else
  for (const seed of [1, 2, 3, 4, 5, 6, 104, 140, 235, 289]) {
    test(`plays through lost and late clicks (${seed})`, async () => {
      const random = seeded(seed);
      const which = seed % 3;
      const kit = [
        { ...LIVE, squareSaves: seed % 2 },
        RICH,
        { ...LIVE, depthCharges: 6, buttonUses: 4, blocks: 2 },
      ][which]!;
      const { sim, play, logs } = setUp({
        kit,
        grid:
          which === 1 ? gridSize(accountWith({ gridExpansion: 11 }))! : GRID,
        opponent: [11, 16, 12][which]!,
        seed,
        saves: random() < 0.6,
        fault: () => {
          const drawn = random();
          return drawn < 0.1
            ? "lost"
            : drawn < 0.2
              ? 200 + 1500 * random()
              : undefined;
        },
        playRule: async () => ({
          attackAfter: 1 + Math.floor(5 * random()),
          spendBlock: random() < 0.5,
          goldenFirst: random() < 0.5,
          button: (["never", "always", "lastLife"] as const)[
            Math.floor(3 * random())
          ]!,
        }),
      });
      const player = play();
      expect(await player.toEnd()).toBe(sim.isWon() ? "won" : "lost");
      // What the Script kept of the game is what the game did
      expect(
        player.played()!.turns.flatMap(({ hit: dealt }) => dealt?.shown ?? [])
      ).toEqual(sim.attacks.map(({ hit: dealt }) => dealt));
      expect(logs.filter((line) => line.includes("does not fit"))).toEqual([]);
    });
  }

  test("sends a lost tile click again to the same tile", async () => {
    const { sim, play } = setUp({
      opponent: 0,
      fault: (click) => (click <= 2 ? "lost" : undefined),
    });
    sim.lay(tiles(7));
    await play().toEnd();
    const clicked = sim.sent.filter(isTile);
    expect(clicked).toHaveLength(3);
    expect(new Set(clicked.map(({ what }) => what)).size).toBe(1);
    const gaps = clicked.slice(1).map(({ at }, i) => at - clicked[i]!.at);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1500);
  });

  test("gives up after six clicks that did nothing, and the game stands", async () => {
    const { sim, play, frames } = setUp({ fault: () => "lost" });
    await expect(play().toEnd()).rejects.toBeInstanceOf(InputNotTaken);
    expect(sim.sent).toHaveLength(6);
    expect(frames).toEqual(["no-input"]);
  });

  test("looks for a Lava message after three, and goes on", async () => {
    let dead = true;
    const { sim, play } = setUp({
      opponent: 0,
      fault: (_, what) => (what === "lava" || !dead ? undefined : "lost"),
    });
    sim.lay(tiles(7));
    sim.watch(() => {
      if (sim.sent.length === 3 && dead) {
        sim.showLava();
      }
      dead &&= !sim.landed.some(({ what }) => what === "lava");
    });
    expect(await play().toEnd()).toBe("won");
    expect(sim.sent.map(({ what }) => what.split(" ")[0])).toEqual([
      "tile",
      "tile",
      "tile",
      "lava",
      "tile",
      "attack",
    ]);
  });

  test("sends no tile click before two reads show the whole new Turn covered", async () => {
    const { sim, play } = setUp({ opponent: 11 });
    await play().toEnd();
    const first = sim.sent.filter(
      ({ what }, i) => isTile({ what }) && sim.sent[i - 1]?.what === "attack"
    );
    expect(first.length).toBeGreaterThan(0);
    // Every click fell in a Turn that takes clicks: none was dropped
    expect(sim.landed).toHaveLength(sim.sent.length);
    for (const click of first) {
      const before = sim.sent[sim.sent.indexOf(click) - 1]!;
      expect(click.at - before.at).toBeGreaterThanOrEqual(3500);
    }
  });

  test("uses the button that shows a Depth Charge until it breaks", async () => {
    const { sim, play } = setUp({
      kit: { ...LIVE, buttonUses: 3 },
      opponent: 11,
      rule: { ...RULE, button: "always" },
      fault: (click) => (click === 1 ? "lost" : undefined),
    });
    const player = play();
    await player.toEnd();
    const presses = player
      .played()!
      .turns.flatMap(({ moves }) => moves)
      .filter(({ move }) => move === "button");
    expect(presses).toHaveLength(3 - sim.state().buttonUses);
    expect(presses.length).toBeGreaterThan(0);
  });
});

describe("square 166", () => {
  const kit = { ...LIVE, squareSaves: 1 };

  test("leaves a silent first tile and clicks another", async () => {
    const { sim, play } = setUp({ kit, opponent: 0 });
    sim.lay(tiles(7, { 0: 0 }));
    const player = play();
    expect(await player.toEnd()).toBe("won");
    expect(sim.sent.filter(isTile).map(({ what }) => what)).toEqual([
      "tile 0",
      "tile 1",
    ]);
    expect(sim.state().blocks).toBe(LIVE.blocks);
    expect(player.played()!.turns[0]!.moves[0]).toEqual({
      move: "saved",
      at: 0,
    });
  });

  test("never clicks a silent tile again, also when it was a lost click", async () => {
    const { sim, play } = setUp({
      kit,
      opponent: 13,
      rule: { ...RULE, attackAfter: 27 },
      fault: (click) => (click === 1 ? "lost" : undefined),
    });
    sim.lay(tiles(1));
    await play().toEnd();
    const inFirst = sim.sent.slice(
      0,
      sim.sent.findIndex(({ what }) => what === "attack")
    );
    expect(inFirst.filter(({ what }) => what === "tile 0")).toHaveLength(1);
    // Three of the 28 may be Depth Charges for all it knows
    expect(inFirst).toHaveLength(26);
  });

  test("keeps the saved tile out also after a stop", async () => {
    const kept = memoryOf();
    const { sim, play } = setUp({ kit, opponent: 0, kept });
    sim.lay(tiles(7, { 0: 0 }));
    // Stopped before any read shows that the tile stays covered
    sim.watch(() => {
      if (sim.sent.length === 1) {
        throw new OperationCancelledError();
      }
    });
    await expect(play().toEnd()).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    sim.unwatch();
    expect(await play().toEnd()).toBe("won");
    expect(sim.sent.filter(({ what }) => what === "tile 0")).toHaveLength(1);
    expect(sim.state().blocks).toBe(LIVE.blocks);
  });
});

describe("what the screen does not tell", () => {
  test("a tile that does not read counts as open and adds nothing", async () => {
    const { sim, play, frames } = setUp({ opponent: 10 });
    sim.lay(tiles(5));
    sim.blur(0);
    const player = play();
    expect(await player.toEnd()).toBe("won");
    expect(player.played()!.turns[0]!.moves[0]).toMatchObject({
      move: "tile",
      tile: null,
    });
    expect(sim.sent.filter(({ what }) => what === "tile 0")).toHaveLength(1);
    expect(frames).toContain("tile-unread");
  });

  test("it was a Depth Charge when a Block or a life went", async () => {
    const { sim, play } = setUp({ opponent: 10 });
    sim.lay(tiles(5, { 0: 0, 1: 0 }));
    sim.blur(0, 1);
    const player = play();
    await player.toEnd();
    expect(player.played()!.turns[0]).toMatchObject({
      moves: [
        { move: "depthCharge", at: 0, took: "block" },
        { move: "depthCharge", at: 1, took: "life" },
      ],
      end: "life",
      lives: LIVE.lives - 1,
    });
  });

  test("without the Hit it attacks and compares the HP's fall", async () => {
    const { sim, play, logs } = setUp({ opponent: 11, hitReads: false });
    const player = play();
    expect(await player.toEnd()).toBe(sim.isWon() ? "won" : "lost");
    const first = player.played()!.turns.find(({ end }) => end === "attack")!;
    expect(first.hit!.shown).toBeNull();
    expect(first.fell).toBe(sim.attacks[0]!.hit);
    expect(logs.some((line) => line.includes("does not fit"))).toBe(false);
  });
});

describe("the Hit against the rules", () => {
  test("a steady factor corrects base damage and stops no buying", async () => {
    const { sim, play, kept } = setUp({
      opponent: 11,
      savedBase: LIVE_BASE_DAMAGE / 2,
    });
    const player = play();
    await player.toEnd();
    expect(player.played()!.baseDamage / LIVE_BASE_DAMAGE).toBeCloseTo(1, 2);
    expect(kept.kept()).toBeNull();
    expect(sim.attacks.length).toBeGreaterThan(1);
  });

  test("one that changes in two Turns stops all buying, and is kept", async () => {
    const { play, kept, logs } = setUp({
      opponent: 12,
      factor: (turn) => 1 + 0.2 * turn,
    });
    await play().toEnd();
    expect(kept.kept()).not.toBeNull();
    expect(logs.filter((line) => line.startsWith("error"))).toHaveLength(1);
    // As after a restart of the app: a new memory over what was kept
    expect(memoryOf(kept.kept()).memory.buyingStoppedAt()).toBe(kept.kept());
  });

  test("one odd Turn does not", async () => {
    const { play, kept } = setUp({
      opponent: 12,
      factor: (turn) => (turn === 2 ? 1.3 : 1),
    });
    await play().toEnd();
    expect(kept.kept()).toBeNull();
  });

  test("a whole game that agrees allows buying again", async () => {
    const kept = memoryOf(1);
    const { play } = setUp({ opponent: 11, kept });
    await play().toEnd();
    expect(kept.kept()).toBeNull();
  });

  test("a game taken over in the middle does not", async () => {
    const kept = memoryOf(1);
    const { sim, play } = setUp({ opponent: 11, kept });
    sim.state().hp *= 0.6;
    await play().toEnd();
    expect(kept.kept()).toBe(1);
  });

  test("more Depth Charges than expected count from then on", async () => {
    const { sim, play, logs } = setUp({
      opponent: 11,
      savedKit: { ...LIVE, depthCharges: 1 },
    });
    sim.lay(tiles(5, { 0: 0, 1: 0 }));
    const player = play();
    await player.toEnd();
    expect(player.played()!.kit.depthCharges).toBeGreaterThanOrEqual(2);
    expect(logs.some((line) => line.includes("more Depth Charges"))).toBe(true);
  });
});

describe("the Hit by the HP's fall, when it does not read", () => {
  test("corrects base damage", async () => {
    const { play, kept } = setUp({
      opponent: 12,
      hitReads: false,
      savedBase: LIVE_BASE_DAMAGE / 2,
    });
    const player = play();
    await player.toEnd();
    expect(player.played()!.baseDamage / LIVE_BASE_DAMAGE).toBeCloseTo(1, 2);
    expect(kept.kept()).toBeNull();
  });

  test("stops all buying when it changes", async () => {
    const { play, kept } = setUp({
      opponent: 12,
      hitReads: false,
      factor: (turn) => 1 + 0.2 * turn,
    });
    await play().toEnd();
    expect(kept.kept()).not.toBeNull();
  });
});

describe("takes over a game", () => {
  test("sees that it was just won, and clicks nothing", async () => {
    const { sim, play } = setUp({ opponent: 0 });
    sim.lay(tiles(5));
    sim.playerOpens(0);
    sim.playerClicks({ x: 579, y: 75 });
    expect(sim.isWon()).toBe(true);
    expect(await play().toEnd()).toBe("won");
    expect(sim.sent).toEqual([]);
  });

  test("goes on with the tiles already open", async () => {
    const { sim, play } = setUp({ opponent: 10 });
    sim.lay(tiles(5));
    sim.playerOpens(3);
    const player = play();
    expect(await player.toEnd()).toBe("won");
    const [first] = player.played()!.turns;
    expect(first!.start.turn).toMatchObject({ revealed: 1, clicked: true });
    expect(first!.moves).toHaveLength(1);
  });

  test("the first Hit shown corrects the Save's base damage before a click", async () => {
    const { sim, play, asked } = setUp({
      opponent: 10,
      savedBase: LIVE_BASE_DAMAGE * 3,
    });
    sim.lay(tiles(5));
    sim.playerOpens(3);
    await play().toEnd();
    expect(asked[0]!.hp * LIVE_BASE_DAMAGE).toBeCloseTo(opponentHp(10), -3);
  });

  test("plays without any base damage until a Hit gives it", async () => {
    const { sim, play } = setUp({ opponent: 11, savedBase: null });
    const player = play();
    expect(await player.toEnd()).toBe(sim.isWon() ? "won" : "lost");
    expect(player.played()!.baseDamage / LIVE_BASE_DAMAGE).toBeCloseTo(1, 2);
  });

  test("remembers its own game after a stop in the middle of a Turn", async () => {
    const kept = memoryOf();
    const { sim, play, logs } = setUp({
      opponent: 12,
      savedBase: LIVE_BASE_DAMAGE * 2,
      kept,
    });
    let isStopped = false;
    sim.watch(() => {
      if (sim.attacks.length === 2 && sim.state().turn.revealed === 1) {
        isStopped = true;
        throw new OperationCancelledError();
      }
    });
    await expect(play().toEnd()).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect(isStopped).toBe(true);
    expect(kept.states.at(-1)?.unfinished).toMatchObject({ turn: 3 });
    sim.unwatch();
    sim.pass(60_000);
    const player = play();
    expect(await player.toEnd()).toBe(sim.isWon() ? "won" : "lost");
    expect(logs.some((line) => line.includes("the app remembers"))).toBe(true);
    expect(logs.filter((line) => line.includes("Turn 3:"))).toHaveLength(2);
    // Measured before, so nothing had to be corrected again
    expect(logs.filter((l) => l.includes("base damage is"))).toHaveLength(1);
  });

  test("does not take another game for the remembered one", async () => {
    const kept = memoryOf();
    const one = setUp({ opponent: 0, kept });
    await one.play().toEnd();
    const other = setUp({ opponent: 11, kept });
    await other.play().toEnd();
    expect(other.logs.some((l) => l.includes("nothing is remembered"))).toBe(
      true
    );
  });

  test("clicks nothing when the grid is not where the Save has it", async () => {
    const { sim, play } = setUp({
      savedKit: LIVE,
      savedGrid: GRID,
      grid: { columns: 6, rows: 4 },
      kit: { ...LIVE, tiles: 24 },
    });
    await expect(play().toEnd()).rejects.toThrow("nothing was clicked");
    expect(sim.sent).toEqual([]);
  });
});

describe("a Lava message", () => {
  test("is closed at the start of a Turn, before a tile is open", async () => {
    const { sim, play } = setUp({ opponent: 0 });
    sim.showLava();
    await play().toEnd();
    expect(sim.sent[0]!.what).toBe("lava");
    expect(sim.isLavaShown()).toBe(false);
  });

  test("is closed in the middle of a Turn clear of ATTACK", async () => {
    const { sim, play } = setUp({ opponent: 10 });
    sim.lay(tiles(5));
    let shown = false;
    sim.watch(() => {
      if (!shown && sim.state().turn.revealed === 2) {
        shown = true;
        sim.showLava();
      }
    });
    await play().toEnd();
    const lava = sim.sent.findIndex(({ what }) => what === "lava");
    expect(sim.sent[lava]!.point.y).toBe(50);
    expect(sim.sent[lava - 1]!.what).not.toBe("attack");
  });
});

describe("a stop", () => {
  for (const after of [1, 2, 3, 4, 5, 6]) {
    test(`acts at once and sends nothing more (after click ${after})`, async () => {
      const { sim, play, logs } = setUp({ opponent: 11 });
      let sent = 0;
      let stoppedAt = 0;
      sim.watch(() => {
        if (sim.sent.length >= after && !sim.token.isCancelled()) {
          sent = sim.sent.length;
          stoppedAt = sim.now();
          sim.token.cancel();
        }
      });
      await expect(play().toEnd()).rejects.toBeInstanceOf(
        OperationCancelledError
      );
      expect(sim.sent).toHaveLength(sent);
      expect(sim.now() - stoppedAt).toBeLessThanOrEqual(100);
      expect(logs.at(-1)).toContain("stopped in it");
    });
  }
});

describe("what is kept of a game", () => {
  test("plays again through the rules to the same Hits", async () => {
    const { sim, play } = setUp({
      kit: kitWith(
        {
          numbas: 9,
          gridExpansion: 7,
          bettahNumbahs: 72,
          extraLives: 2,
          goldenTiles: 6,
          bigHitCombos: 30,
          boomBlocker: 1,
          finalRoundFury: 9,
          multiplierMadness: 3,
          moarMoarMultis: 30,
          tripleCrownHunter: 20,
          crownCraze: 60,
          legalCheatingButton: 3,
          awesomeAdditives: 2,
          alwaysAdding: 20,
          jackpotTime: 200,
          recordBreakingJackpots: 2,
        },
        { square166: 2 }
      ),
      opponent: 17,
      rule: {
        attackAfter: 5,
        spendBlock: true,
        goldenFirst: true,
        button: "always",
      },
    });
    const player = play();
    await player.toEnd();
    // As it is written to the disk and read again
    const played = JSON.parse(JSON.stringify(player.played())) as NonNullable<
      ReturnType<typeof player.played>
    >;
    const attacked = played.turns.filter(({ end }) => end === "attack");
    expect(attacked.length).toBeGreaterThan(2);
    attacked.forEach((turn, i) => {
      const again = hit(played.kit, replayTurn(played.kit, turn));
      expect((again * played.baseDamage) / sim.attacks[i]!.hit).toBeCloseTo(
        1,
        3
      );
    });
    expect(played).toMatchObject({ opponent: 17, takenOver: true });
  });
});
