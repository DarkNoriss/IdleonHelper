// Two Cook Runs under the Fill hold with a Fuel bank that pays for the whole
// fill (ADR 0052), on a small stand-in station that takes the Cooks and the
// drags as the game's rules have it: one held Burst a Run, sorted and
// with its stop, the orange Fires kept.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE } from "@/parsers/sushi-station-formulas";
import {
  type Board,
  defaultContext,
  formatBoard,
  parseBoard,
} from "@/shared/sushi/board";
import {
  emptySlots,
  FIRE,
  fuelCost,
  stationModelFromSave,
} from "@/shared/sushi/optimizer";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { PlanningRequest } from "@/shared/sushi/planning";
import type { SushiSettings } from "@/types/scripts";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { type CookMemory, createCookMemory, runCookRound } from "./cook";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import { stationSim } from "./testing/station-sim";
import { firePointOf, recording, saveRead } from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-held-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const COOK_TIER = 4;

/** Every Slot full, in no order: the last Run's Cooks filled the Board. */
const FULL = ["20 4 7 4 5 4 8 4 6 4 5 4"];
/** Green under the Tier 20, nearly all the bucks; orange under the rest. */
const FIRES = Array.from({ length: 15 }, (_, c) =>
  c < 1 ? FIRE.barium : FIRE.charcoal
);

/** The Save: the Wind, a bank of over 60 Cooks, and what turns Fires pink. */
const saveOf = (board: Board) =>
  saveRead(dir, {
    rows: formatBoard(board),
    fires: FIRES,
    fuel: 60 * fuelCost(COOK_TIER),
    cookTier: COOK_TIER,
    highestTierEver: 63,
    upgrades: {
      [SUSHI_UPGRADE.tierVision]: 1,
      [SUSHI_UPGRADE.superiorSushiSkillz]: 3,
      [SUSHI_UPGRADE.heatOfTheEastWind]: 1,
      [SUSHI_UPGRADE.comboMeter]: 1,
      [SUSHI_UPGRADE.bariumFirelighter]: 1,
      [SUSHI_UPGRADE.lithiumFirelighter]: 1,
      [SUSHI_UPGRADE.searedKnowledge]: 1,
      // Fuel Capacity IV and V.
      4: 100,
      5: 300,
    },
  });

describe("held Runs with a Fuel bank that pays the fill (ADR 0052)", () => {
  const cycleOn = async (
    start: Board,
    memory: CookMemory,
    settings: SushiSettings = {}
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(recording([], [saveOf(start)]), { token });
    const station = stationSim(replay.game, {
      board: start,
      cookTier: COOK_TIER,
      context: defaultContext(63, { wind: true, comboMeter: true }),
      fires: FIRES,
    });
    const lines: string[] = [];
    const stops: PlanningRequest[] = [];
    const forecasting: SushiPlanning = {
      answer: (request, t) => {
        stops.push(request);
        return inPlacePlanning.answer(request, t);
      },
      dispose: () => {},
    };
    const summary = await runCookRound({
      game: station.game,
      save: bindSave(replay.save, token),
      token,
      settings: {
        letScriptPickCookTier: false,
        ...settings,
      },
      overlay: createUpgradeOverlay(),
      memory,
      log: (_, msg) => lines.push(msg),
      now: () => NOW,
      forecasting,
    });
    return { summary, lines, stops, station };
  };
  const count = (lines: readonly string[], start: string): number =>
    lines.filter((l) => l.startsWith(`sushi-cook: ${start}`)).length;

  test("the Cooks after the held Burst fill the Board: the Run organizes and ends, and the next one sorts its Burst, gives it a stop and keeps the orange Fires", async () => {
    const save = saveOf(parseBoard(FULL));
    const station = parseSushiStation(
      JSON.parse(readFileSync(save.answer!.file, "utf8"))
    )!;
    expect(stationModelFromSave(station).fuelCap).toBeGreaterThan(
      60 * fuelCost(COOK_TIER)
    );

    let board = parseBoard(FULL);
    const memory = createCookMemory();
    for (let n = 0; n < 2; n++) {
      const {
        summary,
        lines,
        stops,
        station: played,
      } = await cycleOn(board, memory);
      board = played.board();
      // One Burst: sorted, its stop asked on the Arrangement's forecast.
      expect(count(lines, "Burst — Fill hold")).toBe(1);
      expect(count(lines, "sort — ") > 0).toBe(true);
      expect(stops).toMatchObject([
        { kind: "burst-stop", burst: { kind: "ends" } },
      ]);
      // No Merge after the Cooks that filled the Board: organized only.
      const lastCook = played.inputs.lastIndexOf("cook");
      expect(lastCook).toBeGreaterThan(
        played.inputs.findIndex((i) => i.startsWith("merge"))
      );
      expect(
        played.inputs.slice(lastCook).filter((i) => i.startsWith("merge"))
      ).toEqual([]);
      expect(emptySlots(board)).toBe(0);
      expect(summary).toMatchObject({
        result: "done",
        bottleneck: "fuel",
        fireChanges: [],
        fillWaitMs: 0,
        hold: { kind: "fill", holding: true, filled: 12, owned: 12 },
      });
      expect(summary.cooks).toBeGreaterThan(0);
      // No click on a Fire: the orange ones stay orange.
      expect(
        played.inputs.filter((i) => i.endsWith(`,${firePointOf(0).y}`))
      ).toEqual([]);
    }
  });

  test("the limited mode is unchanged: the Burst after the Cooks plays in the same Run", async () => {
    const { summary, lines } = await cycleOn(
      parseBoard(FULL),
      createCookMemory(),
      {
        limitGameWindow: true,
        letAutoSetFires: false,
      }
    );
    expect(count(lines, "Burst — Fill hold: the Cooks filled")).toBeGreaterThan(
      0
    );
    expect(summary.fillWaitMs).toBeNull();
  });
});
