// The fill by holding the Cook button (#829), on the stand-in station.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, parseBoard } from "@/shared/sushi/board";
import { fuelCost } from "@/shared/sushi/optimizer";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { ClickOptions, Point } from "../../../game/game";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { COOK_BUTTON, createCookMemory, runCookRound } from "./cook";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import { stationSim, type StationSimSpec } from "./testing/station-sim";
import { recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-hold-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const COOK_TIER = 4;
const COST = fuelCost(COOK_TIER);
/** One press, not held. */
const PRESS = SUSHI_CLICK_OPTIONS.holdTime;
const holdFor = (cooks: number): number => Math.ceil((cooks / 15) * 1000);

/** Fills a Board of `empty` empty Slots, with no Wind, up to its Merges. */
const fill = async (
  empty: number,
  {
    fuel = empty + 0.5,
    readsFuel = false,
    upgrades = {},
    others = ["9"],
    merges = false,
    ...sim
  }: {
    /** The Cooks the Save's fuel pays for. */
    fuel?: number;
    /** The fuel line reads, and shows the fuel the game has. */
    readsFuel?: boolean;
    upgrades?: Record<number, number>;
    /** The sushi on the Board before the empty Slots. */
    others?: readonly string[];
    /** Plays the whole Cycle, with its Bursts; else only the first fill. */
    merges?: boolean;
  } & Partial<
    Pick<
      StationSimSpec,
      | "barShows"
      | "cooksAs"
      | "cooksPerSecond"
      | "fuelCooks"
      | "fuelGained"
      | "lateCooks"
      | "takesCook"
    >
  > = {}
) => {
  const slots = [...others, ...Array<string>(empty).fill(".")];
  const rows = Array.from({ length: Math.ceil(slots.length / 15) }, (_, r) =>
    slots.slice(r * 15, r * 15 + 15).join(" ")
  );
  const token = createCancellationToken();
  const save = saveRead(dir, {
    rows,
    cookTier: COOK_TIER,
    highestTierEver: 63,
    // Fuel Capacity, so the cap holds a whole fill's fuel.
    upgrades: { 43: 1, 6: 3, 1: 200, 2: 200, 3: 200, 4: 200, ...upgrades },
    fuel: fuel * COST,
  });
  const replay = createReplayGame(recording([], [save]), { token });
  const station = stationSim(replay.game, {
    board: parseBoard(rows),
    cookTier: COOK_TIER,
    context: defaultContext(63, { wind: false, comboMeter: false }),
    ...(readsFuel ? { fuelCooks: fuel, fuelCost: COST } : {}),
    ...sim,
  });
  const { game } = station;
  let t = 5_000;
  const lines: string[] = [];
  /** The presses of the Cook button, a list for each fill between Bursts. */
  const fills: number[][] = [];
  let dragsBefore = 0;
  const filled: { sushi: number | null } = { sushi: null };
  const cooksNow = () => station.inputs.filter((i) => i === "cook").length;
  const memory = createCookMemory();
  const summary = await runCookRound({
    game: {
      ...game,
      click: async (point: Point, options?: ClickOptions) => {
        t += options?.holdTime ?? 0;
        await game.click(point, options);
        if (point === COOK_BUTTON) {
          const drags = station.inputs.filter((i) => / \d+>\d+$/.test(i));
          if (drags.length > dragsBefore || fills.length === 0) {
            fills.push([]);
          }
          dragsBefore = drags.length;
          fills.at(-1)!.push(options?.holdTime ?? 0);
        }
      },
    },
    save: bindSave(replay.save, token),
    token,
    settings: { letScriptPickCookTier: false, limitGameWindow: true },
    overlay: createUpgradeOverlay(),
    memory,
    log: (_, msg) => lines.push(msg),
    now: () => t,
    wait: async (ms) => {
      t += ms;
    },
    // Up to the Merges, as the Spice Script plays a round.
    ...(merges
      ? {}
      : {
          onFilled: async ({ read }) => {
            filled.sushi = read.board.positions.filter(
              (p) => p.kind === "slot" && p.sushi !== null
            ).length;
          },
        }),
  });
  return {
    summary,
    memory,
    lines: lines.join("\n"),
    /** The Cooks the game made, and how long each press was held. */
    cooks: cooksNow(),
    holds: station.holds,
    fills,
    /** The sushi on the Board `onFilled` got. */
    filled: filled.sushi,
  };
};

describe("the fill holds the Cook button (#829)", () => {
  test("one press that is read, then one hold for the Slots left", async () => {
    const at = await fill(12);
    expect(at.holds).toEqual([PRESS, holdFor(11)]);
    expect(at.cooks).toBe(12);
    expect(at.summary.cooks).toBe(at.cooks);
    expect(at.lines).toContain("11 by holding the Cook button once");
  });

  test("a long fill takes holds of 3 s at most, each followed by a read", async () => {
    const at = await fill(100);
    expect(at.holds).toEqual([PRESS, 3000, 3000, holdFor(9)]);
    expect(at.cooks).toBe(100);
    expect(at.summary.cooks).toBe(at.cooks);
  });

  test("the hold is sized from the fuel when that ends before the Slots", async () => {
    const at = await fill(12, { fuel: 6.5, fuelCooks: 6 });
    expect(at.holds).toEqual([PRESS, holdFor(5)]);
    expect(at.summary.cooks).toBe(6);
    expect(at.lines).not.toContain("showed no sushi");
  });

  test("two Slots left are two single presses", async () => {
    expect((await fill(3)).holds).toEqual([PRESS, PRESS, PRESS]);
  });

  test("a Cook off the Cook tier is seen at the first press: no hold", async () => {
    const at = await fill(12, { cooksAs: COOK_TIER - 1 });
    expect(at.holds).toEqual([PRESS]);
    expect(at.cooks).toBe(1);
    expect(at.lines).toContain("below the Cook tier 4");
  });

  test("a hold the game did not take: read back, one press to see that it Cooks, and held again", async () => {
    const at = await fill(12, { takesCook: (n) => n !== 2 });
    expect(at.holds).toEqual([PRESS, holdFor(11), PRESS, holdFor(10)]);
    expect(at.cooks).toBe(12);
    expect(at.summary.cooks).toBe(at.cooks);
    expect(at.lines).toContain("showed no sushi");
  });

  test("a game that takes no more input: a few tries, then it stops", async () => {
    const at = await fill(12, { takesCook: (n) => n === 1 });
    expect(at.cooks).toBe(1);
    expect(at.holds).toEqual([PRESS, holdFor(11), PRESS]);
    expect(at.lines).toContain("no more Cooks this Cycle");
  });

  test("a game that does not repeat a held button: single presses from there", async () => {
    const at = await fill(12, { cooksPerSecond: 0 });
    expect(at.holds.filter((ms) => ms > PRESS)).toHaveLength(1);
    expect(at.cooks).toBe(12);
    expect(at.lines).toContain("single presses from here");
  });

  test("less fuel in the game than counted: the Cooks are the ones read", async () => {
    const at = await fill(12, { fuelCooks: 5 });
    expect(at.cooks).toBe(5);
    expect(at.summary.cooks).toBe(5);
  });

  test("a Cook that shows after the read behind its hold is counted by the next read", async () => {
    const at = await fill(100, { lateCooks: () => 1 });
    expect(at.cooks).toBe(100);
    expect(at.summary.cooks).toBe(at.cooks);
  });

  test("the hold is sized from the Slots when they end before the fuel", async () => {
    const at = await fill(12, { fuel: 40.5, readsFuel: true });
    expect(at.holds).toEqual([PRESS, holdFor(11)]);
  });

  test("the last Cook shows late and the fuel is out: it is counted", async () => {
    const at = await fill(30, {
      fuel: 20.5,
      readsFuel: true,
      lateCooks: () => 1,
    });
    expect(at.cooks).toBe(20);
    expect(at.summary.cooks).toBe(20);
    expect(at.filled).toBe(21);
  });

  test("a whole hold shows late and the fuel is out: it is counted, and no Cook is called missed", async () => {
    const at = await fill(30, {
      fuel: 20.5,
      readsFuel: true,
      lateCooks: () => Infinity,
    });
    expect(at.cooks).toBe(20);
    expect(at.summary.cooks).toBe(20);
    expect(at.filled).toBe(21);
    expect(at.lines).not.toContain("showed no sushi");
  });

  test("the last Cook shows late, the fuel line does not read, and a wrong Tier ends the fill: it is counted", async () => {
    const at = await fill(30, {
      fuel: 20.5,
      cooksAs: (n) => (n === 1 ? COOK_TIER : COOK_TIER - 1),
      lateCooks: () => 1,
    });
    expect(at.cooks).toBe(20);
    expect(at.summary.cooks).toBe(20);
    expect(at.filled).toBe(21);
  });

  test("the fuel that came during a hold is read after it, and sizes the next one", async () => {
    const at = await fill(100, {
      fuel: 60.5,
      readsFuel: true,
      fuelGained: (hold) => (hold === 1 ? 10 : 0),
    });
    // 60 less the press and the 45 of the first hold, and the 10 that came.
    expect(at.holds).toEqual([PRESS, 3000, holdFor(24)]);
    expect(at.summary.cooks).toBe(70);
  });

  test("a wrong Tier in the middle of a hold ends the fill", async () => {
    const at = await fill(100, {
      cooksAs: (n) => (n < 10 ? COOK_TIER : COOK_TIER - 1),
    });
    expect(at.holds).toEqual([PRESS, 3000]);
    expect(at.lines).toContain("below the Cook tier 4");
  });

  test("three lost holds: only single presses from there", async () => {
    const at = await fill(12, { takesCook: (n) => ![2, 4, 6].includes(n) });
    expect(at.holds).toEqual([
      PRESS,
      holdFor(11),
      PRESS,
      holdFor(10),
      PRESS,
      holdFor(9),
      ...Array<number>(9).fill(PRESS),
    ]);
    expect(at.summary.cooks).toBe(12);
  });

  test("a hold cut short to one Cook, after one that repeated, is no sign that the game does not repeat", async () => {
    const at = await fill(60, {
      // The game's fuel ends one Cook into the second hold, and comes again.
      fuel: 60.5,
      fuelCooks: 47,
      fuelGained: (hold) => (hold === 2 ? 20 : 0),
    });
    expect(at.holds).toEqual([PRESS, 3000, holdFor(14), holdFor(13)]);
    expect(at.summary.cooks).toBe(60);
    expect(at.lines).not.toContain("single presses from here");
  });

  describe("with the Cook bonus owned, a Cook does not tell the bar's Tier", () => {
    const upgrades = { 7: 1 };

    test.each([
      ["below", COOK_TIER - 1, COOK_TIER],
      ["above", COOK_TIER + 1, COOK_TIER + 1],
    ])(
      "a bar one Tier %s, whose first Cook looks right: seen before the first hold",
      async (_, bar, first) => {
        const at = await fill(30, {
          upgrades,
          barShows: (n) => (n === 1 ? COOK_TIER : bar),
          cooksAs: (n) => (n === 1 ? first : bar),
        });
        expect(at.holds).toEqual([PRESS]);
        expect(at.cooks).toBe(1);
        expect(at.memory.cookTier?.tier).toBe(bar);
        expect(at.lines).toContain(`the fuel bar shows Tier ${bar}`);
      }
    );

    test("a bar on the Cook tier: held after one press", async () => {
      const at = await fill(12, {
        upgrades,
        cooksAs: (n) => COOK_TIER + (n % 2),
      });
      expect(at.holds).toEqual([PRESS, holdFor(11)]);
      expect(at.summary.cooks).toBe(12);
    });

    test("a bar that does not read: single presses only", async () => {
      const at = await fill(6, {
        upgrades,
        barShows: (n) => (n === 1 ? COOK_TIER : null),
      });
      expect(at.holds).toEqual(Array(6).fill(PRESS));
      expect(at.summary.cooks).toBe(6);
    });
  });

  test("each fill of a Cycle starts with one press that is read", async () => {
    const at = await fill(16, { merges: true, fuel: 60.5, readsFuel: true });
    const held = at.fills.filter((f) => f.some((ms) => ms > PRESS));
    expect(held.length).toBeGreaterThan(1);
    expect(held.map((f) => f[0])).toEqual(held.map(() => PRESS));
  });
});
