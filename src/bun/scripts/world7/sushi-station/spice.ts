// The Spice Script's work (ADR 0120): one use of one Shaker, the one it is
// asked for, on the Board as it is. It buys, Cooks and moves nothing. Whether
// the use gains something now is the rule of the Dashboard alert too, but on
// what the screen shows.

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import { stationModelFromSave } from "@/shared/sushi/optimizer";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import {
  type ShakerKind,
  shakerFuelOf,
  shakerName,
  shakersOwned,
} from "@/shared/sushi/shakers";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { createBoardReader, sushiSaveOf } from "./board-reader";
import { firstRead } from "./board-start";
import { type CookMemory, cookMemory, fuelNow } from "./cook";
import { judgeTimedOutWait } from "./frozen";
import { fuelAtLeast, readFuel } from "./fuel-text";
import { useShaker } from "./shakers";
import { upgradeOverlay } from "./shop";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { createStepLog, need, onSushiTab, StationStop } from "./station-stop";

export type SpiceRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  log: StationLog;
  /** Called right before the Shaker is clicked, with the time. */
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
  const { log, inItsWords } = createStepLog(run.log, "sushi-spice");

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
    const model = stationModelFromSave({
      ...station,
      upgradeLevels: [...levels],
    });
    const shown = await readFuel(run.game);
    run.token.throwIfCancelled();
    const outcome = await useShaker(
      {
        game: run.game,
        reader,
        read,
        log,
        now,
        onSend: () => run.onSend?.(now()),
        inputs: {
          owned,
          discovery: save.discovery,
          fuel: shakerFuelOf(
            levels,
            station.doubledUpgrades,
            model,
            read.board,
            shown === null
              ? fuelNow(
                  save,
                  run.memory ?? cookMemory,
                  model,
                  read.board,
                  now()
                )
              : Math.min(model.fuelCap, fuelAtLeast(shown))
          ),
        },
      },
      kind
    );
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
