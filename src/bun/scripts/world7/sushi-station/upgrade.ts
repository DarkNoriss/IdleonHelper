// The Upgrade Script's work (ADR 0119), once a Run: open the station, read
// the bucks, and buy the best upgrade over and over until none fits above the
// reserve (shop.ts). It Cooks nothing and leaves the Board as it is.

import { parseSushiStation } from "@/parsers/sushi-station";
import {
  type CycleHistory,
  knowledgeRateFromSave,
} from "@/shared/sushi/knowledge-rate";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import { upgradeTerms } from "@/shared/sushi/upgrade-terms";
import { plural } from "@/shared/sushi/words";
import type { SushiSettings } from "@/types/scripts";
import type { Game, Target } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { sushiSaveOf } from "./board-reader";
import { bucksAtLeast, readBucks } from "./bucks-text";
import { comboRecord, type CookMemory, cookMemory } from "./cook";
import { type ShopResult, shopVisit, upgradeOverlay } from "./shop";
import { openStation, type StationLog, turnMoveOff } from "./station";
import { createStepLog, need, StationStop } from "./station-stop";

export type UpgradeRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  settings?: SushiSettings;
  log: StationLog;
  /** Called before the shop's first click and after its last, with the time:
   *  also when nothing is bought. */
  onSend?: (at: number) => void;
  now?: () => number;
  overlay?: UpgradeOverlay;
  /** What Cook remembers: the best Combo it made, for the bucks per hour. */
  memory?: CookMemory;
  /** Doubler mode's Target, or null when there is no template for it. */
  doubler?: Target | null;
  /** Waits between tries for the SUSHI tab; tests pass a no-op. */
  pause?: (ms: number) => Promise<void>;
};

/** Buys upgrades once, in the World 7 town. A stop throws why, in the words of
 *  its log line. */
export const runUpgrade = async (run: UpgradeRun): Promise<ShopResult> => {
  const now = run.now ?? Date.now;
  const { log, inItsWords } = createStepLog(run.log, "sushi-upgrade");
  const buy = async (): Promise<ShopResult> => {
    const snapshot = run.save.latest();
    const save = sushiSaveOf(snapshot);
    const saved = snapshot === null ? null : parseSushiStation(snapshot.save);
    if (snapshot === null || save === null || saved === null) {
      log(
        "error",
        "stop — no Save yet: Upgrade needs it for the levels, the prices and the Research gate"
      );
      throw new StationStop("no Save");
    }
    need(await openStation(run.game, run.token, log), "station");
    need(await turnMoveOff(run.game, log), "MOVE");

    // The Save trails the game by minutes, so the screen has the last word.
    const shown = await readBucks(run.game);
    log(
      "info",
      shown === null
        ? "bucks — the line on screen does not read: counted from the Save"
        : `bucks — the screen shows ${shown.text}`
    );
    const station =
      shown === null ? saved : { ...saved, bucks: bucksAtLeast(shown) };
    const cycles: CycleHistory = { now: now(), summaries: [] };
    run.onSend?.(now());
    const result = await shopVisit({
      game: run.game,
      token: run.token,
      log,
      now,
      station,
      receivedAt: snapshot.receivedAt,
      overlay: run.overlay ?? upgradeOverlay,
      reserveHours: run.settings?.reserveHours ?? 0,
      doubler: run.doubler ?? null,
      extraTerms: upgradeTerms(
        station,
        cycles,
        knowledgeRateFromSave(station, cycles)
      ),
      bestCombo: comboRecord(save, run.memory ?? cookMemory),
      ...(run.pause === undefined ? {} : { pause: run.pause }),
    }).finally(() => run.onSend?.(now()));
    log(
      result.refused > 0 ? "warn" : "info",
      `${result.purchases === 0 ? "bought nothing" : `done — ${plural(result.purchases, "purchase")}`}${result.refused > 0 ? `, ${plural(result.refused, "row")} took no click` : ""}`
    );
    need(result.backOnSushi, "SUSHI tab after shopping");
    return result;
  };
  try {
    return await buy();
  } catch (error) {
    throw inItsWords(error);
  }
};
