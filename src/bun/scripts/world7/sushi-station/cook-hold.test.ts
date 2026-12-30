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
    lateOnes = false,
    ...sim
  }: {
    /** The Cooks the Save's fuel pays for. */
    fuel?: number;
    /** The last Cook of each hold shows only after the read behind it. */
    lateOnes?: boolean;
  } & Partial<
    Pick<
      StationSimSpec,
      "cooksAs" | "cooksPerSecond" | "fuelCooks" | "takesCook"
    >
  > = {}
) => {
  const slots = ["9", ...Array<string>(empty).fill(".")];
  const rows = Array.from({ length: Math.ceil(slots.length / 15) }, (_, r) =>
    slots.slice(r * 15, r * 15 + 15).join(" ")
  );
  const token = createCancellationToken();
  const save = saveRead(dir, {
    rows,
    cookTier: COOK_TIER,
    highestTierEver: 63,
    // Fuel Capacity, so the cap holds a whole fill's fuel.
    upgrades: { 43: 1, 6: 3, 1: 200, 2: 200, 3: 200, 4: 200 },
    fuel: fuel * COST,
  });
  const replay = createReplayGame(recording([], [save]), { token });
  const station = stationSim(replay.game, {
    board: parseBoard(rows),
    cookTier: COOK_TIER,
    context: defaultContext(63, { wind: false, comboMeter: false }),
    ...sim,
  });
  const { game } = station;
  let t = 5_000;
  let late = false;
  const lines: string[] = [];
  const cooksNow = () => station.inputs.filter((i) => i === "cook").length;
  const memory = createCookMemory();
  const summary = await runCookRound({
    game: {
      ...game,
      click: async (point: Point, options?: ClickOptions) => {
        const holdTime = options?.holdTime ?? 0;
        t += holdTime;
        late = lateOnes && point === COOK_BUTTON && holdTime > PRESS;
        await game.click(
          point,
          late ? { ...options, holdTime: holdTime - 1000 / 15 } : options
        );
      },
      readSlots: async (request) => {
        const read = await game.readSlots(request);
        if (late) {
          late = false;
          await game.click(COOK_BUTTON, SUSHI_CLICK_OPTIONS);
          station.holds.pop();
        }
        return read;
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
    onFilled: async () => {},
  });
  return {
    summary,
    memory,
    lines: lines.join("\n"),
    /** The Cooks the game made, and how long each press was held. */
    cooks: cooksNow(),
    holds: station.holds,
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
    const at = await fill(100, { lateOnes: true });
    expect(at.cooks).toBe(100);
    expect(at.summary.cooks).toBe(at.cooks);
  });
});
