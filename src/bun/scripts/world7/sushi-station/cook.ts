// One round of the Cook Script's loop (ADR 0119; cook-loop.ts plays them one
// after the other): the station open, MOVE off, Tier Vision on; read the Board
// and take the Save; Slot layout and Fires; the best Cook tier; Cook and read;
// sort the sushi by Tier going down, so Heat of the East Wind reaches every one
// of them; Merge; Cook into the freed Slots; take the Knowledge levels; MOVE
// off. It buys nothing and uses no Shaker. The Spice Script (ADR 0120) plays a
// round with `onFilled`: up to the sort, and no Merge.
//
// Frozen Frames (#243, frozen.ts): judged on every Board wait that times
// out; a locked or disconnected session plays on (ADR 0016). The hold
// (`@/shared/sushi/hold`): with Heat of the East Wind the Script first Cooks
// the Board full (the Fill hold, #261, ADR 0015) and Cooks `c* - k`; without
// the Wind, with Combo Meter, a full-Board Burst that beats the best Combo is
// played for the record (the Record hold, #252). When the fuel leaves Slots
// empty, the Wind's Burst starts only when it is worth most of one on the full
// Board, else the pairs are kept for more Cooks (ADR 0121); without the Wind the
// Merges are made all the same (ADR 0119).

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/save-lag";
import { arrangementText } from "@/shared/sushi/arrange";
import {
  type Board,
  contextFromSave,
  highestOn,
  type SushiContext,
  TOP_TIER,
  slotName,
  tierLimit,
} from "@/shared/sushi/board";
import {
  type BurstStop,
  type PlanEnd,
  planEndsOf,
} from "@/shared/sushi/burst-stop";
import { consolidation } from "@/shared/sushi/consolidation";
import type {
  BurstStopEnd,
  CycleBottleneck,
  CycleResult,
  CycleSummary,
} from "@/shared/sushi/cycle-summary";
import {
  type BurstMode,
  burstPriority,
  COMBO_RECORD_STAT,
  cookBandLeft,
  cookBandOf,
  burstWaitText,
  fillHoldOnly,
  type Hold,
  HOLD_BUDGET,
  holdName,
  isHeld,
  WIND_PLAN_MERGES,
} from "@/shared/sushi/hold";
import {
  cookBonusTiers,
  creationExp,
  type KnowledgeBank,
  type KnowledgeLevels,
  knowledgeBank,
} from "@/shared/sushi/knowledge";
import {
  type CycleHistory,
  fireModelFromSave,
  knowledgeRateFromSave,
} from "@/shared/sushi/knowledge-rate";
import { saveBoard } from "@/shared/sushi/next-steps";
import {
  bottleneck,
  cookTierOnBar,
  emptySlots,
  fuelCost,
  fuelGen,
  NEXT_CYCLE_MIN_MINUTES,
  autoCookTier,
  cookTierReason,
  cookTierText,
  type StationModel,
} from "@/shared/sushi/optimizer";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import {
  boardProgress,
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  planStepsText,
} from "@/shared/sushi/planner";
import type { ObjectiveSpec } from "@/shared/sushi/planning";
import { type Creation, cookCreation } from "@/shared/sushi/rules";
import {
  cookRateBudgetOf,
  settingOn,
  withCookRateBudget,
} from "@/shared/sushi/settings";
import { planPark } from "@/shared/sushi/sort";
import { plural } from "@/shared/sushi/words";
import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import type { Game, Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import {
  type CancellationToken,
  createCancellationToken,
  delay,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import type { OnExit } from "../../define-script";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  type SushiSave,
  sushiSaveOf,
} from "./board-reader";
import { firstRead, parkLayout } from "./board-start";
import {
  type CarriedStep,
  type ChainCheck,
  carryOut,
  carrySwaps,
  chainLine,
  DROPPED_DRAGS_LIMIT,
  droppedInARow,
  MAX_PLANS,
} from "./carry-out";
import { judgeTimedOutWait } from "./frozen";
import { cookTierClicks, readFuelBar, setFuelBar } from "./fuel-bar";
import { createFuelClock, fuelFloorAtMiss, paceAfterMiss } from "./fuel-clock";
import { type FuelShown, fuelAtLeast, readFuel } from "./fuel-text";
import { knowledgeAfterPark } from "./knowledge-tab";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import { upgradeOverlay } from "./shop";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import {
  createRoundCleanups,
  createStepLog,
  need,
  onSushiTab,
  StationStop,
} from "./station-stop";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";

/** The Cook button (#209). */
export const COOK_BUTTON: Point = { x: 932, y: 203 };
/** How long the read after a Cook waits for the cooked sushi (untested live; tune there). */
export const COOK_WAIT_MS = 1500;
/** Cooks a second while the Cook button is held (#829): one live try, 45 in
 *  3 s. A hold too short for its Cooks is followed by another. */
export const COOK_HOLD_PER_SECOND = 15;
/** The longest hold, ms: the one measured. A read comes after each. */
export const COOK_HOLD_MAX_MS = 3000;
/** Fewer Cooks than this are single presses. */
export const COOK_HOLD_MIN_COOKS = 3;
/** The time the last Cooks of a hold get to show before its read, ms: a
 *  `guess`. One that shows later is waited for when the fuel line shows it
 *  was made, and is counted by the next read in any case. */
export const COOK_HOLD_SETTLE_MS = 200;
/** Holds the game did not take in one round before it presses only. */
export const COOK_HOLDS_LOST_LIMIT = 3;
/**
 * The share of a Cook's cost a Fill hold wait adds on top of it (#293, #244
 * pass 4). On screen the game's generation matched the clock within 1 %,
 * yet a Cook clicked the moment the clock reached its cost missed at the
 * first wait of every Cycle: the game credits fuel in 0.1 s steps, and its
 * time trails the wall clock a little while the window is captured. The
 * margin is paid once a Cycle: the Cook after it leaves it in the clock, so
 * the waits after it are a Cook's fuel each, 0.3 of a Cook ahead. The
 * game trails the formulas by about 1-3 % while the Cook Script works the window, so
 * the margin alone covered about 30 Cooks of a fill (#244 pass 5): the miss
 * it delays teaches the clock that pace (`paceAfterMiss`), and the clock
 * keeps the margin from there on. Since ADR 0041 a Cook the clock holds less
 * than this for reads the fuel on screen first; the margin and the pace are
 * the fallback when the line does not read.
 */
export const COOK_FUEL_MARGIN = 0.3;
/**
 * The share of a Cook's cost a wait adds on top of it when the clock counts
 * from the fuel just read on screen (ADR 0041): only the drift of the wait
 * itself, at most one Cook's generation, which the game gave 1-3 % short of
 * the formulas in soaks 5 and 6. It does not cover the game's pause about
 * every 30 s (ADR 0044): a Cook that waited reads the fuel again before its
 * click instead.
 */
export const READ_FUEL_MARGIN = 0.05;
/**
 * The reads a Cook that waited on the fuel makes before its click, each one
 * after the clock's wait for the cost and `READ_FUEL_MARGIN` from the read
 * before it (ADR 0044). The click goes on the first that shows the cost;
 * after the last, the clock alone decides, as in ADR 0041 (a fuel within a
 * displayed step of the cap may never read as the cost).
 */
export const COOK_CHECK_READS = 3;
/**
 * The share of the generation counted since the fuel line was last read that
 * the clock may have run ahead of the screen (ADR 0046). A Cook the clock
 * covers with its margin still reads first when its lead over the cost is
 * less than this share of that span: the game gave 1-3 % less than the
 * formulas in soaks 5 and 6, more on a starved machine (soak 8, a `guess`),
 * and its pause about every 30 s takes about 1-2 % more (ADR 0044).
 */
export const STALE_FUEL_DRIFT = 0.1;
/**
 * The generation the game's pause about every 30.5 s (ADR 0044) may take
 * from the span between a missed Cook's click and the fuel read after it,
 * in ms of generation: about twice the longest measured (about 0.5 s, soak
 * 7). With `STALE_FUEL_DRIFT` of the span's generation, it bounds how much
 * less than the clock counted the game may have given there (ADR 0049).
 */
export const GAME_PAUSE_MS = 1000;

/**
 * The fuel a missed Cook had at its click, from the fuel `shown` after the
 * miss and the generation `since` the click (before the pace) over `spanMs`
 * (ADR 0049). The game gives at most the formulas' generation, and at least
 * that less its pause and the drift, so the fuel at the click lies between
 * `low` and `high`. A lost click when `low` covers the cost, a short Cook
 * when `high` does not; in between the read cannot tell.
 */
export const fuelAtMissedClick = (miss: {
  shown: FuelShown;
  since: number;
  spanMs: number;
  pace: number;
}): { low: number; high: number } => {
  const share =
    miss.spanMs > 0
      ? Math.min(1, GAME_PAUSE_MS / miss.spanMs + STALE_FUEL_DRIFT)
      : 1;
  return {
    low: Math.max(
      0,
      fuelAtLeast(miss.shown) - Math.max(1, miss.pace) * miss.since
    ),
    high: Math.max(
      0,
      miss.shown.fuel + miss.shown.step - miss.pace * miss.since * (1 - share)
    ),
  };
};
/**
 * The Creations of a carried-out Merge the read Board shows: a Slot at or
 * above the Tier created (a later lift only raises it). A predicted Wind
 * lift the read does not show was not made.
 */
export const shownCreations = (
  step: Pick<CarriedStep, "kind" | "creations">,
  board: Board
): Creation[] =>
  step.kind !== "merge"
    ? []
    : (step.creations ?? []).filter((c) => {
        const p = board.positions[c.position];
        return (
          p?.kind === "slot" && typeof p.sushi === "number" && p.sushi >= c.tier
        );
      });

/** Cook-then-Burst rounds in one Cycle at most; a guard. */
export const MAX_ROUNDS = 50;

/**
 * What the Cook Script knows better than the Save between Cycles: the Cook tier it set
 * on the fuel bar, the fuel it left and the best Combo its own Bursts and
 * Salts made (#252). Each is dropped when a Save shows it or one received a
 * cloud-write interval later still does not (the Save wins).
 */
export type CookMemory = {
  cookTier: { tier: number; at: number } | null;
  fuel: { fuel: number; at: number } | null;
  /** The Knowledge bank the Cook Script left (#251): its Creations' EXP and the levels it took. */
  knowledge: { bank: KnowledgeBank; at: number } | null;
  combo: { combo: number; at: number } | null;
  /**
   * The fuel clock's pace a miss taught (#293): the share of the formulas'
   * generation the game gives while the Cook Script works the window. Kept until the
   * app restarts; the next miss it causes teaches it again.
   */
  pace: number | null;
};

export const createCookMemory = (): CookMemory => ({
  cookTier: null,
  fuel: null,
  knowledge: null,
  combo: null,
  pace: null,
});

/**
 * After a Game restart (#457): what the Cook Script saw or did in the game may be lost, so
 * it is read again from the screen or the Save. The pace is no such fact: it
 * says how the game runs on this machine.
 */
export const forgetGame = ({
  memory = cookMemory,
  overlay = upgradeOverlay,
}: Pick<CookRun, "memory" | "overlay"> = {}): void => {
  Object.assign(memory, { ...createCookMemory(), pace: memory.pace });
  overlay.clear();
};

/** The app's memory, kept across rounds and Runs. */
export const cookMemory: CookMemory = createCookMemory();

export type CookRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  log: StationLog;
  now?: () => number;
  /** Where Frames with Unreadable Slots are kept. */
  frameDir?: string;
  /** The Advisor's settings, read each Cycle from the Run args. */
  settings?: SushiSettings;
  onExit?: OnExit;
  /** Defaults to the app's `upgradeOverlay`. */
  overlay?: UpgradeOverlay;
  /** Defaults to the app's `cookMemory`. */
  memory?: CookMemory;
  /** Waits between looks (the Knowledge tab); defaults to `Bun.sleep`. */
  pause?: (ms: number) => Promise<void>;
  /**
   * The Fill hold's wait for the next Cook's fuel (#267): ends early, by
   * throwing, when the Run is cancelled. Defaults to `delay` on the Run's token.
   */
  wait?: (ms: number) => Promise<void>;
  /**
   * Where the planner, the Record hold and the next steps run (#258, ADR
   * 0014): the Run's planning worker; defaults to the thread.
   */
  planning?: SushiPlanning;
  /**
   * Where a held Burst's stop is forecast while the Burst plays (ADR 0048,
   * 0014): a worker of its own, so the Burst's re-plans never wait behind
   * its seconds of forecasts; defaults to `planning`.
   */
  forecasting?: SushiPlanning;
  /** Counts the Run's Cooks and Merges as the screen shows them, so a stop in
   *  the middle of a round leaves none out. */
  tally?: { cooks: number; merges: number };
  /** Whose Run the log lines are; `sushi-cook` when left out. */
  name?: string;
  /**
   * What to do in place of the Merges, once the Board is Cooked as full as the
   * fuel allows and, full, sorted (the Spice Script, ADR 0120).
   */
  onFilled?: (filled: {
    read: BoardRead;
    reader: BoardReader;
    fuel: number;
  }) => Promise<void>;
};

export type { CycleResult, CycleSummary };
export { COOK_TIER_SUSHI, cookTierClicks } from "./fuel-bar";

const amount = (n: number): string =>
  !Number.isFinite(n)
    ? String(n)
    : Math.abs(n) >= 1e6
      ? n.toExponential(2)
      : `${Math.round(n)}`;

const duration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

/**
 * Where a held Burst stopped and why (ADR 0048): its lift Progress at the
 * stop picked plus the next Burst's forecast, against both played to the
 * forecast's end.
 */
export const burstStopText = (s: BurstStopEnd): string => {
  const against = `against +${amount(s.fullNow)} and +${amount(s.fullNext)} played to the end`;
  const why = `+${amount(s.now)} now and +${amount(s.next)} forecast next`;
  if (s.played < s.plans) {
    return `ran out of Merges after plan ${s.played}, before its stop after plan ${s.plans} of ${s.of} (${why}, ${against})`;
  }
  return s.plans < s.of
    ? `stopped after plan ${s.plans} of ${s.of}: ${why}, ${against}`
    : `played to its end, plan ${s.of} of ${s.of}: ${why}, more than a stop after any of the plans before`;
};

/** The one summary line of a Cycle, rendered from its summary alone. */
export const summaryLine = (s: CycleSummary): string =>
  [
    `${s.result} in ${duration(s.end - s.start)}`,
    `Progress ${amount(s.progressBefore)} -> ${amount(s.progressAfter)}, highest Tier ${s.highestTier}`,
    s.fuel === null
      ? "fuel not reached"
      : `fuel ${amount(s.fuel)}${s.bottleneck === null || s.bottleneck === "none" ? "" : ` (${s.bottleneck === "fuel" ? "fuel" : "Slots"} is the Bottleneck)`}`,
    `${plural(s.cooks, "Cook")}, ${plural(s.merges, "Merge")}, ${plural(s.windLifts, "Wind lift")}`,
    s.creations.length === 0
      ? "no Creation"
      : `Creations ${s.creations.map((c) => `T${c.tier} x${c.count}`).join(" ")}`,
    s.newTiers.length === 0
      ? "no new Tier"
      : `new Tier${s.newTiers.length === 1 ? "" : "s"} ${s.newTiers.map((t) => `T${t}`).join(" ")}`,
    s.cycleCombo === null
      ? "no Combo Meter"
      : `best Combo ${s.cycleCombo} (record ${s.bestComboBefore}${s.bestComboAfter === s.bestComboBefore ? "" : ` -> ${s.bestComboAfter}`})`,
    ...(s.fillWaitMs == null
      ? []
      : [`fill waited ${duration(s.fillWaitMs)} on fuel`]),
    ...(s.hold == null
      ? []
      : [
          `${holdName(s.hold.kind)} ${s.hold.holding ? "on" : "off"}: ${s.hold.filled} of ${s.hold.owned} Slots${s.hold.plannedCombo === null ? "" : `, planned Combo ${s.hold.plannedCombo} against ${s.hold.record}`}`,
        ]),
    ...(s.arrangement == null ? [] : [`Arrangement ${s.arrangement}`]),
    ...(s.burstStops ?? []).map((b) => `held Burst ${burstStopText(b)}`),
    ...(s.consolidation == null
      ? []
      : [
          `Consolidation ${plural(s.consolidation.merges, "Merge")}, Tier limit ${s.consolidation.limitBefore}${s.consolidation.limitAfter === s.consolidation.limitBefore ? "" : ` -> ${s.consolidation.limitAfter}`}`,
        ]),
    ...(s.longestWindChain == null ||
    (s.longestWindChain.predicted === 0 && s.longestWindChain.read === 0)
      ? []
      : [
          `longest Wind chain ${s.longestWindChain.predicted} predicted, ${s.longestWindChain.read} read`,
        ]),
    ...(s.knowledgeLevels.length === 0
      ? []
      : [
          `Knowledge ${s.knowledgeLevels.map((k) => `T${k.tier} +${k.levels}`).join(" ")}`,
        ]),
    ...(s.fireChanges.length === 0
      ? []
      : [`${plural(s.fireChanges.length, "Fire")} changed`]),
    ...(s.slotMoves.done + s.slotMoves.deferred === 0
      ? []
      : [
          `${plural(s.slotMoves.done, "Slot move")}${s.slotMoves.deferred > 0 ? `, ${s.slotMoves.deferred} deferred` : ""}`,
        ]),
    s.unreadable.length === 0
      ? "no Unreadable Slot"
      : `Unreadable Slots ${s.unreadable
          .map(
            (u) => `${slotName(u.position)}${u.frame ? ` (${u.frame})` : ""}`
          )
          .join(" ")}`,
  ].join("; ");

/** The pairs of sushi of one Tier under the Top Tier: without one no Merge
 *  gains anything. */
const pairsOn = (board: Board): number => {
  const count = new Map<number, number>();
  for (const p of board.positions) {
    if (
      p.kind === "slot" &&
      typeof p.sushi === "number" &&
      p.sushi < TOP_TIER
    ) {
      count.set(p.sushi, (count.get(p.sushi) ?? 0) + 1);
    }
  }
  return [...count.values()].reduce((sum, n) => sum + Math.floor(n / 2), 0);
};
const hasPair = (board: Board): boolean => pairsOn(board) > 0;

/** "1 pair is", "3 pairs are". */
export const pairsText = (pairs: number): string =>
  `${plural(pairs, "pair")} ${pairs === 1 ? "is" : "are"}`;

/** A sushi a Cook put on a Slot, as read. */
type Cooked = { at: number; sushi: number | "unreadable" };

/** The first empty Slot in row-major order: where a Cook lands (#207). */
const firstEmpty = (board: Board): number =>
  board.positions.findIndex((p) => p.kind === "slot" && p.sushi === null);

/** The Cook tier the fuel bar shows: the Save's, or the one the Cook Script set since. */
export const barTier = (save: SushiSave, memory: CookMemory): number => {
  const saved = cookTierOnBar(save.stats[4]);
  const set = memory.cookTier;
  if (set === null) {
    return saved;
  }
  if (
    saved === set.tier ||
    save.receivedAt > set.at + CLOUD_WRITE_INTERVAL_MS
  ) {
    memory.cookTier = null;
    return saved;
  }
  return set.tier;
};

/** The best Combo: the Save's, or the higher one the Cook Script made since. */
export const comboRecord = (save: SushiSave, memory: CookMemory): number => {
  const saved = save.stats[COMBO_RECORD_STAT] ?? 0;
  const own = memory.combo;
  if (own === null) {
    return saved;
  }
  if (
    saved >= own.combo ||
    save.receivedAt > own.at + CLOUD_WRITE_INTERVAL_MS
  ) {
    memory.combo = null;
    return saved;
  }
  return own.combo;
};

/**
 * Fuel now, from the Save (or what the Cook Script left, when that is newer) plus what
 * the Board made since, at most the cap. The screen has the last word: a
 * Cook that does not happen means less fuel than its cost.
 */
export const fuelNow = (
  save: SushiSave,
  memory: CookMemory,
  model: StationModel,
  board: Board,
  now: number
): number => {
  const left = memory.fuel;
  const from =
    left !== null && left.at > save.receivedAt
      ? left
      : { fuel: save.stats[0] ?? 0, at: save.receivedAt };
  if (from !== left) {
    memory.fuel = null;
  }
  const hours = Math.max(0, now - from.at) / 3_600_000;
  return Math.min(model.fuelCap, from.fuel + fuelGen(model, board) * hours);
};

/**
 * Cooks, sorts and Merges once, in the World 7 town, and returns what it did. A stop throws why, in the words of its log line.
 */
export const runCookRound = async (run: CookRun): Promise<CycleSummary> => {
  const now = run.now ?? Date.now;
  const start = now();
  const { log, inItsWords } = createStepLog(run.log, run.name ?? "sushi-cook");
  const memory = run.memory ?? cookMemory;
  const overlay = run.overlay ?? upgradeOverlay;
  const settings = run.settings ?? {};
  const planning = run.planning ?? inPlacePlanning;
  const forecasting = run.forecasting ?? planning;
  let progressBefore = 0;
  let progressAfter = 0;
  let cooks = 0;
  let merges = 0;
  let windLifts = 0;
  const created = new Map<number, number>();
  const creationsMade: Creation[] = [];
  const create = (creations: readonly Creation[]): void => {
    for (const c of creations) {
      created.set(c.tier, (created.get(c.tier) ?? 0) + 1);
      creationsMade.push(c);
    }
  };
  let knowledgeLevels: readonly KnowledgeLevels[] = [];
  /** The last carried plan's Board read matched its Prediction. */
  let settled = true;
  let bestCombo: number | null = null;
  let recordBefore = 0;
  /** The Cook tier on the fuel bar as the Cook Script last read or set it (#264). */
  let barAtEnd: number | null = null;
  /** The longest Wind chain of the Cycle's Merges, planned and read (#265). */
  let longestWindChain: CycleSummary["longestWindChain"] = null;
  /** When the Cycle's last drag of a Burst was sent (#265). */
  const drags: { lastAt: number | null } = { lastAt: null };
  const onMerged = (): void => {
    if (run.tally !== undefined) {
      run.tally.merges++;
    }
  };
  /** Logs a carried Merge's Wind chain against its Prediction (#265). */
  const noteChain = (check: ChainCheck): void => {
    longestWindChain = {
      predicted: Math.max(
        longestWindChain?.predicted ?? 0,
        check.predicted.length
      ),
      read: Math.max(longestWindChain?.read ?? 0, check.read.length),
    };
    log(check.firstDiff === null ? "info" : "warn", chainLine(check));
  };
  let holdEnd: CycleSummary["hold"] = null;
  /** How the sushi sat for the held Burst (#272). */
  let arrangement: CycleSummary["arrangement"] = null;
  /**
   * The Arrangement's forecast Burst, split at its plan ends: the next held
   * Burst's stop is weighed on it (ADR 0048); used once.
   */
  let arrangedEnds: readonly PlanEnd[] | null = null;
  /** Where each held Burst stopped (ADR 0048). */
  const burstStops: BurstStopEnd[] = [];
  let consolidationEnd: CycleSummary["consolidation"] = null;
  /** How long the fill waited on fuel; null when it waited for none outside a Fill hold (ADR 0052). */
  let fillWaitMs: number | null = null;
  /** Pairs kept as the Burst did not start (ADR 0121). */
  let pairsKept = 0;
  let isCookUnpaid = false;
  let pressesLost = 0;
  let isStaircase = false;
  let isSlotToBuy = false;
  let highestTier = 0;
  let newTiers: number[] = [];
  let fuelLeft: number | null = null;
  let bottleneckLeft: CycleBottleneck | null = null;
  let fireChanges: CycleSummary["fireChanges"] = [];
  let slotMoves: CycleSummary["slotMoves"] = { done: 0, deferred: 0 };
  let reader: BoardReader | null = null;
  let levels: readonly number[] = [];
  const cleanups = createRoundCleanups(run.onExit, log);
  const { onExit } = cleanups;

  const summarize = (result: CycleResult): CycleSummary => {
    const record = recordBefore;
    const recordAfter = Math.max(record, bestCombo ?? 0);
    const summary: CycleSummary = {
      start,
      end: now(),
      result,
      progressBefore,
      progressAfter,
      highestTier,
      newTiers,
      bestComboBefore: record,
      bestComboAfter: recordAfter,
      cycleCombo: bestCombo,
      fuel: fuelLeft,
      bottleneck: bottleneckLeft,
      cooks,
      merges,
      windLifts,
      creations: [...created]
        .sort(([a], [b]) => a - b)
        .map(([tier, count]) => ({ tier, count })),
      fireChanges,
      slotMoves,
      unreadable: (reader?.unreadableSlots() ?? []).map((u) =>
        u.frame
          ? { position: u.position, frame: u.frame }
          : { position: u.position }
      ),
      knowledgeLevels: [...knowledgeLevels],
      hold: holdEnd,
      arrangement,
      consolidation: consolidationEnd,
      burstStops: [...burstStops],
      cookTier: barAtEnd,
      longestWindChain,
      fillWaitMs,
      pairsKept,
      isCookUnpaid,
      pressesLost,
      isStaircase,
      isSlotToBuy,
    };
    log(summary.unreadable.length > 0 ? "warn" : "info", summaryLine(summary));
    return summary;
  };

  /** The Save the Run plays by; stops it without one. */
  const readSave = () => {
    const snapshot = run.save.latest();
    const save = sushiSaveOf(snapshot);
    const parsed = snapshot === null ? null : parseSushiStation(snapshot.save);
    if (snapshot === null || save === null || parsed === null) {
      log(
        "error",
        "stop — no Save yet: Cook needs it for the upgrades, the fuel and the highest Tier ever"
      );
      throw new StationStop("no Save");
    }
    return { snapshot, save, parsed };
  };

  /** The work in the station, from its opening to MOVE off at its end. */
  const play = async (): Promise<CycleSummary> => {
    const { snapshot, save, parsed } = readSave();
    // The Cook rate budget is the settings' (#267): every forecast built from
    // the station counts the same Cook tier.
    const theStation: SushiStationData = withCookRateBudget(parsed, settings);
    recordBefore = comboRecord(save, memory);
    const receivedAt = snapshot.receivedAt;
    levels = overlay.levels(
      { levels: theStation.upgradeLevels, receivedAt },
      log
    );
    const cycles: CycleHistory = { now: now(), summaries: [] };
    // The Knowledge rate (#253): from the Cooks; its
    // Knowledge worth scores the planner's Creations.
    const knowledgeRate = knowledgeRateFromSave(theStation, cycles);
    progressBefore = boardProgress(saveBoard(theStation));
    progressAfter = progressBefore;
    highestTier = highestOn(saveBoard(theStation));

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
    /** Set once the fuel clock runs: it hears every Board read (#293). */
    let boardRead: ((board: Board) => void) | null = null;
    reader = createBoardReader({
      game: run.game,
      save: run.save,
      log,
      now,
      ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
      onTimedOut: (wait) => judgeTimedOutWait(run.save, wait),
      onBoard: (board) => boardRead?.(board),
      // A read that may be of another tab ends the Cycle before any input
      // on it (#314); on the SUSHI tab the read goes on as before.
      checkScreen: () => onSushiTab(run.game, log),
    });
    const theReader = reader;
    const read0 = await firstRead(run.game, theReader, log);
    need(read0 !== null, "Tier Vision");
    let read: BoardRead = read0!;
    const model: StationModel = fireModelFromSave(
      { ...theStation, upgradeLevels: [...levels] },
      cycles,
      knowledgeRate
    );
    const contextOf = (board: Board): SushiContext =>
      contextFromSave({ upgrades: levels, discovery: save.discovery }, board);
    const highestBefore = contextOf(read.board).highestTierEver;
    progressBefore = boardProgress(read.board);

    // Cook tier: the pick, or the player's on the bar. With the Wind it is
    // paced by the fill's fuel generation, from the read Board to that Board
    // cooked full at the bar's Tier (ADR 0015, 0040).
    // The screen wins over the counted Tier, read every Cycle: a lost click
    // or a trailing Save leaves the count off (#244 pass 4), and the player
    // may have moved the bar while the Save still shows the pick (pass 6).
    const counted = barTier(save, memory);
    const picking = settingOn(settings.letScriptPickCookTier);
    const priority = settings.priority ?? "auto";
    /** Every Burst is held with no Cook rate budget: one a Cycle, fuel the Bottleneck (ADR 0052). */
    const fillHold = fillHoldOnly({
      windOwned: contextOf(read.board).windOwned,
      comboMeterOwned: contextOf(read.board).comboMeterOwned,
      priority,
      cookRateBudget: cookRateBudgetOf(settings),
    });
    const onBar = (await readFuelBar(run.game)) ?? counted;
    // A higher Tier on the bar stays near the pick's pace (#298, ADR 0050).
    // This first pick is on the Save's Fires, which trail the screen by
    // minutes: it serves the park's Bottleneck only. The bar is set by the
    // pick on the Fires the park leaves on screen (ADR 0045).
    const pickBeforePark = autoCookTier(model, read.board, onBar);
    const parkTier = picking ? pickBeforePark.tier : onBar;
    // The fuel by the clock from here (#257): all the Cycle's time counts,
    // at the generation of the Board as read, with its Fires once laid.
    // Every Board the reader reads is counted from its read on (#293): a
    // Burst's Merges change the Charcoal with each drag, and the clock must
    // not keep the full Board's generation through them.
    let firesNow: Board["fires"] | null = null;
    let clockBoard: Board = read.board;
    // The fuel on screen wins over the Save's and the clock's count (ADR
    // 0041): where a Cycle starts those were off by up to two Cooks (#293).
    const fuelCounted = fuelNow(save, memory, model, read.board, now());
    const shownAtStart = await readFuel(run.game);
    if (shownAtStart !== null) {
      log(
        "info",
        `fuel — the screen shows ${shownAtStart.text}; the Save and the fuel clock counted ${amount(fuelCounted)}: the clock counts from the screen`
      );
    }
    const clock = createFuelClock(
      {
        fuel:
          shownAtStart === null
            ? fuelCounted
            : Math.min(model.fuelCap, fuelAtLeast(shownAtStart)),
        at: now(),
      },
      () =>
        fuelGen(
          model,
          firesNow === null ? clockBoard : { ...clockBoard, fires: firesNow }
        ),
      model.fuelCap,
      memory.pace ?? 1
    );
    boardRead = (board) => {
      // The time up to this read at the Board before it, then this Board's.
      clockBoard = board;
      clock.at(now());
    };
    const fuelAt = (): number => clock.at(now());

    // Slot layout and Fires (#218, ADR 0010, 0013).
    const laid = await parkLayout(
      run.game,
      theReader,
      read,
      save,
      model,
      settings,
      log,
      onExit,
      {
        cookTier: parkTier,
        fuel: fuelAt(),
        mittens: upgradeOwned(levels, SUSHI_UPGRADE.movementMittens),
        fillHold,
      }
    );
    need(laid !== null, "Slot layout");
    read = laid!.read;
    const fires = laid!.fires;
    // The generation from here is the laid Fires': the fuel so far at the old.
    const fuelLaid = fuelAt();
    firesNow = fires;
    clock.set(fuelLaid, now());
    fireChanges = fires.flatMap((to, column) => {
      const from = laid!.firesBefore[column];
      return from === undefined || from === to ? [] : [{ column, from, to }];
    });
    slotMoves = { ...laid!.slotMoves };
    const onScreen = (board: Board): Board => ({ ...board, fires });
    // The Cook tier on the Fires as laid (ADR 0045): a Fire changed this
    // Cycle or one the Save has not caught up with changes the Charcoal, and
    // with it the fill's fuel generation the pick is paced by.
    const pick = autoCookTier(model, onScreen(read.board), onBar);
    const cookTier = picking ? pick.tier : onBar;
    const pickLine = (): string =>
      `${cookTierText(pick)} — ${cookTierReason(pick, model)}`;

    if (cookTier !== onBar) {
      const clicks = cookTierClicks(onBar, cookTier, model.maxCookTier);
      log(
        "info",
        `set the fuel bar to ${pickLine()}; the fuel bar shows Tier ${onBar}; ${plural(clicks, "click")} on the fuel bar's sushi`
      );
      const set = await setFuelBar(
        run.game,
        onBar,
        cookTier,
        model.maxCookTier
      );
      if (set.shown !== null && set.shown !== cookTier) {
        log(
          "warn",
          `the fuel bar shows Tier ${set.shown} after ${set.rounds.join(" + ")} clicks toward Tier ${cookTier}; each Cook is read against Tier ${cookTier}`
        );
      } else if (set.rounds.length > 1) {
        log(
          "info",
          `the fuel bar reached Tier ${cookTier} in ${set.rounds.join(" + ")} clicks: a click was lost and the read Tier set it right`
        );
      }
      memory.cookTier = { tier: set.shown ?? cookTier, at: now() };
    } else if (picking) {
      log("info", pickLine());
    }
    barAtEnd = cookTier;
    const cost = fuelCost(cookTier);
    /** Fuel always comes, but only up to the cap: a Cook that costs more, of a
     *  Cook tier set by hand, is never paid. */
    const canCook = cost <= model.fuelCap;
    const bonusTiers = cookBonusTiers({
      ...theStation,
      upgradeLevels: [...levels],
    });
    const band = cookBandOf(cookTier, bonusTiers);

    // Burst with the Priority's objective (ADR 0010, 0013).
    const comboMeter = contextOf(read.board).comboMeterOwned;
    if (comboMeter) {
      bestCombo = 0;
    }
    const refused = priority === "combo-record" && !comboMeter;
    // The hold (#252, #261): the Fill hold with the Wind, else the Record
    // hold's forecast of a Burst on the Board cooked full.
    const laidBoard = onScreen(read.board);
    const hold: Hold | null = refused
      ? null
      : await planning.answer(
          {
            kind: "hold",
            inputs: {
              board: laidBoard,
              context: contextOf(laidBoard),
              band,
              record: recordBefore,
              priority,
            },
          },
          run.token
        );
    if (hold === null) {
      log(
        refused ? "warn" : "info",
        refused
          ? "no Burst: Combo record refused — Combo Meter is not owned (Save), so no Combo counts; pick Auto or Push tier"
          : "Bursts are played as the Board stands — nothing calls for a full Board first"
      );
    } else {
      log("info", `${hold.decision} — ${hold.reason}`);
    }
    let holding = hold?.holding === true;
    /** The station at this Cycle's levels: the Knowledge model's input. */
    const knowledgeInputs = {
      station: { ...theStation, upgradeLevels: [...levels] },
      cycles,
    };
    const { knowledge } = knowledgeRateFromSave(
      knowledgeInputs.station,
      knowledgeInputs.cycles
    );
    /** The best Combo now: the record, or a higher one this Cycle made. */
    const recordNow = (): number => Math.max(recordBefore, bestCombo ?? 0);
    /** A Burst's or a Salt's Combo: kept as the Cook Script's record when it beats it. */
    const noteCombo = (combo: number): void => {
      if (bestCombo === null) {
        return;
      }
      if (combo > recordNow()) {
        memory.combo = { combo, at: now() };
      }
      bestCombo = Math.max(bestCombo, combo);
    };
    /**
     * The objective a Burst played as `mode` is planned with; `comboSoFar` is
     * what the running Burst made. The record Burst is played Combo first
     * (#252). With the Wind no objective picks the Merges (ADR 0121); it only
     * scores the sort's forecast.
     */
    const objectiveOf = (
      board: Board,
      comboSoFar: number,
      mode: BurstMode
    ): ObjectiveSpec => ({
      kind: "priority",
      priority: burstPriority(priority, mode),
      board,
      model,
      cookTier,
      fuel: fuelAt(),
      held: isHeld(hold),
      knowledge: knowledgeInputs,
      comboRecord: comboMeter ? { best: recordNow(), comboSoFar } : null,
    });

    let stopCooking = false;
    /**
     * The last Cook showed no sushi (#257, #293): "floor" when the clock was
     * set to the fuel the Cooks before it prove, and the Cook is tried again
     * at its cost; "zero" when it was set to 0 and waits a Cook's fuel. A
     * miss after a "zero" is something other than fuel: no more Cooks.
     */
    let missed: "floor" | "zero" | null = null;
    /**
     * Presses and holds in a row that showed no sushi, though the fuel was
     * there for all that is known: the game lost them. 0 after a Cook, and
     * after a miss the screen explains by too little fuel.
     */
    let missedInARow = 0;
    /** The fuel counted at the last of them, when the fuel line did not read:
     *  the clock is set down at such a miss, and the next round needs it to
     *  press again. */
    let fuelAtLoss: number | null = null;
    /** Those presses, when a Slot is empty and the fuel counted pays a Cook. */
    const lostPresses = (): number =>
      emptySlots(read.board) > 0 &&
      (fuelAtLoss !== null || clock.at(now()) >= cost)
        ? missedInARow
        : 0;
    /** `clock.generated()` at the last Cook that showed sushi this Cycle. */
    let lastCook: number | null = null;
    /**
     * `clock.generated()` where the clock last agreed with the screen: the
     * Cycle's start, or a Cook that showed sushi when tried again on the
     * fuel a miss proved; Infinity when none since a count from 0. A miss
     * teaches the pace over the span since (#293).
     */
    let agreedAt = 0;
    /**
     * `clock.generated()` at the last read of the fuel line, whether it read
     * or not: the Cycle's start, then each read below (ADR 0046).
     */
    let readAt = 0;
    const fuelOnScreen = async (): Promise<
      Awaited<ReturnType<typeof readFuel>>
    > => {
      const shown = await readFuel(run.game);
      clock.at(now());
      readAt = clock.generated();
      return shown;
    };
    /**
     * Sets the clock to the fuel read on screen, at least it: there the
     * clock agrees with the game. False when the line did not read.
     */
    const screenFuel = (
      shown: Awaited<ReturnType<typeof readFuel>>
    ): boolean => {
      if (shown === null) {
        return false;
      }
      clock.set(Math.min(model.fuelCap, fuelAtLeast(shown)), now());
      agreedAt = clock.generated();
      return true;
    };
    const wait = run.wait ?? ((ms: number) => delay(ms, run.token));
    /** Whether a Cook waits in the station for fuel that comes inside the
     *  1-minute floor: always, but in the limited mode (ADR 0119). */
    const staysForFuel = cookRateBudgetOf(settings) === null;
    /**
     * Cooks into the empty Slots while the fuel lasts: the first Cook of the
     * round by one press that is read, so a fuel bar off its Tier costs one
     * Cook (with the Cook bonus owned a Cook does not tell the bar's Tier, so
     * the bar is read too), then by holding the button for as many as the
     * Slots and the fuel take, with a read after each hold (#829). `stay`
     * (#267): when the next Cook's fuel comes inside the 1-minute floor, wait
     * for it in the station instead of ending the Cycle. The fuel is the
     * clock's (#257), so a Cook goes as soon as its fuel is there: the time
     * the last Cook's click and read took counts toward it.
     */
    const cookRound = async (stay = false): Promise<number> => {
      const made: string[] = [];
      /** The wait is logged once a round, not once a Cook (#257). */
      let told = false;
      /** The round's first wait for fuel: from there the fuel paces it. */
      let waitedFrom: number | null = null;
      /** The round's Cooks made by a hold, and its holds. */
      let heldCooks = 0;
      let holds = 0;
      /** A Cook this round came out inside the Cook tier and its bonus. */
      let isCookOnTier = false;
      /** The fuel bar is on the Cook tier, so the button may be held (#829). */
      let isTierProved = false;
      /** What the round's holds show of the game repeating the button. */
      let repeats: "unknown" | "yes" | "no" = "unknown";
      let holdsLost = 0;
      /** A hold's Cooks may still be missing from the Board as read. */
      let isReadDue = false;
      /** Every sushi that is new since `before` is a Cook, also one that
       *  showed too late for the read behind its own hold. */
      const cookedSince = (before: Board): Cooked[] =>
        read.board.positions.flatMap((p, position) => {
          const was = before.positions[position];
          return p.kind === "slot" &&
            p.sushi !== null &&
            was?.kind === "slot" &&
            was.sushi === null
            ? [{ at: position, sushi: p.sushi }]
            : [];
        });
      const count = (cooked: readonly Cooked[]): void => {
        cooks += cooked.length;
        if (run.tally !== undefined) {
          run.tally.cooks += cooked.length;
        }
        create(
          cooked.flatMap((c) =>
            typeof c.sushi === "number" ? [cookCreation(c.at, c.sushi)] : []
          )
        );
        made.push(
          ...cooked.map(
            (c) =>
              `${slotName(c.at)} ${c.sushi === "unreadable" ? "?" : `T${c.sushi}`}`
          )
        );
      };
      while (!stopCooking) {
        run.token.throwIfCancelled();
        const at = firstEmpty(read.board);
        if (at < 0) {
          break;
        }
        // Short of the cost and the margin by the clock, the fuel is read on
        // screen first, and the clock counts from it (ADR 0041); a line that
        // does not read leaves the clock's count. A Cook the clock covers
        // reads first too when its lead over the cost would not outlast the
        // drift since the last read (ADR 0046).
        const counted = clock.at(now());
        const lastReadAt = readAt;
        const stale =
          counted >= Math.min(model.fuelCap, cost * (1 + COOK_FUEL_MARGIN)) &&
          counted - cost < STALE_FUEL_DRIFT * (clock.generated() - readAt);
        const firstRead =
          stale ||
          counted < Math.min(model.fuelCap, cost * (1 + COOK_FUEL_MARGIN))
            ? await fuelOnScreen()
            : null;
        if (stale) {
          // Each read the stale rule causes says how far the clock ran from
          // the screen over the span it counted (ADR 0049), so that
          // STALE_FUEL_DRIFT can be tuned from a Run log.
          const atRead = clock.at(now());
          const since = clock.generated() - lastReadAt;
          const drift = firstRead === null ? 0 : atRead - firstRead.fuel;
          log(
            "info",
            `fuel — a stale count read first: the fuel clock counted ${amount(atRead)} with ${amount(since)} generated since the last fuel read; ${
              firstRead === null
                ? "the line did not read, and the clock decides"
                : `the screen shows ${firstRead.text}, the clock ${drift >= 0 ? "over" : "under"} it by ${amount(Math.abs(drift))}, ${
                    since > 0
                      ? ((Math.abs(drift) / since) * 100).toFixed(1)
                      : "-"
                  } % of that generation (STALE_FUEL_DRIFT ${STALE_FUEL_DRIFT * 100} %)`
            }`
          );
        }
        const fresh = screenFuel(firstRead);
        // A Cook goes at once while the clock holds its cost; a wait is for
        // the cost and the margin (#293), the margin at most up to the cap.
        // From a fresh read the margin is the wait's own drift. A Cook tried
        // again on the fuel a miss proves waits for its cost alone: the floor
        // already is the screen's least.
        let ms =
          clock.at(now()) >= cost
            ? 0
            : clock.msUntil(
                cost > model.fuelCap || (missed === "floor" && !fresh)
                  ? cost
                  : Math.min(
                      model.fuelCap,
                      cost * (1 + (fresh ? READ_FUEL_MARGIN : COOK_FUEL_MARGIN))
                    ),
                now()
              );
        /** The read the click goes on, when it showed the Cook's cost (ADR 0044). */
        let proof = fresh && ms === 0 ? firstRead : null;
        let short = false;
        for (let checks = 0; ms > 0;) {
          // Never stay for a Cook the fuel cap cannot hold: the fuel stops at
          // the cap, so it would never come (the clock's wait is Infinity).
          if (!stay || !(ms <= NEXT_CYCLE_MIN_MINUTES * 60_000)) {
            short = true;
            break;
          }
          if (!told) {
            log(
              "info",
              `cook — fuel for the next Cook of Tier ${cookTier} in ${duration(ms)}, inside the ${NEXT_CYCLE_MIN_MINUTES} min floor: Cook stays in the station and waits for it`
            );
            told = true;
          }
          waitedFrom ??= now();
          await wait(ms);
          // A wait from a read spans about a Cook's fuel, and the game's
          // pause about every 30 s takes some of it from the screen (ADR
          // 0044): the click goes on a read that shows the cost. Short of it
          // there, the clock waits the rest from that read and reads again.
          // A line that does not read leaves the click to the clock.
          if (!fresh || checks >= COOK_CHECK_READS) {
            break;
          }
          checks++;
          const check = await fuelOnScreen();
          if (!screenFuel(check)) {
            break;
          }
          if (fuelAtLeast(check!) >= cost) {
            proof = check;
            break;
          }
          ms = clock.msUntil(
            Math.min(model.fuelCap, cost * (1 + READ_FUEL_MARGIN)),
            now()
          );
        }
        if (short) {
          break;
        }
        const before = read;
        const plan = (): number =>
          Math.min(
            emptySlots(before.board),
            Math.floor(clock.at(now()) / cost),
            Math.floor((COOK_HOLD_MAX_MS * COOK_HOLD_PER_SECOND) / 1000)
          );
        const mayHold =
          isCookOnTier &&
          repeats !== "no" &&
          holdsLost < COOK_HOLDS_LOST_LIMIT &&
          missed === null &&
          plan() >= COOK_HOLD_MIN_COOKS;
        if (mayHold && !isTierProved) {
          // With the bonus, a bar one Tier off makes Cooks that look right,
          // so only the bar tells. While it does not read, no hold.
          const bar = bonusTiers > 0 ? await readFuelBar(run.game) : cookTier;
          if (bar !== null && bar !== cookTier) {
            log(
              "warn",
              `cook — the fuel bar shows Tier ${bar}, not the Cook tier ${cookTier}, though the first Cook looked right with the Cook bonus of ${plural(bonusTiers, "Tier")}; no more Cooks this Cycle`
            );
            memory.cookTier = { tier: bar, at: now() };
            stopCooking = true;
            break;
          }
          isTierProved = bar !== null;
        }
        const clickAt = now();
        const fuelAtClick = clock.at(clickAt);
        const generatedAtClick = clock.generated();
        const readAtClick = readAt;
        // A hold past the last Slot or the last fuel Cooks nothing more.
        const planned = plan();
        const isHold = mayHold && isTierProved;
        if (isHold) {
          holds++;
          await run.game.click(COOK_BUTTON, {
            ...SUSHI_CLICK_OPTIONS,
            holdTime: Math.ceil((planned / COOK_HOLD_PER_SECOND) * 1000),
          });
          await wait(COOK_HOLD_SETTLE_MS);
        } else {
          await run.game.click(COOK_BUTTON, SUSHI_CLICK_OPTIONS);
        }
        const empties = before.board.positions.flatMap((p, position) =>
          p.kind === "slot" && p.sushi === null ? [position] : []
        );
        theReader.acted(isHold ? empties.slice(0, planned) : [at]);
        read = await theReader.read({
          until: {
            previous: before.read,
            watch: [at],
            timeoutMs: COOK_WAIT_MS,
          },
        });
        let cooked = cookedSince(before.board);
        // The read ends at the hold's first Cook, and the fuel tells how many
        // it made: when the Board shows fewer, the last of them is waited
        // for. The next read may never come, as the fuel may be out.
        const afterHold = isHold ? await fuelOnScreen() : null;
        if (isHold) {
          const spent =
            afterHold === null
              ? 0
              : fuelAtClick +
                clock.pace() * (clock.generated() - generatedAtClick) -
                afterHold.fuel;
          const paid = Math.min(empties.length, Math.round(spent / cost));
          if (cooked.length < paid) {
            theReader.acted(empties.slice(cooked.length, paid));
            read = await theReader.read({
              until: {
                previous: read.read,
                watch: [empties[paid - 1]!],
                timeoutMs: COOK_WAIT_MS,
              },
            });
            cooked = cookedSince(before.board);
          }
          isReadDue = cooked.length < Math.max(planned, paid);
        }
        if (cooked.length === 0) {
          if (isHold) {
            holdsLost++;
          }
          // The fuel on screen says what the miss was (ADR 0041): over the
          // cost at the click, the click was lost or the sushi came late;
          // under it, the clock ran ahead of the game since it last agreed
          // with it, and that span teaches the clock the game's pace (#293).
          // The read after the wait holds the generation since the click,
          // so that is taken off it (ADR 0044); a click on a read that
          // showed the cost was lost. The game may have given less than the
          // clock counted there, by its pause and drift: when the read
          // cannot tell a lost click from a short Cook, the miss teaches
          // nothing and the Cook goes again on the screen's fuel (ADR 0049).
          // Nor does a hold: no clock runs several Cooks ahead.
          const shown = await fuelOnScreen();
          const atClick =
            shown === null
              ? null
              : fuelAtMissedClick({
                  shown,
                  since: clock.generated() - generatedAtClick,
                  spanMs: now() - clickAt,
                  pace: clock.pace(),
                });
          // No clock runs several Cooks ahead of the game, so a hold is lost
          // too when the fuel line does not read.
          const holdUnread = isHold && shown === null;
          const lost =
            proof !== null ||
            holdUnread ||
            (atClick !== null && atClick.low >= cost);
          const unsure = !lost && atClick !== null && atClick.high >= cost;
          const pace =
            missed === null && !lost && !unsure && !isHold
              ? paceAfterMiss({
                  pace: clock.pace(),
                  counted: fuelAtClick,
                  cost,
                  generated:
                    generatedAtClick - Math.max(agreedAt, clock.cappedAt()),
                })
              : null;
          if (pace !== null) {
            clock.setPace(pace, clickAt);
            memory.pace = pace;
          }
          // The clock counts from the screen. With no read: the Cook that
          // last showed sushi proved its cost, so the fuel at this one is at
          // least most of the generation since, and a first miss is tried
          // again when the clock holds the cost from there. A miss after
          // that, or with no Cook before it this Cycle, counts from 0 and
          // waits a Cook's fuel; a miss after that is something other than
          // fuel (#257). A click on a read that showed the cost spent none
          // of it: the fuel is still at least that read.
          const seen = shown ?? proof;
          const floor =
            seen !== null || holdUnread
              ? null
              : missed === null
                ? fuelFloorAtMiss(
                    lastCook === null
                      ? null
                      : clock.pace() * (generatedAtClick - lastCook),
                    cost
                  )
                : 0;
          if (floor === null) {
            screenFuel(seen);
          } else {
            clock.set(floor, clickAt);
          }
          // With no read, a count from 0 or one with the margin to spare says
          // the press was lost; one just at the cost may be the clock's drift.
          const isLossUnread =
            seen === null &&
            (missed === "zero" ||
              fuelAtClick >=
                Math.min(model.fuelCap, cost * (1 + COOK_FUEL_MARGIN)));
          missedInARow = lost || unsure || isLossUnread ? missedInARow + 1 : 0;
          fuelAtLoss = isLossUnread ? fuelAtClick : null;
          // A lost press or hold cost no fuel, so it is tried again also
          // where no fuel is waited for.
          const again = (stay || lost) && missed !== "zero";
          const next = !again
            ? "no more Cooks this Cycle"
            : lost
              ? "the Cook is tried again at once"
              : unsure
                ? "the clock counts from the screen, and the Cook is tried again when the fuel covers its cost"
                : shown !== null
                  ? `the screen shows ${shown.text} fuel, and the Cook is tried again when the fuel covers its cost`
                  : floor! > 0
                    ? `the fuel is counted from ${amount(floor!)} at this Cook, what the generation since the last Cook that showed sushi proves, and the Cook is tried again at its cost`
                    : `the fuel is counted from 0 at this Cook, and it is tried again if a Cook's fuel comes inside the ${NEXT_CYCLE_MIN_MINUTES} min floor`;
          const why =
            proof !== null
              ? `, though the screen showed ${proof.text} fuel at the click for a cost of ${amount(cost)}: the click was lost or the sushi came late`
              : holdUnread
                ? `, though the clock counted ${amount(fuelAtClick)} fuel for a hold of ${planned} Cooks at ${amount(cost)}: the hold was lost or the sushi came late`
                : lost
                  ? `, though the screen shows ${shown!.text} fuel, at least ${amount(atClick!.low)} at the click, for a cost of ${amount(cost)}: the click was lost or the sushi came late`
                  : unsure
                    ? `, and the screen shows ${shown!.text} fuel, ${amount(atClick!.low)} to ${amount(atClick!.high)} at the click for a cost of ${amount(cost)}: a lost click or a short Cook, the read cannot tell; the Save and generation counted ${amount(fuelAtClick)}, ${amount(generatedAtClick - readAtClick)} generated since the last fuel read`
                    : `: fuel below cost on screen, though the Save and generation counted ${amount(fuelAtClick)} for a cost of ${amount(cost)}, ${amount(generatedAtClick - readAtClick)} generated since the last fuel read`;
          log(
            "warn",
            `cook — the Cook at ${slotName(at)} showed no sushi in ${COOK_WAIT_MS} ms${why}; ${next}${
              pace === null
                ? ""
                : `; the fuel clock now counts ${(pace * 100).toFixed(2)} % of the formulas' generation`
            }`
          );
          if (!again) {
            stopCooking = true;
            break;
          }
          missed =
            missed === null && (floor === null || floor > 0) ? "floor" : "zero";
          continue;
        }
        if (fresh) {
          // The clock counted from the screen just before this Cook: the
          // span from that read stands.
        } else if (missed === "floor") {
          // Tried again on the fuel the miss proved: the fuel was just over
          // its cost at the click, so the clock agrees with the screen here.
          agreedAt = generatedAtClick;
        } else if (missed === "zero") {
          // A Cook's fuel from 0 left the screen's lead uncounted: no span
          // from here teaches the pace, until a Cook agrees again.
          agreedAt = Infinity;
        }
        missed = null;
        missedInARow = 0;
        fuelAtLoss = null;
        lastCook = generatedAtClick;
        clock.set(fuelAtClick - cooked.length * cost, clickAt);
        count(cooked);
        if (isHold) {
          heldCooks += cooked.length;
          // The fuel a hold spent and the fuel that came meanwhile are told
          // best by the screen; where that does not read, the count stands.
          clock.at(now());
          screenFuel(afterHold);
          if (cooked.length > 1) {
            repeats = "yes";
          } else if (repeats === "unknown" && clock.at(now()) >= cost) {
            repeats = "no";
            log(
              "warn",
              `cook — a hold for ${planned} Cooks made one: the game does not repeat the Cook button while it is held, single presses from here`
            );
          }
        }
        // A Cook outside the Cook tier and its bonus says the bar is
        // elsewhere: the Cook Script keeps the Tier the bar shows, not a trailing Save's
        // (#244 pass 4: from the Save, the next Cycles clicked it further off).
        const offTier = cooked.find(
          (c) =>
            typeof c.sushi === "number" &&
            (c.sushi < cookTier || c.sushi > cookTier + bonusTiers)
        );
        isCookOnTier ||=
          offTier === undefined &&
          cooked.some((c) => typeof c.sushi === "number");
        if (offTier !== undefined) {
          const off =
            Number(offTier.sushi) < cookTier
              ? `below the Cook tier ${cookTier}`
              : `above the Cook tier ${cookTier} and its Cook bonus of ${plural(bonusTiers, "Tier")}`;
          const shown = await readFuelBar(run.game);
          log(
            "warn",
            `cook — Tier ${String(offTier.sushi)} came out at ${slotName(offTier.at)}, ${off}: ${
              shown === null
                ? "the fuel bar's Tier does not read"
                : `the fuel bar shows Tier ${shown}`
            }; no more Cooks this Cycle`
          );
          memory.cookTier = shown === null ? null : { tier: shown, at: now() };
          stopCooking = true;
        }
      }
      if (isReadDue && firstEmpty(read.board) >= 0) {
        // A hold's late Cooks the fuel line did not tell of: no press comes
        // after this whose read would count them.
        const before = read.board;
        read = await theReader.read();
        const late = cookedSince(before);
        count(late);
        heldCooks += late.length;
      }
      if (waitedFrom !== null) {
        fillWaitMs = (fillWaitMs ?? 0) + now() - waitedFrom;
      }
      if (made.length > 0) {
        const tiers = made
          .map((m) => Number(m.split(" T")[1]))
          .filter(Number.isFinite);
        // Only a Tier inside the Cook bonus is the bonus; one outside the
        // Cook tier has its own warn line (#244 pass 6).
        const bonus = tiers.filter(
          (t) => t > cookTier && t <= cookTier + bonusTiers
        ).length;
        const offTier = tiers.filter(
          (t) => t < cookTier || t > cookTier + bonusTiers
        ).length;
        const notes = [
          ...(heldCooks > 0
            ? [
                `${heldCooks} by holding the Cook button ${holds === 1 ? "once" : `${holds} times`}`,
              ]
            : []),
          ...(bonus > 0
            ? [
                `${bonus} came out higher: the Cook bonus, read, never predicted`,
              ]
            : []),
          ...(offTier > 0
            ? [`${offTier} off the Cook tier: the fuel bar was not on it`]
            : []),
        ];
        log(
          "info",
          `cook — ${plural(made.length, "Cook")} of Tier ${cookTier}, read: ${made.join(", ")}${
            notes.length > 0 ? ` (${notes.join("; ")})` : ""
          }`
        );
      }
      return made.length;
    };

    let plans = 0;
    let dropped = 0;
    /** Stops the Cycle once it made `MAX_PLANS` plans: a guard. */
    const checkPlans = (): void => {
      if (plans >= MAX_PLANS) {
        log(
          "error",
          `stop — ${MAX_PLANS} plans and the Board is still not done`
        );
        throw new StationStop("plans");
      }
    };
    /**
     * Takes a carried plan's read. A read that differs from the Prediction
     * is logged for the re-plan; `DROPPED_DRAGS_LIMIT` drags in a row the
     * game did not take stop the Cycle.
     */
    const carried = (outcome: Awaited<ReturnType<typeof carryOut>>): void => {
      // Every plan is carried out from `read`: it is still the plan's start.
      dropped = droppedInARow(dropped, read.board, outcome);
      read = outcome.read;
      settled = outcome.kind !== "mismatch";
      if (outcome.kind !== "mismatch") {
        return;
      }
      log("info", outcome.line);
      if (dropped >= DROPPED_DRAGS_LIMIT) {
        log("error", `stop — the game took none of the last ${dropped} drags`);
        throw new StationStop("dropped");
      }
    };
    /**
     * A held Burst's stop (ADR 0048), asked of the forecasting worker as the
     * Burst starts, on the Arrangement's forecast when this Burst was
     * arranged, else on a forecast of the Board as read. `stop()` is the
     * answer once it came: null for none (a forecast of one plan, or the
     * forecast failed); `wait()` waits for it; `from` is the first plan end
     * the stop weighs, before which no wait is needed; `drop()` cancels
     * forecasts the Burst no longer needs, so the worker is free for the
     * next Burst's.
     */
    const askStop = () => {
      const board = onScreen(read.board);
      const ends = arrangedEnds;
      arrangedEnds = null;
      let answer: BurstStop | null | undefined;
      const token = createCancellationToken();
      const unlink = run.token.onCancel(() => token.cancel());
      const asked = forecasting
        .answer(
          {
            kind: "burst-stop",
            band,
            burst:
              ends === null
                ? {
                    kind: "forecast",
                    board,
                    context: contextOf(board),
                  }
                : { kind: "ends", ends },
          },
          token
        )
        .then(
          (stop) => {
            answer = stop;
          },
          (error: unknown) => {
            answer = null;
            if (!(error instanceof OperationCancelledError)) {
              log(
                "warn",
                `Burst stop — the next Burst's forecast failed (${error instanceof Error ? error.message : String(error)}): the Burst plays to its end`
              );
            }
          }
        );
      return {
        from: ends?.[0]?.plans ?? 1,
        stop: () => answer,
        wait: async (): Promise<number> => {
          const t = now();
          await asked;
          run.token.throwIfCancelled();
          return now() - t;
        },
        drop: () => {
          unlink();
          if (answer === undefined) {
            token.cancel();
          }
        },
      };
    };

    /** A held Burst's stop as the Cycle summary keeps it, after `played` plans. */
    const endOf = (stop: BurstStop, played: number): BurstStopEnd => ({
      played,
      plans: stop.plans,
      of: stop.of,
      now: stop.picked.now,
      next: stop.picked.next,
      fullNow: stop.full.now,
      fullNext: stop.full.next,
    });
    /**
     * Plays Bursts until no Merge gains; returns the Merges made. The record
     * Burst (#252) is one Burst, Combo score first. With the Wind every Burst
     * merges the highest pair first while there is fodder (ADR 0121); a held
     * one keeps going past a "Burst ended", until the plan its stop picked
     * (ADR 0048).
     */
    const burstRound = async (mode: BurstMode = "free"): Promise<number> => {
      const oneBurst = mode === "record";
      let made = 0;
      const stopping = mode === "held" ? askStop() : null;
      /** The held Burst's plans carried out: with the Wind as the forecast's
       *  plans end, so what a mismatch left of one is no plan of its own. */
      let heldPlans = 0;
      /** Where the held Burst stopped, once it did; for its Burst line. */
      let stopped: BurstStopEnd | null = null;
      /** Waited at a plan end for the stop's answer, ms. */
      let waitedMs = 0;
      let lastMergeAt: number | null = null;
      let combo = 0;
      /** `made` and `windLifts` when the running Burst began. */
      let burstFrom = { made: 0, lifts: windLifts };
      /**
       * The Burst ends: its Combo is noted, and a line says what it made;
       * with the Wind, also how many sushi it left unlifted at or under the
       * Cook band (map #323).
       */
      const endBurst = () => {
        const burst = made - burstFrom.made;
        if (burst > 0) {
          const board = onScreen(read.board);
          const windOwned = contextOf(board).windOwned;
          const wind = windOwned
            ? `, ${plural(windLifts - burstFrom.lifts, "Wind lift")}`
            : "";
          const cut = stopped !== null && stopped.plans < stopped.of;
          const left = windOwned
            ? `; ${cookBandLeft(board, band)} sushi left unlifted at or under the Cook band (Tier ${band.top})${cut ? ", kept for the next Burst" : ""}`
            : "";
          const stop = stopped === null ? "" : `; ${burstStopText(stopped)}`;
          log(
            "info",
            `Burst — ${plural(burst, "Merge")}${wind}${comboMeter ? `, Combo ${combo}` : ""}${stop}${left}`
          );
        }
        burstFrom = { made, lifts: windLifts };
        noteCombo(combo);
        combo = 0;
      };
      for (;;) {
        run.token.throwIfCancelled();
        checkPlans();
        const board = onScreen(read.board);
        const context = contextOf(board);
        if (
          lastMergeAt !== null &&
          now() - lastMergeAt >= DEFAULT_TIMING.comboWindowMs
        ) {
          // The Combo window ran out before this plan: the Burst has ended,
          // as when the planner says so.
          log(
            "info",
            "Burst ended — the Combo window ran out before the re-plan"
          );
          if (oneBurst) {
            break;
          }
          endBurst();
          lastMergeAt = null;
        }
        const since = lastMergeAt === null ? undefined : now() - lastMergeAt;
        const { windOwned } = context;
        // With the Wind the highest pair goes first (ADR 0121), planned again
        // from the Board as read, up to the next end of a forecast plan.
        const planOf = (comboSoFar: number, sinceMs?: number) =>
          windOwned
            ? planning.answer(
                {
                  kind: "highest-first",
                  board,
                  context,
                  band,
                  merges: WIND_PLAN_MERGES - (made % WIND_PLAN_MERGES),
                  ...(sinceMs === undefined
                    ? {}
                    : { msSinceLastMerge: sinceMs }),
                },
                run.token
              )
            : planning.answer(
                {
                  kind: "plan",
                  board,
                  context,
                  objective: objectiveOf(board, comboSoFar, mode),
                  budget: {
                    ...DEFAULT_BUDGET,
                    ...(sinceMs === undefined
                      ? {}
                      : { msSinceLastMerge: sinceMs }),
                  },
                },
                run.token
              );
        let result = await planOf(combo, since);
        if (result.kind === "burst-ended") {
          log("info", `Burst ended — ${result.reason}`);
          if (oneBurst) {
            break;
          }
          endBurst();
          lastMergeAt = null;
          result = await planOf(0);
        }
        if (result.kind !== "plan" || result.steps.length === 0) {
          if (
            made > 0 &&
            windOwned &&
            cookBandLeft(board, band) === 0 &&
            pairsOn(board) > 0
          ) {
            log(
              "info",
              `Burst — no fodder is left at or under the Cook band (Tier ${band.top}): it stops, and ${pairsText(pairsOn(board))} kept`
            );
          }
          break;
        }
        const steps: CarriedStep[] = [...result.steps];
        const planned = steps.filter((s) => s.kind === "merge").length;
        log(
          "info",
          `plan — ${plural(planned, "Merge")}${steps.length > planned ? ` and ${plural(steps.length - planned, "Move/Swap")}` : ""}: ${
            result.progressGained > 0
              ? `+${amount(result.progressGained)} Progress from Wind lifts`
              : `${plural(planned, "Slot")} freed for Cooks`
          }${comboMeter ? `, Combo ${result.comboScore}` : ""}; steps ${planStepsText(result.steps)}`
        );
        plans++;
        const outcome = await carryOut(
          steps,
          read,
          run.game,
          theReader,
          (at) => {
            lastMergeAt = at;
          },
          { now, drags, onChain: noteChain, onMerged }
        );
        /** Whether this ends a plan as the stop counts them (ADR 0048). */
        let planDone = planned > 0;
        made += outcome.merges;
        if (windOwned) {
          planDone = made % WIND_PLAN_MERGES === 0 && outcome.merges > 0;
        }
        for (const [i, s] of outcome.done.entries()) {
          if (outcome.kind === "mismatch" && i === outcome.done.length - 1) {
            // The step whose read differs from its Prediction: only what the
            // read shows was made (#244 live pass 2: counting its predicted
            // Wind lifts put the Combo 14570 where the game kept 13123).
            const made = shownCreations(s, outcome.read.board);
            combo += made.reduce((sum, c) => sum + c.tier, 0);
            create(made);
            windLifts += made.filter((c) => c.position !== s.to).length;
            continue;
          }
          combo += s.comboScore ?? 0;
          if (s.kind === "merge") {
            create(s.creations ?? []);
            windLifts += s.lifts?.length ?? 0;
          }
        }
        carried(outcome);
        if (stopping !== null && planDone) {
          heldPlans++;
          if (heldPlans >= stopping.from && stopping.stop() === undefined) {
            // The forecasts are still running at a plan end the stop
            // weighs: playing on could pass it, so the Burst waits.
            waitedMs += await stopping.wait();
          }
          const stop = stopping.stop();
          // A stop at the forecast's last plan end is no cut: the Burst
          // plays on while its plans make Merges.
          if (stop != null && stop.plans < stop.of && heldPlans >= stop.plans) {
            stopped = endOf(stop, heldPlans);
            break;
          }
        }
      }
      stopping?.drop();
      if (stopping !== null && stopped === null) {
        const stop = stopping.stop();
        if (stop != null) {
          // A last plan of fewer Merges counts too.
          stopped = endOf(stop, Math.ceil(made / WIND_PLAN_MERGES));
        }
      }
      if (stopped !== null) {
        burstStops.push(stopped);
        if (waitedMs > 0) {
          log(
            "info",
            `Burst stop — waited ${(waitedMs / 1000).toFixed(1)} s at a plan end for the next Burst's forecasts`
          );
        }
      }
      endBurst();
      merges += made;
      return made;
    };

    /**
     * The sort before the held Burst (#272, ADR 0018, 0119): the sushi go
     * down by Tier along the Wind chain's path, the empty Slots last, so
     * every chain meets no gap and only lower Tiers. On a full Board the
     * Swaps go back to back with one read at the end (ADR 0021); a Board with
     * empty Slots, and what a read shows not taken, is sorted one read per
     * drag, like organizing. The Burst follows at once.
     */
    const sortBoard = async (): Promise<void> => {
      run.token.throwIfCancelled();
      const board = onScreen(read.board);
      if (!hasPair(board)) {
        // Nothing to Merge: the drags of a sort would be for nothing.
        return;
      }
      const pick = await planning.answer(
        {
          kind: "arrange",
          board,
          context: contextOf(board),
          objective: objectiveOf(board, 0, "held"),
          budget: HOLD_BUDGET,
          only: "descending",
          highestFirst: band,
        },
        run.token
      );
      arrangement = pick.picked.kind;
      arrangedEnds = planEndsOf(pick.picked.forecast, contextOf(board));
      log("info", `sort — ${arrangementText(pick, comboMeter)}`);
      if (pick.picked.steps.length === 0) {
        return;
      }
      const isFull = emptySlots(board) === 0;
      let batch: Awaited<ReturnType<typeof carrySwaps>> | null = null;
      if (isFull) {
        checkPlans();
        plans++;
        batch = await carrySwaps(pick.picked.steps, read, run.game, theReader, {
          now,
        });
        carried(batch);
      }
      // Redo: the sort towards the same Slot order, from the Board as read.
      let redone = 0;
      for (;;) {
        run.token.throwIfCancelled();
        const board = onScreen(read.board);
        // A Slot the read shows Unreadable is left alone, and so is an empty
        // one on a Board that was full: the sort never drags onto it.
        const order = pick.picked.order.filter((at) => {
          const p = board.positions[at];
          return (
            p?.kind === "slot" &&
            (typeof p.sushi === "number" || (!isFull && p.sushi === null))
          );
        });
        const steps = planPark(board, contextOf(board), order);
        if (steps.length === 0) {
          break;
        }
        checkPlans();
        plans++;
        const outcome = await carryOut(
          steps,
          read,
          run.game,
          theReader,
          () => {}
        );
        redone +=
          outcome.done.length +
          (outcome.kind === "mismatch" && outcome.dropped ? 1 : 0);
        carried(outcome);
      }
      if (batch === null) {
        log("info", `sort — ${plural(redone, "Move/Swap")}, a read after each`);
        return;
      }
      const { sent, guardReads, ms } = batch.swaps;
      log(
        "info",
        `sort — ${plural(sent, "Swap")} sent back to back, read ${(ms / 1000).toFixed(2)} s after the first drag; ${plural(guardReads, "guard read")}; ${plural(redone, "Swap")} redone`
      );
    };

    /**
     * The Consolidation (#275, ADR 0019), right after each held Burst and
     * before any Cook; before the Bursts where no Fill hold plays one, and
     * where none may start (ADR 0121): every pair of Stranded sushi Merges, lowest Tier
     * first, carried out predict-and-verify; above the Tier limit no Wind
     * chain starts, so there is no chain wait. Returns the Merges made.
     */
    const consolidate = async (): Promise<number> => {
      const from = merges;
      const limitBefore = tierLimit(contextOf(read.board));
      const made: string[] = [];
      /** Drags sent: the Merges the read shows took, and those it does not. */
      let tried = 0;
      for (;;) {
        run.token.throwIfCancelled();
        checkPlans();
        const board = onScreen(read.board);
        const { steps } = consolidation(board, contextOf(board));
        if (steps.length === 0) {
          break;
        }
        plans++;
        const outcome = await carryOut(
          steps,
          read,
          run.game,
          theReader,
          () => {},
          { now, drags, onChain: noteChain, onMerged }
        );
        tried +=
          outcome.done.length +
          (outcome.kind === "mismatch" && outcome.dropped ? 1 : 0);
        for (const [i, s] of outcome.done.entries()) {
          const mismatched =
            outcome.kind === "mismatch" && i === outcome.done.length - 1;
          // A step whose read matched its Prediction shows what it predicts;
          // the one that differs made only what the read shows.
          const shown = mismatched
            ? shownCreations(s, outcome.read.board)
            : (s.creations ?? []);
          create(shown);
          if (shown.length === 0) {
            continue;
          }
          const target = (mismatched ? outcome.read.board : s.prediction)
            .positions[s.to];
          const tier =
            target?.kind === "slot" && typeof target.sushi === "number"
              ? target.sushi
              : shown[0]!.tier;
          made.push(`${slotName(s.from)} T${tier - 1} onto ${slotName(s.to)}`);
        }
        merges += outcome.merges;
        carried(outcome);
      }
      const limitAfter = tierLimit(contextOf(read.board));
      const first = consolidationEnd === null;
      consolidationEnd = {
        merges: (consolidationEnd?.merges ?? 0) + made.length,
        limitBefore: consolidationEnd?.limitBefore ?? limitBefore,
        limitAfter,
      };
      // A line for each Consolidation that sent a drag, and one for the
      // first held Burst's even when nothing was Stranded.
      if (tried > 0 || first) {
        log(
          "info",
          tried === 0
            ? `Consolidation — no pair of Stranded sushi above the Tier limit ${limitBefore}`
            : made.length === 0
              ? `Consolidation — no Merge of Stranded sushi took: the read after ${plural(tried, "drag")} differs from the Prediction; Tier limit ${limitBefore} -> ${limitAfter}`
              : `Consolidation — ${plural(made.length, "Merge")} of Stranded sushi: ${made.join(", ")}; ${plural(made.length, "Slot")} freed${made.length < tried ? ` (${tried - made.length} more drag${tried - made.length === 1 ? "" : "s"} did not take)` : ""}; Tier limit ${limitBefore} -> ${limitAfter}`
        );
      }
      return merges - from;
    };

    /** Merges every pair on the Board, whatever it gains, with no Burst's
     *  objective; with the Wind as a Burst does, the highest first and only
     *  while there is fodder (ADR 0121). */
    const mergePairs = async (): Promise<void> => {
      const from = merges;
      for (;;) {
        run.token.throwIfCancelled();
        const board = onScreen(read.board);
        if (!hasPair(board)) {
          break;
        }
        checkPlans();
        const context = contextOf(board);
        const answer = context.windOwned
          ? await planning.answer(
              {
                kind: "highest-first",
                board,
                context,
                band,
                merges: WIND_PLAN_MERGES,
              },
              run.token
            )
          : await planning.answer(
              {
                kind: "plan",
                board,
                context,
                objective: { kind: "merges" },
                budget: DEFAULT_BUDGET,
              },
              run.token
            );
        if (answer.kind !== "plan" || answer.steps.length === 0) {
          break;
        }
        plans++;
        const outcome = await carryOut(
          [...answer.steps],
          read,
          run.game,
          theReader,
          () => {},
          { now, drags, onChain: noteChain, onMerged }
        );
        for (const [i, s] of outcome.done.entries()) {
          const shown =
            outcome.kind === "mismatch" && i === outcome.done.length - 1
              ? shownCreations(s, outcome.read.board)
              : (s.creations ?? []);
          create(shown);
          windLifts += shown.filter((c) => c.position !== s.to).length;
        }
        merges += outcome.merges;
        carried(outcome);
      }
      if (merges > from) {
        log(
          "info",
          `pairs — ${plural(merges - from, "Merge")} of what was left, to make room for Cooks`
        );
      }
    };

    // Cook and Merge repeat while fuel and Slots allow; never a Cook inside a
    // Burst. A hold Cooks the Board full first; the Fill hold then sorts it,
    // plays its Bursts, the highest pair first (ADR 0121), and Consolidates right
    // after each (ADR 0019, before any Cook); a Record hold plays one Burst
    // for the record and ends. With no Cook rate budget (#267) the round's
    // first Cooks stay in the station for fuel that comes inside the 1-minute
    // floor. The Fill hold plays one Burst a round (ADR 0052): the Cooks after
    // it may fill the Board again, for the next round. Fuel that does not come in time
    // leaves Slots empty: with the Wind the Burst then starts only when it is
    // worth most of one on the full Board (ADR 0121); without it the Merges are
    // made all the same (ADR 0119).
    if (fillHold) {
      fillWaitMs = 0;
    }
    if (run.onFilled !== undefined) {
      await cookRound(staysForFuel);
      if (emptySlots(read.board) === 0 && contextOf(read.board).windOwned) {
        await sortBoard();
      }
      progressAfter = boardProgress(read.board);
      highestTier = highestOn(read.board);
      fuelLeft = fuelAt();
      memory.fuel = { fuel: fuelLeft, at: now() };
      await run.onFilled({ read, reader: theReader, fuel: fuelLeft });
      need(await turnMoveOff(run.game, log), "MOVE");
      cleanups.drop();
      return summarize("done");
    }
    let hasBurst = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      await cookRound(staysForFuel && round === 0);
      const { windOwned } = contextOf(read.board);
      // With the Wind (ADR 0121): a held Burst was played and the Cooks after
      // it left Slots empty, so this round is over, see below.
      const isBurstDone = hasBurst && emptySlots(read.board) > 0;
      if (windOwned && !isBurstDone) {
        const board = onScreen(read.board);
        const start = hasPair(board)
          ? await planning.answer(
              {
                kind: "burst-start",
                board,
                context: contextOf(board),
                band,
                canCook,
              },
              run.token
            )
          : null;
        // A pair above the Tier limit starts no Wind chain, so its Merge spends
        // no sweep: it goes first where a sweep would be wasted, and where no
        // Fill hold's Consolidation comes after the Burst.
        const isSweepWasted =
          start?.starts !== true || cookBandLeft(board, band) === 0;
        if (
          (isSweepWasted || hold?.kind !== "fill") &&
          consolidation(board, contextOf(board)).freed > 0 &&
          (await consolidate()) > 0 &&
          isSweepWasted
        ) {
          // The Slots it freed are Cooked into, and the start is weighed again.
          continue;
        }
        if (start?.starts === false) {
          pairsKept = pairsOn(read.board);
          const lost = lostPresses();
          log(
            "info",
            lost > 0
              ? `no Burst yet — the game took none of the last ${plural(lost, "press", "presses")} of the Cook button, with ${plural(start.empty, "Slot")} empty and fuel counted for a Cook: ${pairsText(pairsKept)} kept`
              : canCook
                ? `no Burst yet — ${burstWaitText(start)}: ${pairsText(pairsKept)} kept for more Cooks`
                : `no Burst — ${burstWaitText(start)}: ${pairsText(pairsKept)} kept`
          );
          break;
        }
      }
      if (refused) {
        // No Burst of the Priority's; the pairs still make room for Cooks.
        if (windOwned) {
          await sortBoard();
        }
        await mergePairs();
        if (windOwned) {
          await consolidate();
        }
        break;
      }
      if (holding && hold !== null) {
        const empty = emptySlots(read.board);
        if (empty > 0 && hasBurst) {
          log(
            "info",
            `${holdName(hold.kind)} — ${plural(empty, "Slot")} still empty after the Bursts, and the fuel is used up: no more Merges this round`
          );
          break;
        }
        if (empty > 0) {
          log(
            "info",
            `${holdName(hold.kind)} — the fuel left ${plural(empty, "Slot")} empty: the Merges are made on the Board as it is`
          );
        }
        if (fillHold && hasBurst) {
          log(
            "info",
            "Fill hold — the Cooks after the held Burst filled the Board: the next round sorts and Merges it"
          );
          break;
        }
        if (hold.kind === "fill") {
          log(
            "info",
            hasBurst
              ? "Burst — Fill hold: the Cooks filled the Slots the last Bursts freed"
              : "Burst — Fill hold: sorted by Tier going down, the highest pair first, while there is fodder"
          );
          // Only the first held Burst is sorted for (ADR 0018).
          if (!hasBurst) {
            await sortBoard();
          }
          hasBurst = true;
          // The highest pair first until there is no fodder (ADR 0121), as
          // the Fill hold's forecast has it.
          const made = await burstRound("held");
          // Right after the held Burst, before any Cook (ADR 0019): the
          // Slots it frees are cooked into or parked.
          await consolidate();
          if (made === 0) {
            break;
          }
          continue;
        }
        holding = false;
        if (empty === 0) {
          log(
            "info",
            "Burst for a Combo record — the Board is full: one Burst, Combo score first"
          );
          await burstRound("record");
          continue;
        }
      }
      // Any other Burst: with the Wind it too wants the Board sorted.
      if (contextOf(read.board).windOwned) {
        await sortBoard();
      }
      if ((await burstRound()) === 0) {
        break;
      }
    }
    // The planner leaves a Merge that gains nothing now. The loop would end
    // here with the pair on the Board, so it is made (ADR 0119). With the Wind
    // no planner picks, and a pair left is kept on purpose (ADR 0121).
    if (cooks === 0 && merges === 0 && !contextOf(read.board).windOwned) {
      await mergePairs();
    }
    // Knowledge tab (#251, ADR 0013): levels pending from the Save, or the
    // bank the Cook Script left when newer, plus this Cycle's Creations.
    const remembered = memory.knowledge;
    const fromMemory = remembered !== null && remembered.at > receivedAt;
    if (!fromMemory) {
      memory.knowledge = null;
    }
    const knowledgeTab = await knowledgeAfterPark({
      game: run.game,
      token: run.token,
      log,
      ...(run.pause === undefined ? {} : { pause: run.pause }),
      bank: fromMemory ? remembered.bank : knowledgeBank(theStation),
      extraExp: creationExp(creationsMade, fires, knowledge.expPerCreation),
      settled,
    });
    need(knowledgeTab.backOnSushi, "Knowledge tab");
    knowledgeLevels = knowledgeTab.taken;
    memory.knowledge = { bank: knowledgeTab.bank, at: now() };

    const end = onScreen(read.board);
    if (hold !== null) {
      const owned = end.positions.filter((p) => p.kind === "slot").length;
      holdEnd = {
        kind: hold.kind,
        holding,
        filled: owned - emptySlots(end),
        owned,
        plannedCombo: hold.plannedCombo,
        record: hold.record,
      };
    }
    progressAfter = boardProgress(end);
    const highestAfter = highestOn(end);
    highestTier = highestAfter;
    newTiers = Array.from(
      { length: Math.max(0, highestAfter - highestBefore) },
      (_, i) => highestBefore + 1 + i
    );
    // The fuel the Cycle leaves, with all its time counted (#257).
    const endAt = now();
    const fuel = clock.at(endAt);
    isCookUnpaid = !canCook;
    pressesLost = lostPresses();
    isStaircase =
      pairsOn(end) === 0 &&
      end.positions.every(
        (p) => p.kind === "locked" || typeof p.sushi === "number"
      );
    isSlotToBuy = end.positions.some((p) => p.kind === "locked");
    memory.fuel = {
      fuel: pressesLost > 0 ? (fuelAtLoss ?? fuel) : fuel,
      at: endAt,
    };
    fuelLeft = fuel;
    bottleneckLeft = bottleneck({
      fuel,
      cost,
      gen: fuelGen(model, end),
      cap: model.fuelCap,
      emptySlots: emptySlots(end),
      fillHold,
    }).kind;

    need(await turnMoveOff(run.game, log), "MOVE");
    cleanups.drop();
    return summarize(refused ? "refused" : "done");
  };

  try {
    return await play();
  } catch (error) {
    if (error instanceof FrozenFrames) {
      cleanups.freeze();
      // What the screen shows no more may have changed: the next Run reads
      // the fuel bar and the fuel afresh.
      memory.cookTier = null;
      memory.fuel = null;
      // For the log only (ADR 0016): a locked or disconnected session plays
      // on, so whatever the check answers, or if it fails, the Run ends the
      // same way.
      try {
        const locked = await run.game.sessionLocked();
        log(
          "info",
          `Frozen Frames — the Windows session reports ${locked ? "locked or disconnected" : "unlocked"} (for the log: a locked session plays on, ADR 0016)`
        );
      } catch (sessionError) {
        log(
          "info",
          `Frozen Frames — the Windows session state could not be read: ${sessionError instanceof Error ? sessionError.message : String(sessionError)}`
        );
      }
      throw error;
    }
    // `goAway` logs the message, which for a stop only names the step.
    throw inItsWords(error);
  }
};
