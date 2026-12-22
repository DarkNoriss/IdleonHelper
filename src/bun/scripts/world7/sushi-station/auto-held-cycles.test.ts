// Two Cycles under the Fill hold with a Fuel bank that pays for the whole
// fill (ADR 0052), on a small stand-in station that takes the Cooks and the
// drags as the game's rules have it: one held Burst a Cycle, arranged and
// with its stop, the next Cycle at once, the orange Fires kept.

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
import { drag } from "@/shared/sushi/rules";
import type { SushiSettings } from "@/types/scripts";
import type { Game, Point } from "../../../game/game";
import type { RecordedLook } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  type AutoMemory,
  COOK_BUTTON,
  createAutoMemory,
  runAutoCycle,
} from "./auto";
import { boardRequest } from "./board-reader";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import {
  firesLook,
  firePointOf,
  fuelBarLook,
  gloveLook,
  readyLooks,
  recording,
  saveRead,
  slotPoint,
  slotsOf,
  tabLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-held-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;
const COOK_TIER = 4;

/** Every Slot full, in no order: the last Cycle's Cooks filled the Board. */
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

const keyOf = (request: unknown): string => {
  const { until: _, ...plain } = request as Record<string, unknown>;
  return JSON.stringify(plain);
};

/** A station that holds `board`: it answers Auto's looks and takes its Cooks and drags. */
const stationGame = (base: Game, start: Board) => {
  let board = start;
  const inputs: string[] = [];
  const context = defaultContext(63, { wind: true, comboMeter: true });
  const looks = [
    ...readyLooks(),
    tabLook("sushi"),
    gloveLook("off"),
    fuelBarLook(COOK_TIER),
    firesLook(FIRES),
  ];
  const slotAt = (p: Point): number =>
    board.positions.findIndex((_, at) => {
      const s = slotPoint(at);
      return s.x === p.x && s.y === p.y;
    });
  const lookFor = (match: (look: RecordedLook) => boolean): RecordedLook => {
    const look = looks.find(match);
    if (look === undefined) {
      throw new Error("the station has no answer for this look");
    }
    return look;
  };
  const game = {
    ...base,
    look: async (targets: unknown) => {
      const look = lookFor(
        (l) =>
          l.op === "look" &&
          JSON.stringify("targets" in l ? l.targets : l.target) ===
            JSON.stringify(targets)
      );
      return "sightings" in look ? look.sightings : [];
    },
    readSlots: async (request: unknown) => {
      if (keyOf(request) === keyOf(boardRequest())) {
        return slotsOf(formatBoard(board));
      }
      const look = lookFor(
        (l) => l.op === "readSlots" && keyOf(l.request) === keyOf(request)
      );
      return look.op === "readSlots" ? look.result : null;
    },
    readText: async () => ({ text: "?", places: [] }),
    click: async (point: Point) => {
      const at = board.positions.findIndex(
        (p) => p.kind === "slot" && p.sushi === null
      );
      if (point !== COOK_BUTTON || at < 0) {
        inputs.push(`click ${point.x},${point.y}`);
        return;
      }
      inputs.push("cook");
      board = {
        ...board,
        positions: board.positions.map((p, i) =>
          i === at && p.kind === "slot" ? { ...p, sushi: COOK_TIER } : p
        ),
      };
    },
    drag: async (from: Point, to: Point) => {
      const outcome = drag(board, context, slotAt(from), slotAt(to));
      if (outcome.kind === "refused") {
        throw new Error(outcome.reason);
      }
      inputs.push(outcome.kind);
      board = outcome.board;
    },
  } as unknown as Game;
  return { game, inputs, board: () => board };
};

describe("held Cycles with a Fuel bank that pays the fill (ADR 0052)", () => {
  const cycleOn = async (
    start: Board,
    memory: AutoMemory,
    settings: SushiSettings = {}
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(recording([], [saveOf(start)]), { token });
    const station = stationGame(replay.game, start);
    const lines: string[] = [];
    const stops: PlanningRequest[] = [];
    const forecasting: SushiPlanning = {
      answer: (request, t) => {
        stops.push(request);
        return inPlacePlanning.answer(request, t);
      },
      dispose: () => {},
    };
    const cycle = await runAutoCycle({
      game: station.game,
      save: bindSave(replay.save, token),
      token,
      settings: {
        letAutoBuyUpgrades: false,
        letScriptPickCookTier: false,
        ...settings,
      },
      overlay: createUpgradeOverlay(),
      memory,
      log: (_, msg) => lines.push(msg),
      now: () => NOW,
      forecasting,
    });
    return { cycle, lines, stops, station };
  };
  const count = (lines: readonly string[], start: string): number =>
    lines.filter((l) => l.startsWith(`sushi-auto: ${start}`)).length;

  test("the Cooks after the held Burst fill the Board: the Cycle parks and ends, and the next one starts at once, arranges its Burst, gives it a stop and keeps the orange Fires", async () => {
    const save = saveOf(parseBoard(FULL));
    const station = parseSushiStation(
      JSON.parse(readFileSync(save.answer!.file, "utf8"))
    )!;
    expect(stationModelFromSave(station).fuelCap).toBeGreaterThan(
      60 * fuelCost(COOK_TIER)
    );

    let board = parseBoard(FULL);
    const memory = createAutoMemory();
    for (let n = 0; n < 2; n++) {
      const {
        cycle,
        lines,
        stops,
        station: played,
      } = await cycleOn(board, memory);
      board = played.board();
      // One Burst: arranged, its stop asked on the Arrangement's forecast.
      expect(count(lines, "Burst on the full Board — Fill hold")).toBe(1);
      expect(count(lines, "arrange — ") > 0).toBe(true);
      expect(stops).toMatchObject([
        { kind: "burst-stop", burst: { kind: "ends" } },
      ]);
      // No Merge after the Cooks that filled the Board: the park only.
      const lastCook = played.inputs.lastIndexOf("cook");
      expect(lastCook).toBeGreaterThan(played.inputs.indexOf("merge"));
      expect(played.inputs.slice(lastCook)).not.toContain("merge");
      expect(emptySlots(board)).toBe(0);
      expect(cycle.summary).toMatchObject({
        result: "done",
        bottleneck: "fuel",
        fireChanges: [],
        fillWaitMs: 0,
        hold: { kind: "fill", holding: true, filled: 12, owned: 12 },
      });
      expect(cycle.summary.cooks).toBeGreaterThan(0);
      expect(cycle.nextRunAt).toBe(NOW);
      expect(cycle.summary.nextCycleWhy).toBe(
        "the Board is full, so the held Burst goes at once: arranged, and with its stop"
      );
      // No click on a Fire: the orange ones stay orange.
      expect(
        played.inputs.filter((i) => i.endsWith(`,${firePointOf(0).y}`))
      ).toEqual([]);
    }
  });

  test("the limited mode is unchanged: the Burst after the Cooks plays in the same Cycle", async () => {
    const { cycle, lines } = await cycleOn(
      parseBoard(FULL),
      createAutoMemory(),
      {
        limitGameWindow: true,
        letAutoSetFires: false,
      }
    );
    expect(
      count(lines, "Burst on the full Board — Fill hold: the Cooks filled")
    ).toBeGreaterThan(0);
    expect(cycle.summary.fillWaitMs).toBeNull();
  });
});
