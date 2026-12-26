// Auto (#241, ADR 0012): one Cycle per Run. Open the station, MOVE off,
// Tier Vision on (without Tier Vision only shop); read the Board and take
// the Save; shop while parked; Slot layout and Fires; Cook and read; Merge
// with the Priority's objective; Cook and Merge again while fuel and Slots
// allow; Salt and Pepper (#242); park; Saffron; shop again; MOVE off;
// return the next-run time.
//
// Frozen Frames (#243, frozen.ts): judged on every Board wait that times
// out; a locked or disconnected session plays on (ADR 0016). The hold
// (`@/shared/sushi/hold`): with Heat of the East Wind every Cycle Cooks and
// holds its Bursts while a Slot is empty, then Salts and Bursts on the full
// Board (the Fill hold, #261, ADR 0015; one held Burst a Cycle with no Cook
// rate budget, ADR 0052), and Cooks `c* - k` within the Cook
// rate budget; without the Wind, with Combo Meter, a full-Board Burst that
// beats the best Combo does the same for one Burst (the Record hold, #252).
// The Knowledge tab (#251, knowledge-tab.ts) after the park and Saffron. The
// Cycle summary (#250) grows from `CycleSummary`, the only source of the
// summary line.

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import { errorMessage } from "@/shared/error-message";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/save-lag";
import {
  type ArrangementKind,
  arrangementText,
  staircaseText,
} from "@/shared/sushi/arrange";
import {
  type Board,
  contextFromSave,
  highestOn,
  type SushiContext,
  slotName,
  stationWithBoard,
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
  ShakerKind,
} from "@/shared/sushi/cycle-summary";
import {
  type BurstMode,
  burstPriority,
  COMBO_RECORD_STAT,
  cookBandLeft,
  fillHoldOnly,
  type Hold,
  HOLD_BUDGET,
  holdName,
  isHeld,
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
  KNOWLEDGE_RATE_WINDOW_HOURS,
  fireModelFromSave,
  knowledgeRateFromSave,
} from "@/shared/sushi/knowledge-rate";
import {
  type NextStep,
  type NextStepsInput,
  saveBoard,
  stepLine,
} from "@/shared/sushi/next-steps";
import {
  bottleneck,
  cookTierOnBar,
  emptySlots,
  fuelCost,
  fuelGen,
  NEXT_CYCLE_MIN_MINUTES,
  parkedLayout,
  autoCookTier,
  cookTierReason,
  cookTierText,
  type StationModel,
} from "@/shared/sushi/optimizer";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import {
  boardProgress,
  type BurstEnded,
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  type Plan,
  type PlanStep,
  planStepsText,
} from "@/shared/sushi/planner";
import type { ObjectiveSpec } from "@/shared/sushi/planning";
import { type Creation, cookCreation } from "@/shared/sushi/rules";
import {
  cookRateBudgetOf,
  settingOn,
  withCookRateBudget,
} from "@/shared/sushi/settings";
import {
  SHAKER_KINDS,
  shakerFuelOf,
  shakersOwned,
} from "@/shared/sushi/shakers";
import { planPark } from "@/shared/sushi/sort";
import { planOfSteps, plansOf, replaySteps } from "@/shared/sushi/staircase";
import { upgradeTerms } from "@/shared/sushi/upgrade-terms";
import { saffronBucks, shopMetrics } from "@/shared/sushi/upgrades";
import { plural } from "@/shared/sushi/words";
import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import type { Game, Point, Target } from "../../../game/game";
import { isCancellation } from "../../../game/protocol";
import type { RunSave } from "../../../save/run-save";
import {
  type CancellationToken,
  createCancellationToken,
  delay,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { type Away, endsHere } from "../../_shared/away/go-away";
import { CharacterIsAway } from "../../_shared/away/journey";
import { FrozenFrames } from "../../_shared/back-off";
import {
  type AutoResult,
  type ExitCleanup,
  noExit,
  type OnExit,
  type WorkEnd,
} from "../../define-script";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  type SushiSave,
  sushiSaveOf,
} from "./board-reader";
import { bucksAtLeast, readBucks } from "./bucks-text";
import {
  type FrozenState,
  frozenState,
  frozenWait,
  judgeTimedOutWait,
} from "./frozen";
import { cookTierClicks, readFuelBar, setFuelBar } from "./fuel-bar";
import { createFuelClock, fuelFloorAtMiss, paceAfterMiss } from "./fuel-clock";
import { type FuelShown, fuelAtLeast, readFuel } from "./fuel-text";
import { knowledgeAfterPark } from "./knowledge-tab";
import { createLiveTracker, type LiveSink } from "./live-cycle";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import {
  type ShakerRun,
  useSaffronAfterPark,
  useShakersAfterBursts,
} from "./shakers";
import {
  type RememberedGate,
  rememberGate,
  type ShopRun,
  shopPreCheck,
  shopVisit,
} from "./shop";
import {
  activeTab,
  openStation,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import {
  type CarriedStep,
  type ChainCheck,
  carryOut,
  carrySwaps,
  chainLine,
  DROPPED_DRAGS_LIMIT,
  droppedInARow,
  firstRead,
  MAX_PLANS,
  type ModeLog,
  parkLayout,
  upgradeOverlay,
} from "./sushi-modes";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import type { CycleTrip } from "./trip";

/** A failed Cycle comes back this long after it ends (ADR 0012). */
export const FAILED_CYCLE_RETRY_MINUTES = 5;
/** The Cook button (#209). */
export const COOK_BUTTON: Point = { x: 932, y: 203 };
/** How long the read after a Cook waits for the cooked sushi (untested live; tune there). */
export const COOK_WAIT_MS = 1500;
/**
 * The share of a Cook's cost a Fill hold wait adds on top of it (#293, #244
 * pass 4). On screen the game's generation matched the clock within 1 %,
 * yet a Cook clicked the moment the clock reached its cost missed at the
 * first wait of every Cycle: the game credits fuel in 0.1 s steps, and its
 * time trails the wall clock a little while the window is captured. The
 * margin is paid once a Cycle: the Cook after it leaves it in the clock, so
 * the waits after it are a Cook's fuel each, 0.3 of a Cook ahead. The
 * game trails the formulas by about 1-3 % while Auto works the window, so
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

/**
 * The character stays in the town when the next Cycle is due within this time
 * of a Cycle's end (#758, ADR 0116): a trip home and out again, with its wait
 * for a Save, can take as long. Proposed, not yet confirmed by the owner.
 */
export const STAY_IN_TOWN_MS = 5 * 60_000;

/** Cook-then-Burst rounds in one Cycle at most; a guard. */
export const MAX_ROUNDS = 50;

/**
 * What Auto knows better than the Save between Cycles: the Cook tier it set
 * on the fuel bar, the fuel it left and the best Combo its own Bursts and
 * Salts made (#252). Each is dropped when a Save shows it or one received a
 * cloud-write interval later still does not (the Save wins).
 */
export type AutoMemory = {
  cookTier: { tier: number; at: number } | null;
  fuel: { fuel: number; at: number } | null;
  /** The Knowledge bank Auto left (#251): its Creations' EXP and the levels it took. */
  knowledge: { bank: KnowledgeBank; at: number } | null;
  combo: { combo: number; at: number } | null;
  /** The bucks Auto counted when its last Cycle ended: the Save less its purchases plus its Saffron uses (#244). */
  bucks: { bucks: number; at: number } | null;
  /** The Research gate the last shop visit read from a banner (#305): a visit is skipped on it when nothing fits. */
  shopGate: RememberedGate | null;
  /**
   * The fuel clock's pace a miss taught (#293): the share of the formulas'
   * generation the game gives while Auto works the window. Kept until the
   * app restarts; the next miss it causes teaches it again.
   */
  pace: number | null;
};

export const createAutoMemory = (): AutoMemory => ({
  cookTier: null,
  fuel: null,
  knowledge: null,
  combo: null,
  bucks: null,
  shopGate: null,
  pace: null,
});

/**
 * After a Game restart (#457): what Auto saw or did in the game may be lost, so
 * it is read again from the screen or the Save. The pace is no such fact: it
 * says how the game runs on this machine.
 */
export const forgetGame = ({
  memory = autoMemory,
  frozen = frozenState,
  overlay = upgradeOverlay,
}: Pick<AutoRun, "memory" | "frozen" | "overlay"> = {}): void => {
  Object.assign(memory, { ...createAutoMemory(), pace: memory.pace });
  frozen.waitMinutes = null;
  overlay.clear();
};

/** The app's memory, kept across Runs (one Cycle is one Run). */
export const autoMemory: AutoMemory = createAutoMemory();

export type AutoRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  log: ModeLog;
  now?: () => number;
  /** Where Frames with Unreadable Slots are kept. */
  frameDir?: string;
  /** The Advisor's settings, read each Cycle from the Run args. */
  settings?: SushiSettings;
  onExit?: OnExit;
  /** Defaults to the app's `upgradeOverlay`. */
  overlay?: UpgradeOverlay;
  /** Defaults to the app's `autoMemory`. */
  memory?: AutoMemory;
  /** Frozen Frames across Cycles (#243); defaults to the app's `frozenState`. */
  frozen?: FrozenState;
  doubler?: Target | null;
  /**
   * Auto's kept Cycle summaries of the sessions that ran since a time (any
   * session): the Knowledge rate's Creations (#253). Absent: from Cooks.
   */
  recentCycles?: (since: number) => readonly CycleSummary[];
  /** Asked before the first input: throws while an unfinished Minehead game
   *  stands (ADR 0075). The Cycle then comes back like a failed one. */
  noGameStands?: () => Promise<void>;
  /**
   * Takes the character to the World 7 town for the Cycle and back (#740, ADR
   * 0115). The Script always gives it. Absent, for tests of the Cycle itself:
   * the character stands in the town already, and stays.
   */
  trip?: CycleTrip;
  /**
   * What the Queue has before this item's own next Run at that time, or null
   * when that Run comes next (`ScriptContext`). Only then may the character
   * stay in the town between two Cycles; absent, it always comes home.
   */
  beforeNextRun?: ((at: number) => string | null) | undefined;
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
  /** Where the Live Cycle goes (#278); absent, nothing is published. */
  live?: LiveSink;
};

export type { CycleResult, CycleSummary };
export { COOK_TIER_SUSHI, cookTierClicks } from "./fuel-bar";

export type AutoCycle = AutoResult & {
  readonly summary: CycleSummary;
};

/** How a Cycle that ran to its sleep ended: its summary waits for the trip
 *  home. */
type CycleEnding = {
  result: Extract<CycleResult, "done" | "refused">;
  nextCycleAt: number;
  why: string;
};

/** A stop already logged by the step that met it: the Cycle fails. */
class CycleStop extends Error {}

const need = (ok: boolean, why: string): void => {
  if (!ok) {
    throw new CycleStop(why);
  }
};

const amount = (n: number): string =>
  !Number.isFinite(n)
    ? String(n)
    : Math.abs(n) >= 1e6
      ? n.toExponential(2)
      : `${Math.round(n)}`;

const clock = (at: number): string => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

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
    `Cycle ${s.result} in ${duration(s.end - s.start)}`,
    `Progress ${amount(s.progressBefore)} -> ${amount(s.progressAfter)}, highest Tier ${s.highestTier}`,
    `bucks ${amount(s.bucks)} (${amount(s.bucksPerHour)}/h), ${plural(s.upgradesBought.length, "upgrade")} bought`,
    s.fuel === null
      ? "fuel not reached"
      : `fuel ${amount(s.fuel)}${s.bottleneck === null || s.bottleneck === "none" ? "" : ` (${s.bottleneck === "fuel" ? "fuel" : "Slots"} is the Bottleneck)`}`,
    `${plural(s.cooks, "Cook")}, ${plural(s.merges, "Merge")}, ${plural(s.windLifts, "Wind lift")}${s.saltLifts > 0 ? `, ${plural(s.saltLifts, "Salt lift")}` : ""}`,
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
    ...(s.shakersUsed.length === 0
      ? []
      : [
          `Shakers ${s.shakersUsed.map((u) => `${u.shaker} x${u.count}`).join(" ")}`,
        ]),
    s.unreadable.length === 0
      ? "no Unreadable Slot"
      : `Unreadable Slots ${s.unreadable
          .map(
            (u) => `${slotName(u.position)}${u.frame ? ` (${u.frame})` : ""}`
          )
          .join(" ")}`,
    `next Cycle at ${clock(s.nextCycleAt)} — ${s.nextCycleWhy}`,
  ].join("; ");

/** The first empty Slot in row-major order: where a Cook lands (#207). */
const firstEmpty = (board: Board): number =>
  board.positions.findIndex((p) => p.kind === "slot" && p.sushi === null);

/** The Cook tier the fuel bar shows: the Save's, or the one Auto set since. */
const barTier = (save: SushiSave, memory: AutoMemory): number => {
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

/** The best Combo: the Save's, or the higher one Auto made since. */
export const comboRecord = (save: SushiSave, memory: AutoMemory): number => {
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
 * Fuel now, from the Save (or what Auto left, when that is newer) plus what
 * the Board made since, at most the cap. The screen has the last word: a
 * Cook that does not happen means less fuel than its cost.
 */
const fuelNow = (
  save: SushiSave,
  memory: AutoMemory,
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
 * The Shakers' run, built fresh at each use; null when "Let Auto use
 * Shakers" is off or no Shaker is owned (the panel is not even read).
 */
const shakerRun = (
  settings: SushiSettings,
  levels: readonly number[],
  build: () => ShakerRun
): (() => ShakerRun) | null => {
  const owned = shakersOwned(levels);
  return settingOn(settings.letAutoUseShakers) &&
    (owned.salt || owned.pepper || owned.saffron)
    ? build
    : null;
};

/** Runs one Cycle and returns when the next is worth running. */
export const runAutoCycle = async (run: AutoRun): Promise<AutoCycle> => {
  const now = run.now ?? Date.now;
  const start = now();
  // The Live Cycle (#278): what Auto already decides and logs, published.
  const live = createLiveTracker({
    ...(run.live === undefined ? {} : { sink: run.live }),
    now,
  });
  /** The latest error line: why a step stopped the Cycle. */
  let problem: string | null = null;
  const log: ModeLog = (level, msg) => {
    if (level === "error") {
      problem = msg;
    }
    run.log(level, `sushi-auto: ${msg}`);
    live.say(level, msg);
  };
  const memory = run.memory ?? autoMemory;
  const frozen = run.frozen ?? frozenState;
  const overlay = run.overlay ?? upgradeOverlay;
  const settings = run.settings ?? {};
  const buying = settingOn(settings.letAutoBuyUpgrades);
  const planning = run.planning ?? inPlacePlanning;
  const forecasting = run.forecasting ?? planning;
  const nextStepsOf = (input: NextStepsInput) =>
    planning.answer({ kind: "next-steps", input }, run.token);

  let station: SushiStationData | null = null;
  let progressBefore = 0;
  let progressAfter = 0;
  let spent = 0;
  /** The bucks at the Cycle's start: the Save's, or Auto's own count when newer. */
  let bucksFrom: number | null = null;
  /** Saffron's bucks this Cycle, counted as `saffronBucks` (#244). */
  let gained = 0;
  /** What refused clicks showed the count to be short by (#244 live). */
  let shortfall = 0;
  /**
   * When Auto last changed its count away from the Save's (a purchase, a
   * refused click, a Saffron use), carried from the last Cycle (#318).
   */
  let countChangedAt: number | null = null;
  const bucksLeft = (): number =>
    (bucksFrom ?? station?.bucks ?? 0) - spent - shortfall + gained;
  let purchases = 0;
  const bought: { id: number; level: number }[] = [];
  let cooks = 0;
  let merges = 0;
  let windLifts = 0;
  let saltLifts = 0;
  const shakersUsed = new Map<ShakerKind, number>();
  const useShaker = (kind: ShakerKind): void => {
    shakersUsed.set(kind, (shakersUsed.get(kind) ?? 0) + 1);
  };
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
  /** The Cook tier on the fuel bar as Auto last read or set it (#264). */
  let barAtEnd: number | null = null;
  /** The longest Wind chain of the Cycle's Merges, planned and read (#265). */
  let longestWindChain: CycleSummary["longestWindChain"] = null;
  /** When the Cycle's last drag of a Burst was sent (#265). */
  const drags: { lastAt: number | null } = { lastAt: null };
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
  /** The Arrangement picked before the held Burst (#272). */
  let arrangement: ArrangementKind | null = null;
  /**
   * The Arrangement's forecast Burst, split at its plan ends: the next held
   * Burst's stop is weighed on it (ADR 0048); used once.
   */
  let arrangedEnds: readonly PlanEnd[] | null = null;
  /**
   * The Arrangement's forecast Burst when its second staircase was moved: the
   * next held Burst plays its steps (ADR 0060); used once.
   */
  let arrangedPlans: (readonly PlanStep[])[] = [];
  /** Where each held Burst stopped (ADR 0048). */
  const burstStops: BurstStopEnd[] = [];
  let consolidationEnd: CycleSummary["consolidation"] = null;
  /** How long the fill waited on fuel; null when the Cycle does not stay for it (ADR 0052). */
  let fillWaitMs: number | null = null;
  let highestTier = 0;
  let newTiers: number[] = [];
  let fuelLeft: number | null = null;
  let bottleneckLeft: CycleBottleneck | null = null;
  let fireChanges: CycleSummary["fireChanges"] = [];
  let slotMoves: CycleSummary["slotMoves"] = { done: 0, deferred: 0 };
  let priorityRefused = false;
  let reader: BoardReader | null = null;
  /** The Fires Auto read or set in its Slot layout, null before it ran. */
  let firesOnScreen: readonly number[] | null = null;
  let levels: readonly number[] = [];
  /** The steps `finish()` planned: the Live Cycle's next Cycle (#278). */
  let endSteps: readonly NextStep[] | null = null;
  /** The running Burst's Merges, not yet in `merges`: the Live Cycle's count. */
  let burstMerges = 0;
  /** Whether the Cycle got to the station. */
  let hasStarted = false;
  /** Another Auto has the character: one line says so, and no summary line. */
  let isAway = false;
  /** Set when the Cycle ends on Frozen Frames: its exit cleanups send no input. */
  let endedFrozen = false;
  /** The exit cleanups still to run. */
  const cleanups = new Set<{ cleanup: ExitCleanup; remove: () => void }>();
  const onExit: OnExit = (cleanup) => {
    const removeFromRun = (run.onExit ?? noExit)(async (game) => {
      if (endedFrozen) {
        log(
          "warn",
          "exit cleanup skipped — the Cycle ended on Frozen Frames: no input sent; the next Cycle sets the station right"
        );
        return;
      }
      await cleanup(game);
    });
    const kept = {
      cleanup,
      remove: () => {
        cleanups.delete(kept);
        removeFromRun();
      },
    };
    cleanups.add(kept);
    return kept.remove;
  };
  /**
   * Runs the exit cleanups while the station is still open: they click on it,
   * and at the Run's end the character is on its own map (#740).
   */
  const cleanUpInStation = async (): Promise<void> => {
    for (const { cleanup, remove } of cleanups) {
      try {
        await cleanup(run.game);
      } catch (error) {
        if (isCancellation(error)) {
          throw error;
        }
        log("warn", `an exit cleanup failed — ${errorMessage(error)}`);
      }
      remove();
    }
  };

  /**
   * The station with the Board Auto read last (#277): the Save trails it by
   * minutes, so after a Burst its Board still holds the old sushi.
   */
  const stationShown = (): SushiStationData | null => {
    const lastRead = reader?.lastBoard() ?? null;
    return station === null || lastRead === null
      ? station
      : stationWithBoard(
          station,
          firesOnScreen === null
            ? lastRead
            : { ...lastRead, fires: firesOnScreen }
        );
  };

  /**
   * The bucks on screen win over the count (ADR 0047): when the line reads,
   * the count starts from it and drops what the Save, memory, the purchases
   * and the Saffron had counted. Read on the SUSHI tab only. A line that
   * does not read leaves the count as it was.
   */
  const countFromScreen = async (where: string): Promise<void> => {
    const shown = await readBucks(run.game);
    if (shown === null) {
      return;
    }
    const counted = bucksLeft();
    bucksFrom = bucksAtLeast(shown);
    spent = 0;
    shortfall = 0;
    gained = 0;
    countChangedAt = now();
    log(
      "info",
      `bucks — the screen shows ${shown.text} ${where}; Auto had counted ${amount(counted)}: the count starts from the screen`
    );
  };

  const summarize = (
    result: CycleResult,
    nextCycleAt: number,
    nextCycleWhy: string,
    work: WorkEnd = { kind: "done" }
  ): AutoCycle => {
    // A Cycle that never got to the station leaves the freeze's state to the
    // next one, which has to drop what Auto remembered.
    if (hasStarted && result !== "frozen") {
      frozen.waitMinutes = null;
    }
    if (station !== null) {
      memory.bucks =
        countChangedAt === null
          ? null
          : { bucks: bucksLeft(), at: countChangedAt };
    }
    const record = recordBefore;
    const recordAfter = Math.max(record, bestCombo ?? 0);
    const shown = stationShown();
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
      bucks: bucksLeft(),
      // A record this Cycle made counts at once (#264).
      bucksPerHour:
        shown === null
          ? 0
          : shopMetrics(shown, recordAfter).bucksPerHour(levels),
      fuel: fuelLeft,
      bottleneck: bottleneckLeft,
      cooks,
      merges,
      windLifts,
      saltLifts,
      creations: [...created]
        .sort(([a], [b]) => a - b)
        .map(([tier, count]) => ({ tier, count })),
      upgradesBought: [...bought],
      fireChanges,
      slotMoves,
      shakersUsed: SHAKER_KINDS.flatMap((shaker) => {
        const count = shakersUsed.get(shaker) ?? 0;
        return count > 0 ? [{ shaker, count }] : [];
      }),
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
      nextCycleAt,
      nextCycleWhy,
    };
    // Before the summary line: a failed Cycle's now line stays its error.
    live.end(result === "done" || result === "refused" ? "between" : result, {
      steps: endSteps,
      nextCycleAt,
      why: nextCycleWhy,
    });
    if (!isAway) {
      const unreadable = summary.unreadable.length > 0;
      log(
        result === "failed"
          ? "error"
          : result === "frozen" || unreadable
            ? "warn"
            : "info",
        summaryLine(summary)
      );
    }
    return { nextRunAt: nextCycleAt, work, summary };
  };

  /** The Save this Cycle plays by; stops the Cycle without one. */
  const readSave = () => {
    const snapshot = run.save.latest();
    const save = sushiSaveOf(snapshot);
    const parsed = snapshot === null ? null : parseSushiStation(snapshot.save);
    if (snapshot === null || save === null || parsed === null) {
      log(
        "error",
        "stop — no Save yet: Auto needs it for the upgrades, the fuel and the highest Tier ever"
      );
      throw new CycleStop("no Save");
    }
    return { snapshot, save, parsed };
  };

  /** The Cycle in the station, from its opening to MOVE off at its end. */
  const play = async (): Promise<CycleEnding> => {
    hasStarted = true;
    // After Frozen Frames (#243) what Auto remembered may be stale. The wait
    // starts over only once a Cycle ends other than frozen (`summarize`).
    if (frozen.waitMinutes !== null) {
      memory.cookTier = null;
      memory.fuel = null;
      memory.shopGate = null;
      log(
        "info",
        "the Cycle after Frozen Frames — the Cook tier, fuel and Research gate Auto remembered are dropped; the Board is read and planned afresh"
      );
    }
    const { snapshot, save, parsed } = readSave();
    // The Cook rate budget is the settings' (#267): every forecast built from
    // the station counts the same Cook tier.
    const theStation: SushiStationData = withCookRateBudget(parsed, settings);
    station = theStation;
    recordBefore = comboRecord(save, memory);
    const receivedAt = snapshot.receivedAt;
    // Auto's own count of bucks wins until a Save received a cloud-write
    // interval after its last change, which shows its purchases and Saffron
    // uses (the Save can trail the game by minutes). Kept longer, the count
    // never hears of the bucks the Board earns (#318 live: 1.49e+34 for an
    // hour of back-to-back Cycles, at 4e35 bucks an hour).
    if (
      memory.bucks !== null &&
      receivedAt <= memory.bucks.at + CLOUD_WRITE_INTERVAL_MS
    ) {
      bucksFrom = memory.bucks.bucks;
      countChangedAt = memory.bucks.at;
    } else {
      memory.bucks = null;
    }
    const levelsNow = (): number[] =>
      overlay.levels(
        { levels: theStation.upgradeLevels, receivedAt },
        (level, msg) => log(level, msg)
      );
    levels = levelsNow();
    const cycles: CycleHistory = {
      now: now(),
      summaries:
        run.recentCycles?.(now() - KNOWLEDGE_RATE_WINDOW_HOURS * 3_600_000) ??
        [],
    };
    // The Knowledge rate (#253): its term scores Auto's upgrades, its
    // Knowledge worth the planner's Creations.
    const knowledgeRate = knowledgeRateFromSave(theStation, cycles);
    progressBefore = boardProgress(saveBoard(theStation));
    progressAfter = progressBefore;
    highestTier = highestOn(saveBoard(theStation));

    // Asked before the trip too: the player can have started a game since.
    await run.noGameStands?.();
    need(await openStation(run.game, run.token, log), "station");
    need(await turnMoveOff(run.game, log), "MOVE");

    const shop = async (): Promise<void> => {
      if (!buying) {
        return;
      }
      await countFromScreen("before the shop");
      const visit: ShopRun = {
        game: run.game,
        token: run.token,
        log,
        now,
        station: { ...theStation, bucks: bucksLeft() },
        receivedAt,
        overlay,
        reserveHours: settings.reserveHours ?? 0,
        doubler: run.doubler ?? null,
        extraTerms: upgradeTerms(theStation, cycles, knowledgeRate),
        bestCombo: recordBefore,
        ...(run.pause === undefined ? {} : { pause: run.pause }),
      };
      // Nothing to buy on the gate the last visit read: the tab stays shut (#305).
      const check = shopPreCheck(visit, memory.shopGate);
      if (!check.visit) {
        log("info", `shop skipped — ${check.why}`);
        return;
      }
      log("info", `shop — ${check.why}: the UPGRADE tab opens`);
      live.enter("buy");
      const result = await shopVisit(visit);
      memory.shopGate = rememberGate(result.gateRead, theStation, now());
      purchases += result.purchases;
      spent += result.spent;
      shortfall += result.shortfall;
      if (result.spent > 0 || result.shortfall > 0) {
        countChangedAt = now();
      }
      bought.push(...result.bought);
      levels = levelsNow();
      // No Fire, Cook, Shaker or drag on a tab that is not the Board (#314).
      need(result.backOnSushi, "SUSHI tab after shopping");
    };

    const finish = async (
      board: Board | null,
      fuel?: number
    ): Promise<CycleEnding> => {
      await countFromScreen("at the Cycle's end");
      const steps = await nextStepsOf({
        station: {
          ...theStation,
          upgradeLevels: [...levels],
          bucks: bucksLeft(),
        },
        levels,
        settings,
        cycles,
        bestCombo: Math.max(recordBefore, bestCombo ?? 0),
        ...(barAtEnd === null ? {} : { cookTierOnBar: barAtEnd }),
        ...(board === null ? {} : { board }),
        ...(fuel === undefined ? {} : { fuel }),
      });
      endSteps = steps.steps;
      const sleep = steps.steps.find((s) => s.kind === "sleep")!;
      log("info", stepLine(sleep));
      return {
        result: priorityRefused ? "refused" : "done",
        nextCycleAt: now() + steps.nextCycleMinutes * 60_000,
        why: sleep.reason.replace(/^the next useful action: /, ""),
      };
    };

    let shopped = false;
    if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
      await shop();
      shopped = true;
      if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
        need(await turnMoveOff(run.game, log), "MOVE");
        return await finish(null);
      }
      log(
        "info",
        "Sushi Tier Vision bought — the Board can be read, so this Cycle plays on"
      );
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
      checkScreen: async () => {
        const tab = await activeTab(run.game);
        if (tab !== "sushi") {
          log(
            "error",
            `stop — the Board read came from ${tab === null ? "no station tab" : `the ${tab.toUpperCase()} tab`}, not the SUSHI tab`
          );
          throw new CycleStop("SUSHI tab");
        }
      },
    });
    const theReader = reader;
    const read0 = await firstRead(run.game, theReader, log);
    need(read0 !== null, "Tier Vision");
    let read: BoardRead = read0!;
    live.counters(() => ({
      cooks,
      merges: merges + burstMerges,
      board: read.board,
    }));

    if (!shopped) {
      await shop();
      if (purchases > 0) {
        // An upgrade can change the Board (a Slot): read it fresh.
        read = await theReader.read();
      }
    }

    const modelNow = (): StationModel =>
      fireModelFromSave(
        { ...theStation, upgradeLevels: [...levels] },
        cycles,
        knowledgeRate
      );
    const model = modelNow();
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

    const plannedSteps = (
      await nextStepsOf({
        station: { ...theStation, upgradeLevels: [...levels] },
        bestCombo: recordBefore,
        cookTierOnBar: onBar,
        board: read.board,
        fuel: fuelAt(),
        levels,
        settings,
        cycles,
      })
    ).steps;
    live.planned(plannedSteps);
    const say = (
      kind: NextStep["kind"],
      level: "info" | "warn" = "info"
    ): void => {
      const step = plannedSteps.find((s) => s.kind === kind);
      if (step !== undefined) {
        log(level, stepLine(step));
      }
    };

    // Slot layout and Fires (#218, ADR 0010, 0013).
    live.enter("slots", "fires");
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
    firesOnScreen = fires;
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
    /** The Advisor's step planned on the Save's Fires: its line only when its Tier is this pick's. */
    const stepAgrees = !picking || pick.tier === pickBeforePark.tier;
    const pickLine = (): string =>
      `${cookTierText(pick)} — ${cookTierReason(pick, model)}; on the Fires on screen, the Save's trail them`;

    live.enter("cook-tier");
    if (cookTier !== onBar) {
      const clicks = cookTierClicks(onBar, cookTier, model.maxCookTier);
      const step = stepAgrees
        ? plannedSteps.find((s) => s.kind === "cook-tier")
        : undefined;
      log(
        "info",
        `${step === undefined ? `set the fuel bar to ${stepAgrees ? cookTierText(pick) : pickLine()} — the fuel bar shows Tier ${onBar}` : stepLine(step)}; ${plural(clicks, "click")} on the fuel bar's sushi`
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
      if (stepAgrees) {
        say("cook-tier");
      } else {
        log("info", pickLine());
      }
    }
    barAtEnd = cookTier;
    const cost = fuelCost(cookTier);
    const bonusTiers = cookBonusTiers({
      ...theStation,
      upgradeLevels: [...levels],
    });
    say("cook");

    // Burst with the Priority's objective (ADR 0010, 0013).
    const comboMeter = contextOf(read.board).comboMeterOwned;
    if (comboMeter) {
      bestCombo = 0;
    }
    const refused = priority === "combo-record" && !comboMeter;
    priorityRefused = refused;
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
              cookTier,
              record: recordBefore,
              priority,
            },
          },
          run.token
        );
    if (hold === null) {
      say("burst", refused ? "warn" : "info");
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
    /** A Burst's or a Salt's Combo: kept as Auto's record when it beats it. */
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
     * what the running Burst made. A held Burst and the record Burst are
     * played Combo first (ADR 0039, #252). Under the Fill hold every Burst is
     * held, and no Merge is charged for the Charcoal it frees (ADR 0035).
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
    /**
     * Cooks into the empty Slots while the fuel lasts, each read. `stay`
     * (#267): when the next Cook's fuel comes inside the 1-minute floor, wait
     * for it in the station instead of ending the Cycle. The fuel is the
     * clock's (#257), so a Cook goes as soon as its fuel is there: the time
     * the last Cook's click and read took counts toward it.
     */
    const cookRound = async (stay = false): Promise<number> => {
      const made: string[] = [];
      live.enter("cook");
      /** The wait is logged once a round, not once a Cook (#257). */
      let told = false;
      /** The round's first wait for fuel: from there the fuel paces it. */
      let waitedFrom: number | null = null;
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
              `Fill hold — fuel for the next Cook of Tier ${cookTier} in ${duration(ms)}, inside the ${NEXT_CYCLE_MIN_MINUTES} min floor: the Cycle stays in the station and waits for it`
            );
            told = true;
          }
          waitedFrom ??= now();
          live.fuelAt(now() + ms);
          await wait(ms);
          live.fuelAt(null);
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
        const clickAt = now();
        const fuelAtClick = clock.at(clickAt);
        const generatedAtClick = clock.generated();
        const readAtClick = readAt;
        await run.game.click(COOK_BUTTON, SUSHI_CLICK_OPTIONS);
        theReader.acted([at]);
        read = await theReader.read({
          until: {
            previous: before.read,
            watch: [at],
            timeoutMs: COOK_WAIT_MS,
          },
        });
        const p = read.board.positions[at];
        const sushi = p?.kind === "slot" ? p.sushi : null;
        if (sushi === null) {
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
          const lost =
            proof !== null || (atClick !== null && atClick.low >= cost);
          const unsure = !lost && atClick !== null && atClick.high >= cost;
          const pace =
            missed === null && !lost && !unsure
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
            seen !== null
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
          const again = stay && missed !== "zero";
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
                    : "the fuel is counted from 0 at this Cook and the Fill hold waits for a Cook's fuel";
          const why =
            proof !== null
              ? `, though the screen showed ${proof.text} fuel at the click for a cost of ${amount(cost)}: the click was lost or the sushi came late`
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
        lastCook = generatedAtClick;
        clock.set(fuelAtClick - cost, clickAt);
        cooks++;
        live.update();
        if (typeof sushi === "number") {
          create([cookCreation(at, sushi)]);
        }
        made.push(
          `${slotName(at)} ${sushi === "unreadable" ? "?" : `T${sushi}`}`
        );
        // A Cook outside the Cook tier and its bonus says the bar is
        // elsewhere: Auto keeps the Tier the bar shows, not a trailing Save's
        // (#244 pass 4: from the Save, the next Cycles clicked it further off).
        const off =
          typeof sushi !== "number"
            ? null
            : sushi < cookTier
              ? `below the Cook tier ${cookTier}`
              : sushi > cookTier + bonusTiers
                ? `above the Cook tier ${cookTier} and its Cook bonus of ${plural(bonusTiers, "Tier")}`
                : null;
        if (off !== null) {
          const shown = await readFuelBar(run.game);
          log(
            "warn",
            `cook — Tier ${String(sushi)} came out at ${slotName(at)}, ${off}: ${
              shown === null
                ? "the fuel bar's Tier does not read"
                : `the fuel bar shows Tier ${shown}`
            }; no more Cooks this Cycle`
          );
          memory.cookTier = shown === null ? null : { tier: shown, at: now() };
          stopCooking = true;
        }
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
        throw new CycleStop("plans");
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
        throw new CycleStop("dropped");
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
            cookTier,
            burst:
              ends === null
                ? {
                    kind: "forecast",
                    board,
                    context: contextOf(board),
                    objective: objectiveOf(board, 0, "held"),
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
     * Burst (#252) is one Burst, Combo score first; a held Burst is played
     * Combo first too (ADR 0039) and keeps going past a "Burst ended", until
     * the plan its stop picked (ADR 0048).
     */
    const burstRound = async (mode: BurstMode = "free"): Promise<number> => {
      const oneBurst = mode === "record";
      let made = 0;
      live.enter("burst");
      const stopping = mode === "held" ? askStop() : null;
      /** The forecast's plans still to play, each as its drags (ADR 0060). */
      let forecastPlans = mode === "held" ? arrangedPlans : [];
      arrangedPlans = [];
      /** The held Burst's plans with a Merge, carried out; a forecast plan counts once all its steps are made. */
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
            ? `; ${cookBandLeft(board, cookTier)} sushi left unlifted at or under the Cook band (Tier ${cookTier + 1})${cut ? ", kept for the next Burst" : ""}`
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
        const objective = objectiveOf(board, combo, mode);
        const since = lastMergeAt === null ? undefined : now() - lastMergeAt;
        const next =
          forecastPlans.length === 0
            ? null
            : replaySteps(board, context, forecastPlans[0]!);
        if (forecastPlans.length > 0 && next === null) {
          log(
            "info",
            "Burst — the Board as read no longer takes the forecast's next Merges: the planner plays the rest of the Burst"
          );
          forecastPlans = [];
        }
        let result: Plan | BurstEnded =
          next !== null
            ? planOfSteps(next)
            : await planning.answer(
                {
                  kind: "plan",
                  board,
                  context,
                  objective,
                  budget: {
                    ...DEFAULT_BUDGET,
                    ...(since === undefined ? {} : { msSinceLastMerge: since }),
                  },
                },
                run.token
              );
        if (result.kind === "burst-ended") {
          log("info", `Burst ended — ${result.reason}`);
          if (oneBurst) {
            break;
          }
          endBurst();
          lastMergeAt = null;
          result = await planning.answer(
            {
              kind: "plan",
              board,
              context,
              objective: objectiveOf(board, 0, mode),
              budget: DEFAULT_BUDGET,
            },
            run.token
          );
        }
        if (result.kind !== "plan" || result.steps.length === 0) {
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
          { now, drags, onChain: noteChain }
        );
        /** Whether this ends a plan as the stop counts them (ADR 0048). */
        let planDone = planned > 0;
        if (next !== null) {
          // What a mismatch left of this plan is played next, on the Board
          // as read; a dropped drag is in it.
          const rest = steps.length - outcome.done.length;
          planDone = rest === 0;
          forecastPlans = [
            ...(rest > 0 ? [forecastPlans[0]!.slice(-rest)] : []),
            ...forecastPlans.slice(1),
          ];
        }
        made += outcome.merges;
        burstMerges = made;
        live.update();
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
          stopped = endOf(stop, heldPlans);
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
      burstMerges = 0;
      return made;
    };

    const shakers = shakerRun(settings, levels, () => ({
      game: run.game,
      reader: theReader,
      read,
      log,
      onScreen,
      now,
      inputs: {
        owned: shakersOwned(levels),
        discovery: save.discovery,
        fuel: shakerFuelOf(
          levels,
          theStation.doubledUpgrades,
          model,
          onScreen(read.board),
          fuelAt()
        ),
      },
    }));
    let shakersStopped = false;
    let saltTried = false;
    /** Pepper went on a held full Board (#244): not again after the Bursts. */
    let pepperTried = false;
    /** Salt and/or Pepper as the rules decide, on the Board as read now. */
    const useShakers = async (kinds: {
      salt: boolean;
      pepper: boolean;
    }): Promise<void> => {
      if (
        shakers === null ||
        shakersStopped ||
        (!kinds.salt && !kinds.pepper)
      ) {
        return;
      }
      live.enter("shakers");
      const base = shakers();
      const done = await useShakersAfterBursts({
        ...base,
        inputs: {
          ...base.inputs,
          owned: {
            ...base.inputs.owned,
            salt: base.inputs.owned.salt && kinds.salt,
            pepper: base.inputs.owned.pepper && kinds.pepper,
          },
        },
      });
      read = done.read;
      // The Shakers' fuel on top of the clock's: `done.fuel` is the fuel
      // they were given plus theirs, and time went by since.
      clock.set(fuelAt() + done.fuel - base.inputs.fuel.fuel, now());
      shakersStopped = done.stopped;
      for (const kind of done.used) {
        useShaker(kind);
      }
      saltLifts += done.saltLifts.length;
      create(done.saltLifts);
      noteCombo(done.saltCombo ?? 0);
    };

    /**
     * The Arrangement (#272, ADR 0018): right before the first Burst on the
     * held full Board, the Swaps into the layout whose whole Burst forecasts
     * best with the objective the Burst is played with. The Swaps go back
     * to back with one read at the end (ADR 0021); where the read is not the
     * Arrangement, the sort towards it is planned again from the read and
     * carried out one read per drag, like a park. The Burst follows at once.
     */
    const arrange = async (): Promise<void> => {
      run.token.throwIfCancelled();
      live.enter("burst");
      const board = onScreen(read.board);
      const pick = await planning.answer(
        {
          kind: "arrange",
          board,
          context: contextOf(board),
          objective: objectiveOf(board, 0, "held"),
          budget: HOLD_BUDGET,
          // The Combo record Priority keeps the planner's own Burst.
          ...(priority === "auto" ? { staircase: { cookTier } } : {}),
        },
        run.token
      );
      arrangement = pick.picked.kind;
      arrangedEnds = planEndsOf(pick.picked.forecast, contextOf(board));
      log("info", `arrange — ${arrangementText(pick, comboMeter)}`);
      if (pick.staircase !== undefined) {
        arrangedPlans = plansOf(pick.picked.forecast);
        log("info", `arrange — ${staircaseText(pick.staircase)}`);
      }
      if (pick.picked.steps.length === 0) {
        return;
      }
      checkPlans();
      plans++;
      const batch = await carrySwaps(
        pick.picked.steps,
        read,
        run.game,
        theReader,
        { now }
      );
      carried(batch);
      // Redo: the sort towards the same Slot order, from the Board as read.
      let redone = 0;
      for (;;) {
        run.token.throwIfCancelled();
        const board = onScreen(read.board);
        // Only Slots holding a readable sushi: a Slot the read shows empty or
        // Unreadable is left alone, so the sort never drags onto it.
        const order = pick.picked.order.filter((at) => {
          const p = board.positions[at];
          return p?.kind === "slot" && typeof p.sushi === "number";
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
      const { sent, guardReads, ms } = batch.swaps;
      log(
        "info",
        `arrange — ${plural(sent, "Swap")} sent back to back, read ${(ms / 1000).toFixed(2)} s after the first drag; ${plural(guardReads, "guard read")}; ${plural(redone, "Swap")} redone`
      );
    };

    /**
     * The Consolidation (#275, ADR 0019), right after each held Burst and
     * before any Cook: every pair of Stranded sushi Merges, lowest Tier
     * first, carried out predict-and-verify; above the Tier limit no Wind
     * chain starts, so there is no chain wait.
     */
    const consolidate = async (): Promise<void> => {
      const limitBefore = tierLimit(contextOf(read.board));
      const made: string[] = [];
      /** Drags sent: the Merges the read shows took, and those it does not. */
      let tried = 0;
      live.enter("consolidation");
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
          { now, drags, onChain: noteChain }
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
        live.update();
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
    };

    // Cook and Merge repeat while fuel and Slots allow; never a Cook inside a
    // Burst. A hold Cooks and holds its Bursts while a Slot is empty; on the
    // full Board Salt goes first. A Fill hold then plays its Bursts Combo
    // score first (ADR 0039), Consolidates right after each (ADR 0019, before
    // any Cook) and holds again once they free a Slot; a Record hold plays
    // one Burst for the record and ends.
    // With no Cook rate budget (#267) the Fill hold stays in the station for
    // fuel that comes inside the 1-minute floor until its full-Board Burst,
    // and plays one a Cycle (ADR 0052): the Cooks after it may fill the Board
    // again, and the next Cycle arranges that Burst and gives it a stop. The
    // limited mode gives the Game window back, as ADR 0012 has it.
    if (fillHold) {
      fillWaitMs = 0;
    }
    let burstFull = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      await cookRound(fillHold && holding && !burstFull);
      if (refused) {
        break;
      }
      if (holding && hold !== null) {
        const empty = emptySlots(read.board);
        if (empty > 0) {
          log(
            "info",
            `${holdName(hold.kind)} — ${plural(empty, "Slot")} still empty: no Burst ${hold.kind === "fill" ? "until the Board is full, so the Wind chains run on a Board with no gaps" : "this Cycle, the Board fills for a Combo record"}`
          );
          break;
        }
        if (fillHold && burstFull) {
          log(
            "info",
            "Fill hold — the Cooks after the held Burst filled the Board: one held Burst a Cycle, so the Cycle parks, and the next one starts at once, arranges its Burst and gives it a stop"
          );
          break;
        }
        if (hold.kind === "fill") {
          burstFull = true;
          const first = !saltTried;
          if (first) {
            log(
              "info",
              `Burst on the full Board — Fill hold: ${shakers === null ? "" : "Salt first, then "}Bursts Combo score first, the Priority's objective as the tie-break`
            );
            saltTried = true;
            pepperTried = true;
            await useShakers({ salt: true, pepper: true });
          } else {
            log(
              "info",
              "Burst on the full Board — Fill hold: the Cooks filled the Slots the last Bursts freed"
            );
          }
          // Only the first Burst on the full Board is arranged (ADR 0018).
          if (first) {
            await arrange();
          }
          // Every held Burst is played Combo first (ADR 0039), as the Fill
          // hold's forecast plans it, until a plan makes no Merge.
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
        log(
          "info",
          `Burst for a Combo record — the Board is full: ${shakers === null ? "" : "Salt first, then "}one Burst, Combo score first`
        );
        saltTried = true;
        pepperTried = true;
        await useShakers({ salt: true, pepper: true });
        await burstRound("record");
        continue;
      }
      if ((await burstRound()) === 0) {
        break;
      }
    }
    // Shakers (#242) after the last round (its Bursts, the Consolidation and
    // the Cooks after them), before the park: Salt and Pepper unless they
    // already went before a held full Board's Burst, each on the Board as
    // read now and only when it is full. A held Burst leaves Slots empty, so
    // both go on the held full Board (#244: waiting for a full Board at the
    // Cycle's end, Pepper never went); Pepper leaves the Board as it is.
    await useShakers({ salt: !saltTried, pepper: !pepperTried });

    // Park (ADR 0010).
    live.enter("park");
    for (;;) {
      run.token.throwIfCancelled();
      checkPlans();
      const board = onScreen(read.board);
      const layout = parkedLayout(board, model);
      const steps = planPark(board, contextOf(board), layout.order);
      if (steps.length === 0) {
        break;
      }
      log(
        "info",
        `park — ${plural(steps.length, "Move/Swap")} put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first`
      );
      plans++;
      const outcome = await carryOut(
        steps,
        read,
        run.game,
        theReader,
        () => {}
      );
      carried(outcome);
    }
    // Saffron (#242) on the parked Board.
    if (shakers !== null && !shakersStopped) {
      live.enter("saffron");
      const base = shakers();
      const saffron = await useSaffronAfterPark(base);
      // Shake N' Bake's fuel stops at the cap (the rest is Overtuned, #244
      // live), on top of the clock's as for the other Shakers.
      clock.set(fuelAt() + saffron.fuel - base.inputs.fuel.fuel, now());
      if (saffron.used) {
        useShaker("saffron");
        // The game pays at the rate of the Board it holds: the parked one.
        gained += saffronBucks(
          stationShown() ?? theStation,
          levels,
          Math.max(recordBefore, bestCombo ?? 0)
        );
        countChangedAt = now();
      }
    }
    // Knowledge tab (#251, ADR 0013): levels pending from the Save, or the
    // bank Auto left when newer, plus this Cycle's Creations.
    const remembered = memory.knowledge;
    const fromMemory = remembered !== null && remembered.at > receivedAt;
    if (!fromMemory) {
      memory.knowledge = null;
    }
    live.enter("knowledge");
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
    memory.fuel = { fuel, at: endAt };
    fuelLeft = fuel;
    bottleneckLeft = bottleneck({
      fuel,
      cost,
      gen: fuelGen(model, end),
      cap: model.fuelCap,
      emptySlots: emptySlots(end),
      fillHold,
    }).kind;

    await shop();
    need(await turnMoveOff(run.game, log), "MOVE");
    return await finish(end, fuel);
  };

  /** The step's own error line for a stop it logged. */
  const whyOf = (error: unknown): string =>
    error instanceof CycleStop
      ? (problem ?? error.message)
      : errorMessage(error);
  let ending = null as CycleEnding | null;
  /** Why the Cycle failed in the station: the trip home can fail after it. */
  let cause = null as string | null;
  /** Keeps the character in the town for a next Cycle that comes soon and
   *  right after this one (ADR 0116). */
  const stayFor = (played: CycleEnding, stays: Away["stays"]): void => {
    const wait = played.nextCycleAt - now();
    if (wait > STAY_IN_TOWN_MS || run.beforeNextRun === undefined) {
      return;
    }
    const due = `the next Cycle is due ${wait < 1000 ? "at once" : `in ${duration(wait)}`}`;
    const before = run.beforeNextRun(played.nextCycleAt);
    if (before !== null) {
      log("info", `${due}, but the character does not stay for it: ${before}`);
    } else if (stays(due)) {
      ending = {
        ...played,
        why: `${played.why}; the character stays in the town until then`,
      };
    }
  };
  const playAway: Parameters<CycleTrip>[0] = async (stays) => {
    try {
      const played = await play();
      ending = played;
      await cleanUpInStation();
      stayFor(played, stays);
    } catch (error) {
      if (isCancellation(error)) {
        // The backend's own cancellation too is a stop to `goAway`.
        throw new OperationCancelledError();
      }
      if (endsHere(error)) {
        throw error;
      }
      cause = whyOf(error);
      await cleanUpInStation();
      // `goAway` logs the message, which for a stop only names the step.
      throw error instanceof CycleStop ? new CycleStop(cause) : error;
    }
  };

  try {
    if (run.trip === undefined) {
      ending = await play();
    } else {
      // Without a Save the character stays where it is.
      readSave();
      // Before any input: a game that stands takes each click for its own.
      await run.noGameStands?.();
      await run.trip(playAway);
    }
    if (ending === null) {
      throw new Error("the trip ended without a Cycle");
    }
    return summarize(ending.result, ending.nextCycleAt, ending.why);
  } catch (error) {
    if (isCancellation(error)) {
      live.end("stopped", {
        steps: null,
        nextCycleAt: null,
        why: "Auto was stopped",
      });
      throw error;
    }
    if (error instanceof FrozenFrames) {
      endedFrozen = true;
      // For the log only (ADR 0016): a locked or disconnected session plays
      // on, so whatever the check answers, or if it fails, the Cycle ends
      // frozen the same way.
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
      const wait = frozenWait(frozen);
      return summarize(
        "frozen",
        now() + wait * 60_000,
        `${error.message}; no input sent, tried again in ${wait} min`,
        { kind: "failed", why: error.message, mayTryAgain: true }
      );
    }
    if (error instanceof CharacterIsAway) {
      isAway = true;
      const why = `${error.message}; nothing was played, looked at again in ${FAILED_CYCLE_RETRY_MINUTES} min`;
      log("warn", `no Cycle — ${why}`);
      return summarize(
        "failed",
        now() + FAILED_CYCLE_RETRY_MINUTES * 60_000,
        why,
        { kind: "away", why: error.message }
      );
    }
    const isStop = error instanceof CycleStop;
    const message = isStop && cause !== null ? cause : whyOf(error);
    if (!isStop) {
      log("error", `Cycle failed — ${message}`);
    }
    return summarize(
      "failed",
      now() + FAILED_CYCLE_RETRY_MINUTES * 60_000,
      `the Cycle failed, so it is tried again in ${FAILED_CYCLE_RETRY_MINUTES} min`,
      {
        kind: "failed",
        why:
          cause === null || cause === message
            ? message
            : `${cause}; ${message}`,
        mayTryAgain: true,
      }
    );
  }
};
