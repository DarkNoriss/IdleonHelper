// Organizing the Board (ADR 0119): a Script of its own, and the end of every
// Cook Run. Merging wants the sushi sorted by Tier along the Wind chain's path;
// earning wants the highest Tiers on the best Plate x Fire Slots. So the Slots
// and the Fires are laid, and the sushi put into the Parked layout (ADR 0010).

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import {
  type Board,
  contextFromSave,
  type SushiContext,
} from "@/shared/sushi/board";
import { fillHoldOnly } from "@/shared/sushi/hold";
import {
  type CycleHistory,
  fireModelFromSave,
  knowledgeRateFromSave,
} from "@/shared/sushi/knowledge-rate";
import { parkedLayout } from "@/shared/sushi/optimizer";
import { cookRateBudgetOf, withCookRateBudget } from "@/shared/sushi/settings";
import { planPark } from "@/shared/sushi/sort";
import { plural } from "@/shared/sushi/words";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { noExit, type OnExit } from "../../define-script";
import { type BoardRead, createBoardReader, sushiSaveOf } from "./board-reader";
import { firstRead, parkLayout } from "./board-start";
import {
  type CarriedStep,
  carryOut,
  DROPPED_DRAGS_LIMIT,
  droppedInARow,
  MAX_PLANS,
} from "./carry-out";
import { barTier, type CookRun, cookMemory, fuelNow } from "./cook";
import { judgeTimedOutWait } from "./frozen";
import { readFuelBar } from "./fuel-bar";
import { fuelAtLeast, readFuel } from "./fuel-text";
import { upgradeOverlay } from "./shop";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { createStepLog, need, onSushiTab, StationStop } from "./station-stop";

export type OrganizeBoard = {
  token: CancellationToken;
  log: StationLog;
  /** The Board as read now, with the Fires on screen. */
  board: () => Board;
  contextOf: (board: Board) => SushiContext;
  /** What a Plate and a Fire add. */
  effects: Parameters<typeof parkedLayout>[1];
  /** Carries the steps out from the Board as read, and takes the read after
   *  them; throws when the Run is to stop. */
  carry: (steps: readonly CarriedStep[]) => Promise<void>;
};

/**
 * Moves and Swaps the sushi until the highest Tiers sit on the best Slots,
 * planned again from each read that differs. It never Merges. Returns the
 * drags planned.
 */
export const organizeBoard = async (run: OrganizeBoard): Promise<number> => {
  let planned = 0;
  for (;;) {
    run.token.throwIfCancelled();
    const board = run.board();
    const steps = planPark(
      board,
      run.contextOf(board),
      parkedLayout(board, run.effects).order
    );
    if (steps.length === 0) {
      return planned;
    }
    planned += steps.length;
    run.log(
      "info",
      `organize — ${plural(steps.length, "Move/Swap")} put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first`
    );
    await run.carry(steps);
  }
};

/**
 * Lays the Slots and the Fires and organizes the Board, once, in the World 7
 * town. A stop throws why, in the words of its log line.
 */
export const runOrganize = async (
  run: Omit<CookRun, "planning" | "forecasting" | "wait" | "pause">
): Promise<void> => {
  const now = run.now ?? Date.now;
  const { log, inItsWords } = createStepLog(run.log, "sushi-organize");
  const memory = run.memory ?? cookMemory;
  const settings = run.settings ?? {};
  /** Set when the Run ends on Frozen Frames: its exit cleanups send no input. */
  let endedFrozen = false;
  const onExit: OnExit = (cleanup) =>
    (run.onExit ?? noExit)(async (game) => {
      if (!endedFrozen) {
        await cleanup(game);
      }
    });

  const play = async (): Promise<void> => {
    const snapshot = run.save.latest();
    const save = sushiSaveOf(snapshot);
    const parsed = snapshot === null ? null : parseSushiStation(snapshot.save);
    if (snapshot === null || save === null || parsed === null) {
      log(
        "error",
        "stop — no Save yet: Organize needs it for what the Plates and the Fires add"
      );
      throw new StationStop("no Save");
    }
    const station = withCookRateBudget(parsed, settings);
    const levels = (run.overlay ?? upgradeOverlay).levels(
      { levels: station.upgradeLevels, receivedAt: snapshot.receivedAt },
      log
    );
    need(await openStation(run.game, run.token, log), "station");
    need(await turnMoveOff(run.game, log), "MOVE");
    if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
      log(
        "error",
        "stop — Sushi Tier Vision is not owned (Save), so the Board cannot be read: buy it with Upgrade first"
      );
      throw new StationStop("Tier Vision");
    }
    need(await turnTierVisionOn(run.game, log), "Tier Vision");
    const reader = createBoardReader({
      game: run.game,
      save: run.save,
      log,
      now,
      ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
      onTimedOut: (wait) => judgeTimedOutWait(run.save, wait),
      checkScreen: () => onSushiTab(run.game, log),
    });
    const first = await firstRead(run.game, reader, log);
    if (first === null) {
      throw new StationStop("Tier Vision");
    }

    const cycles: CycleHistory = { now: now(), summaries: [] };
    const model = fireModelFromSave(
      { ...station, upgradeLevels: [...levels] },
      cycles,
      knowledgeRateFromSave(station, cycles)
    );
    const contextOf = (board: Board): SushiContext =>
      contextFromSave({ upgrades: levels, discovery: save.discovery }, board);
    const { windOwned, comboMeterOwned } = contextOf(first.board);
    // The screen has the last word on the Cook tier and the fuel, as in Cook.
    const cookTier = (await readFuelBar(run.game)) ?? barTier(save, memory);
    const shown = await readFuel(run.game);
    const laid = await parkLayout(
      run.game,
      reader,
      first,
      save,
      model,
      settings,
      log,
      onExit,
      {
        cookTier,
        fuel:
          shown === null
            ? fuelNow(save, memory, model, first.board, now())
            : Math.min(model.fuelCap, fuelAtLeast(shown)),
        mittens: upgradeOwned(levels, SUSHI_UPGRADE.movementMittens),
        fillHold: fillHoldOnly({
          windOwned,
          comboMeterOwned,
          priority: settings.priority ?? "auto",
          cookRateBudget: cookRateBudgetOf(settings),
        }),
      }
    );
    if (laid === null) {
      throw new StationStop("Slot layout");
    }

    let read: BoardRead = laid.read;
    let plans = 0;
    let dropped = 0;
    const planned = await organizeBoard({
      token: run.token,
      log,
      board: () => ({ ...read.board, fires: laid.fires }),
      contextOf,
      effects: model,
      carry: async (steps) => {
        if (plans >= MAX_PLANS) {
          log(
            "error",
            `stop — ${MAX_PLANS} plans and the Board is still not organized`
          );
          throw new StationStop("plans");
        }
        plans++;
        const start = read.board;
        const outcome = await carryOut(
          steps,
          read,
          run.game,
          reader,
          () => {},
          { now }
        );
        dropped = droppedInARow(dropped, start, outcome);
        read = outcome.read;
        if (outcome.kind === "mismatch") {
          log("info", outcome.line);
          if (dropped >= DROPPED_DRAGS_LIMIT) {
            log(
              "error",
              `stop — the game took none of the last ${dropped} drags`
            );
            throw new StationStop("dropped");
          }
        }
      },
    });
    log(
      "info",
      planned === 0
        ? "done — the highest sushi already sit on the best Slots"
        : "done — the highest sushi sit on the best Slots"
    );
    need(await turnMoveOff(run.game, log), "MOVE");
  };

  try {
    await play();
  } catch (error) {
    if (error instanceof FrozenFrames) {
      endedFrozen = true;
      memory.cookTier = null;
      memory.fuel = null;
    }
    throw inItsWords(error);
  }
};
