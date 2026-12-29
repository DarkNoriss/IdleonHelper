// The Spice Script's work (ADR 0120): one use of one Shaker, the one it is
// asked for. Salt and Pepper gain on a full Board only, and Cook leaves few
// sushi on it, so for them the Board is filled first by a round of Cook's own
// that stops before the Merges. It buys nothing. Whether the use gains something
// is the rule of the Dashboard alert too, but on what the screen shows, and
// before anything is Cooked.

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import type { Board } from "@/shared/sushi/board";
import {
  type CycleHistory,
  fireModelFromSave,
  knowledgeRateFromSave,
} from "@/shared/sushi/knowledge-rate";
import { emptySlots } from "@/shared/sushi/optimizer";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import { cookTierBy, withCookRateBudget } from "@/shared/sushi/settings";
import {
  isUse,
  type ShakerKind,
  shakerFuelOf,
  shakerName,
  shakerOnFilled,
  shakersOwned,
} from "@/shared/sushi/shakers";
import { plural } from "@/shared/sushi/words";
import type { SushiSettings } from "@/types/scripts";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { CancellationToken } from "../../../utils/cancellation-token";
import type { OnExit } from "../../define-script";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  sushiSaveOf,
} from "./board-reader";
import { firstRead } from "./board-start";
import {
  barTier,
  type CookMemory,
  cookMemory,
  fuelNow,
  runCookRound,
} from "./cook";
import { judgeTimedOutWait } from "./frozen";
import { readFuelBar } from "./fuel-bar";
import { fuelAtLeast, readFuel } from "./fuel-text";
import type { SushiPlanning } from "./planning-thread";
import { readUses, type ShakerOutcome, useShaker } from "./shakers";
import { upgradeOverlay } from "./shop";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { createStepLog, need, onSushiTab, StationStop } from "./station-stop";

const NAME = "sushi-spice";

export type SpiceRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  log: StationLog;
  /** For the fill: the player's Cook tier and Fires. */
  settings?: SushiSettings;
  onExit?: OnExit;
  /** Where the fill is planned; defaults to the thread. */
  planning?: SushiPlanning;
  /** The fill's waits for fuel; as `CookRun.wait`. */
  wait?: (ms: number) => Promise<void>;
  /** Called before the fill and at its end, and right before the Shaker is
   *  clicked, with the time. */
  onSend?: (at: number) => void;
  now?: () => number;
  overlay?: UpgradeOverlay;
  /** What Cook remembers: the fuel, when the line on screen does not read. */
  memory?: CookMemory;
  frameDir?: string;
};

/** Uses `kind` once, in the World 7 town, or says why it waits. Returns whether
 *  it was used. A stop throws why, in the words of its log line. */
export const runSpice = async (
  run: SpiceRun,
  kind: ShakerKind
): Promise<boolean> => {
  const now = run.now ?? Date.now;
  const settings = run.settings ?? {};
  const { log, inItsWords } = createStepLog(run.log, NAME);

  const use = async (): Promise<boolean> => {
    const snapshot = run.save.latest();
    const save = sushiSaveOf(snapshot);
    const station = snapshot === null ? null : parseSushiStation(snapshot.save);
    if (snapshot === null || save === null || station === null) {
      log(
        "error",
        "stop — no Save yet: Spice needs it for the Shakers owned and the Tiers made"
      );
      throw new StationStop("no Save");
    }
    const levels = (run.overlay ?? upgradeOverlay).levels(
      { levels: station.upgradeLevels, receivedAt: snapshot.receivedAt },
      log
    );
    const owned = shakersOwned(levels);
    if (!owned[kind]) {
      log(
        "error",
        `stop — the ${shakerName(kind)} Shaker is not owned (Save): buy it with Upgrade first`
      );
      throw new StationStop("not owned");
    }
    if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
      log(
        "error",
        "stop — Sushi Tier Vision is not owned (Save), so the Board cannot be read: buy it with Upgrade first"
      );
      throw new StationStop("Tier Vision");
    }
    need(await openStation(run.game, run.token, log), "station");
    need(await turnMoveOff(run.game, log), "MOVE");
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
    const read = await firstRead(run.game, reader, log);
    if (read === null) {
      throw new StationStop("Tier Vision");
    }
    // As Cook has it, so the Tier of the fill is the one it cooks.
    const budgeted = {
      ...withCookRateBudget(station, settings),
      upgradeLevels: [...levels],
    };
    const cycles: CycleHistory = { now: now(), summaries: [] };
    const model = fireModelFromSave(
      budgeted,
      cycles,
      knowledgeRateFromSave(budgeted, cycles)
    );
    const memory = run.memory ?? cookMemory;
    const shown = await readFuel(run.game);
    run.token.throwIfCancelled();
    const fuel =
      shown === null
        ? fuelNow(save, memory, model, read.board, now())
        : Math.min(model.fuelCap, fuelAtLeast(shown));
    const fuelOn = (board: Board, left: number) =>
      shakerFuelOf(levels, station.doubledUpgrades, model, board, left);
    const { discovery } = save;
    const useOn = (filled: {
      read: BoardRead;
      reader: BoardReader;
      fuel: number;
    }): Promise<ShakerOutcome> =>
      useShaker(
        {
          game: run.game,
          reader: filled.reader,
          read: filled.read,
          log,
          now,
          onSend: () => run.onSend?.(now()),
          inputs: {
            owned,
            discovery,
            fuel: fuelOn(filled.read.board, filled.fuel),
          },
        },
        kind
      );

    /** Cook's round up to its Merges, then the use. */
    const fillAndUse = async (): Promise<ShakerOutcome> => {
      const panel = await readUses({ game: run.game, log }, kind);
      if (panel === null) {
        return "unread";
      }
      const onBar = (await readFuelBar(run.game)) ?? barTier(save, memory);
      const choice = shakerOnFilled(kind, {
        board: read.board,
        uses: panel.uses,
        owned,
        discovery,
        fuel,
        cookTier: cookTierBy(settings, model, read.board, onBar),
        fuelOn,
      });
      if (!isUse(choice)) {
        log("info", `no ${shakerName(kind)} — ${choice.reason}`);
        return "held";
      }
      log(
        "info",
        `fill — ${shakerName(kind)} goes on a full Board: ${plural(emptySlots(read.board), "Slot")} to Cook into first`
      );
      let outcome: ShakerOutcome = "held";
      run.onSend?.(now());
      try {
        await runCookRound({
          game: run.game,
          save: run.save,
          token: run.token,
          log: run.log,
          name: NAME,
          settings,
          memory,
          now,
          overlay: run.overlay ?? upgradeOverlay,
          ...(run.onExit === undefined ? {} : { onExit: run.onExit }),
          ...(run.wait === undefined ? {} : { wait: run.wait }),
          ...(run.planning === undefined ? {} : { planning: run.planning }),
          ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
          onFilled: async (filled) => {
            outcome = await useOn(filled);
          },
        });
      } finally {
        run.onSend?.(now());
      }
      return outcome;
    };
    const outcome =
      kind !== "saffron" && emptySlots(read.board) > 0
        ? await fillAndUse()
        : await useOn({ read, reader, fuel });
    if (outcome === "unread" || outcome === "unconfirmed") {
      throw new StationStop(outcome);
    }
    log(
      "info",
      outcome === "used"
        ? `done — one ${shakerName(kind)} used`
        : `done — ${shakerName(kind)} not used`
    );
    return outcome === "used";
  };
  try {
    return await use();
  } catch (error) {
    throw inItsWords(error);
  }
};
