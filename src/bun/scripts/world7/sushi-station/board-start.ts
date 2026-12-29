// What Cook does on the Board before its first Cook: reads it with Tier
// Vision on, and puts the Slots and the Fires in their places.

import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import type { Board } from "@/shared/sushi/board";
import {
  bottleneck,
  cookTierOnBar,
  describeBottleneck,
  emptySlots,
  FIRE,
  fireRule,
  fuelCost,
  fuelGen,
  type StationModel,
} from "@/shared/sushi/optimizer";
import { settingOn } from "@/shared/sushi/settings";
import {
  hotColumnsOf,
  layoutFires,
  litColumns,
} from "@/shared/sushi/slot-layout";
import { plural } from "@/shared/sushi/words";
import type { SushiSettings } from "@/types/scripts";
import type { Game } from "../../../game/game";
import type { OnExit } from "../../define-script";
import type { BoardRead, BoardReader, SushiSave } from "./board-reader";
import { carryOut } from "./carry-out";
import { fireName, GIFT_CLAIM_COLUMNS, readFires, setFires } from "./fires";
import { arrangeSlots, type SlotMoveCount } from "./slot-layout";
import { STATION_TABS, type StationLog, turnTierVisionOn } from "./station";

/**
 * The first Board read of a Run: most labels missing means Tier Vision is
 * off, so it is clicked on and the Board read again. Null when the labels
 * still do not show (logged).
 */
export const firstRead = async (
  game: Game,
  reader: BoardReader,
  log: StationLog
): Promise<BoardRead | null> => {
  const read = await reader.read();
  if (!read.tierVisionOff) {
    return read;
  }
  if (
    !(await turnTierVisionOn(
      game,
      log,
      "most sushi on the Board showed no Tier label"
    ))
  ) {
    return null;
  }
  const again = await reader.read();
  if (again.tierVisionOff) {
    log(
      "error",
      "stop — most sushi still show no readable Tier label with Tier Vision on"
    );
    return null;
  }
  return again;
};

const columnsText = (columns: readonly number[]): string =>
  columns.length === 0
    ? "no column"
    : `column${columns.length === 1 ? "" : "s"} ${columns.map((c) => c + 1).join(", ")}`;

/** What the Cook Script knows better than the Save at a park: its Cook tier, fuel and levels. */
export type ParkInputs = {
  readonly cookTier: number;
  readonly fuel: number;
  readonly mittens: boolean;
  /** The Fill hold with no Cook rate budget: fuel stays the Bottleneck (ADR 0052). */
  readonly fillHold: boolean;
};

/**
 * A park's Slot layout and Fires (#218, ADR 0010): the Fires read from the
 * screen; with "Let the script set Fires" on, Barium owned and a Save for the fuel,
 * the Fire rule picks them on the Board the Slot moves will make. The Hot
 * Plates go to the columns that will be green. Order: decide `k` and the
 * Fires, make the Slot moves, set the Fires. Returns the Board read after
 * and the Fires as last seen, or null when the Run should stop.
 */
export const parkLayout = async (
  game: Game,
  reader: BoardReader,
  start: BoardRead,
  save: SushiSave | null,
  model: StationModel | null,
  settings: SushiSettings,
  log: StationLog,
  onExit: OnExit,
  inputs?: ParkInputs
): Promise<{
  read: BoardRead;
  fires: number[];
  firesBefore: number[];
  slotMoves: SlotMoveCount;
} | null> => {
  const { fires: shown, giftBanner } = await readFires(game);
  const onScreen: Board = { ...start.board, fires: shown };
  const mittens =
    inputs?.mittens ??
    (save === null
      ? null
      : upgradeOwned(save.upgrades, SUSHI_UPGRADE.movementMittens));
  let target: readonly number[] = shown;
  let hotColumns = hotColumnsOf(onScreen, shown);
  if (!settingOn(settings.letAutoSetFires)) {
    log("info", "Fires left as they are — Let the script set Fires is off");
  } else if (save === null || model === null) {
    log(
      "info",
      "Fires left as they are — no Save, so no fuel and no Bottleneck to set them by"
    );
  } else if (!model.firesOwned.includes(FIRE.barium)) {
    log(
      "info",
      "Fires left as they are — Barium Firelighter is not owned (Save), so no Fire can be green"
    );
  } else {
    const cookTier = inputs?.cookTier ?? cookTierOnBar(save.stats[4]);
    const state = {
      fuel: inputs?.fuel ?? save.stats[0] ?? 0,
      cost: fuelCost(cookTier),
      gen: fuelGen(model, onScreen),
      cap: model.fuelCap,
      emptySlots: emptySlots(onScreen),
      fillHold: inputs?.fillHold === true,
    };
    const b = bottleneck(state);
    // The Plate bands go by the Save's lit set, as the Slot moves do
    // (arrangeSlots plans on the read Board, whose Fires are the Save's).
    const plan = mittens
      ? layoutFires(onScreen, model, b, undefined, litColumns(start.board))
      : { fires: fireRule(onScreen, model, b), hotColumns: [] };
    target = plan.fires.fires;
    hotColumns = [...plan.hotColumns];
    const green = new Set(plan.fires.green.columns);
    const others = [
      ...new Set(target.filter((f, c) => !green.has(c) && f !== FIRE.none)),
    ];
    const changes = target.filter((f, c) => f !== shown[c]).length;
    log(
      "info",
      `Fires — green under ${columnsText(plan.fires.green.columns)} (${(plan.fires.green.share * 100).toFixed(1)}% of sushi bucks)${
        others.length > 0
          ? `, ${others.map(fireName).join("/")} under the rest`
          : ""
      }: ${describeBottleneck(b, state)}; ${changes === 0 ? "already set" : `${plural(changes, "Fire")} to change`}`
    );
  }

  const slotMoves: SlotMoveCount = { done: 0, deferred: 0 };
  const read = await arrangeSlots({
    count: slotMoves,
    game,
    reader,
    read: start,
    hotColumns,
    mittens,
    log,
    onExit,
    clear: (steps, from) => carryOut(steps, from, game, reader, () => {}),
  });
  if (read === null) {
    return null;
  }
  const fires = target.some((f, c) => f !== shown[c])
    ? await setFires(
        game,
        shown,
        [...target],
        model!.firesOwned,
        log,
        giftBanner ? GIFT_CLAIM_COLUMNS : []
      )
    : shown;
  // A lit Fire gone after a click: a click opened something over the station
  // (#244 live pass 2: the daily gift panel). Drags and Cooks would land there.
  if (fires.some((f, c) => f === FIRE.none && shown[c] !== FIRE.none)) {
    const tabs = await game.look(STATION_TABS);
    if (tabs.sushiTab.length === 0 && tabs.upgradeTab.length === 0) {
      log(
        "error",
        "stop — the station is not in view after a Fire click: a click opened something over it"
      );
      return null;
    }
  }
  return { read, fires, firesBefore: [...shown], slotMoves };
};
