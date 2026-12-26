// The Sushi Station Script's manual modes (#236, ADR 0009, ADR 0012): each
// opens the station, turns MOVE mode off and Tier Vision on, then carries a
// plan out predict-and-verify: after each drag it waits on the Slots the step
// touches, compares the whole read with the step's Prediction, goes on while
// they agree and plans again from the read Board when they do not.

import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import {
  type Board,
  boardDiff,
  type BoardDifference,
  contextFromSave,
  defaultContext,
  highestOn,
  type Sushi,
  type SushiContext,
  slotName,
} from "@/shared/sushi/board";
import { fireModelFromSave } from "@/shared/sushi/knowledge-rate";
import {
  bottleneck,
  cookTierOnBar,
  describeBottleneck,
  emptySlots,
  FIRE,
  fireRule,
  fuelCost,
  fuelGen,
  parkedLayout,
  type StationModel,
} from "@/shared/sushi/optimizer";
import {
  createUpgradeOverlay,
  type UpgradeOverlay,
} from "@/shared/sushi/overlay";
import {
  chainWaitMs,
  comboRefillMs,
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  stepMs,
  sushiProgress,
} from "@/shared/sushi/planner";
import type { ObjectiveSpec } from "@/shared/sushi/planning";
import type { Creation, Lift } from "@/shared/sushi/rules";
import { settingOn } from "@/shared/sushi/settings";
import {
  hotColumnsOf,
  layoutFires,
  litColumns,
} from "@/shared/sushi/slot-layout";
import { planPark } from "@/shared/sushi/sort";
import { plural } from "@/shared/sushi/words";
import type {
  SushiMode,
  SushiSettings,
  SushiUpgradeBuy,
} from "@/types/scripts";
import type { Game, Target } from "../../../game/game";
import { isCancellation } from "../../../game/protocol";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { endsHere } from "../../_shared/away/go-away";
import { noExit, type OnExit } from "../../define-script";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  slotPositions,
  type SushiSave,
  sushiSaveOf,
} from "./board-reader";
import { fireName, GIFT_CLAIM_COLUMNS, readFires, setFires } from "./fires";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import { shopVisit } from "./shop";
import { arrangeSlots, type SlotMoveCount } from "./slot-layout";
import {
  openStation,
  STATION_TABS,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { createStationCleanups } from "./station-cleanups";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";
import type { CycleTrip } from "./trip";

export type { SushiMode, SushiSettings, SushiUpgradeBuy };
export const SUSHI_MODES: readonly SushiMode[] = [
  "auto",
  "merge",
  "wind",
  "park",
  "upgrade",
  "home",
  "last",
];
/** The modes that work in the station once. */
export type ManualMode = Exclude<SushiMode, "auto" | "home" | "last">;

/**
 * Auto's confirmed purchases laid over the Save, kept across Runs (an Auto
 * Cycle is one Run) until a Save shows them or the Save wins.
 */
export const upgradeOverlay: UpgradeOverlay = createUpgradeOverlay();

/**
 * How long a step's first verify read waits for a watched Slot to change,
 * whatever its Wind chain (ADR 0037): a drag the game takes changes its
 * source and target at mouse-up, 0.06-0.55 s after it at 100 % CPU (#337),
 * and the chain has its own wait. Past this the drag counts as not taken.
 */
export const VERIFY_TIMEOUT_MS = 1500;
/**
 * Further reads, once a step's chain wait is over, while the read still
 * differs and keeps changing (an animation), plus one per predicted Wind
 * lift: a read answers on the first watched Slot that changes, and a chain
 * slower than its wait changes one Slot per lift (#265).
 */
export const SETTLE_READS = 3;

/** How many settle reads a step may take: `SETTLE_READS` and one per predicted lift. */
export const settleReadsOf = (step: Pick<CarriedStep, "lifts">): number =>
  SETTLE_READS + (step.lifts?.length ?? 0);

/**
 * How long after its drag a step's predicted Wind chain may still be
 * landing (#205): nothing is sent before then unless a read already shows
 * the whole Prediction. None for a step without a lift.
 */
export const chainWaitOf = (step: Pick<CarriedStep, "lifts">): number =>
  chainWaitMs(DEFAULT_TIMING, step.lifts?.length ?? 0);
/** Drags in a row the game takes no notice of before the Run stops. */
export const DROPPED_DRAGS_LIMIT = 3;

/**
 * The drags in a row the game dropped, after a carried plan that started on
 * `start`: 0 when its last drag was taken; the dropped step's drags more on
 * a drop (`carryOut` sends one again), unless a drag of the same plan was
 * taken before it, which makes this drop the first in a row (#244 live: a
 * plan that took a drag and dropped the next counted as a third drop, and a
 * Cycle the game was taking drags in stopped).
 */
export const droppedInARow = (
  count: number,
  start: Board,
  outcome: CarryOutcome
): number => {
  if (outcome.kind !== "mismatch" || !outcome.dropped) {
    return 0;
  }
  const drops = outcome.droppedDrags ?? 1;
  return boardDiff(outcome.read.board, start).length > 0
    ? drops
    : count + drops;
};
/** Plans in one Run at most; a guard against a Board that never settles. */
export const MAX_PLANS = 200;

/** A step the Script carries out: a drag and the Board the rules predict. */
export type CarriedStep = {
  readonly kind: "merge" | "move" | "swap";
  readonly from: number;
  readonly to: number;
  /** The Wind chain of a Merge; none for a Move or a Swap. */
  readonly lifts?: readonly Lift[];
  readonly prediction: Board;
  /** What a Merge adds to the running Combo (the planner's step). */
  readonly comboScore?: number;
  /** The Creations of a Merge: its target, then its lifts (the planner's step). */
  readonly creations?: readonly Creation[];
};

/**
 * The Slots a step's verify read watches: source, target, the predicted
 * Wind chain and, for a Merge, the Slot one past it (where a chain the rules
 * did not predict would go on).
 */
export const watchOf = (step: CarriedStep): number[] => {
  const watch = [
    step.from,
    step.to,
    ...(step.lifts ?? []).map((l) => l.position),
  ];
  if (step.kind === "merge") {
    const next = (step.lifts?.at(-1)?.position ?? step.to) + 1;
    if (next < step.prediction.positions.length) {
      watch.push(next);
    }
  }
  return [...new Set(watch)];
};

/** How long each settle read waits for a still-differing Slot to change. */
export const settleTimeoutOf = (step: Pick<CarriedStep, "lifts">): number =>
  stepMs(DEFAULT_TIMING, { lifts: step.lifts ?? [] });

export type ModeLog = StationLog;

export type ModeRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  /** Auto's Cycle is `runAutoCycle`. */
  mode: ManualMode;
  log: ModeLog;
  now?: () => number;
  /** Where Frames with Unreadable Slots are kept. */
  frameDir?: string;
  /** The player's settings; each defaults to on. */
  settings?: SushiSettings;
  /** Registers work for however the Run ends (MOVE off after Slot moves). */
  onExit?: OnExit;
  /** The `upgrade` mode's one-shot buy list. */
  buys?: readonly SushiUpgradeBuy[];
  /** Defaults to the app's `upgradeOverlay`. */
  overlay?: UpgradeOverlay;
  /** Doubler mode's Target; null (default) when it has no template. */
  doubler?: Target | null;
  /** Where plans are made (#258): the Run's planning worker; defaults to the thread. */
  planning?: SushiPlanning;
  /** Asked before the first input: throws while an unfinished Minehead game
   *  stands (ADR 0075). */
  noGameStands?: () => Promise<void>;
  /** Takes the character to the station's town and back, as for a Cycle (#753,
   *  ADR 0117); absent, it stands in the town already, and stays. */
  trip?: CycleTrip;
};

const sushiText = (s: Sushi | "locked"): string =>
  s === null
    ? "empty"
    : s === "unreadable"
      ? "?"
      : s === "locked"
        ? "locked"
        : `T${s}`;

const describeDiff = (diff: readonly BoardDifference[]): string =>
  `${diff
    .map(
      (d) =>
        `${slotName(d.position)} ${sushiText(d.read)}/${sushiText(d.predicted)}`
    )
    .join(" ")} (read/predicted)`;

/** What carrying a plan out came to: every step as predicted, or the read that differs. */
export type CarryOutcome =
  | {
      kind: "done";
      read: BoardRead;
      merges: number;
      moves: number;
      /** The steps the game took (a mismatching one counts unless dropped). */
      done: CarriedStep[];
    }
  | {
      kind: "mismatch";
      read: BoardRead;
      merges: number;
      moves: number;
      done: CarriedStep[];
      line: string;
      dropped: boolean;
      /** The drags of a dropped step the game took no notice of; 1 if not said. */
      droppedDrags?: number;
    };

/** A Slot of a Wind chain and the Tier it shows (or is predicted to). */
export type ChainSlot = { readonly position: number; readonly tier: number };

/**
 * One carried Merge's Wind chain against its Prediction (#265): what the
 * next live Burst needs to tell a chain the next drag cut from one that ran
 * late, a lift the rules predict wrongly, or the Wind cap.
 */
export type ChainCheck = {
  /** 1-based, of `of` steps in the plan. */
  readonly step: number;
  readonly of: number;
  readonly from: number;
  readonly to: number;
  readonly predicted: readonly ChainSlot[];
  /** The Slots right of the target the read shows one Tier up, left to right. */
  readonly read: readonly ChainSlot[];
  /** The first Slot along the chain where the read and the Prediction differ. */
  readonly firstDiff: {
    readonly position: number;
    readonly read: Sushi | "locked";
    readonly predicted: Sushi | "locked";
  } | null;
  /**
   * Since the drag before this one, in this Run; null for the first. A drag
   * sent again counts from the drag before its first send.
   */
  readonly sinceLastDragMs: number | null;
  /** The game took no notice of the first drag, and it was sent once more. */
  readonly resent?: boolean;
  /** From this drag to the read compared with the Prediction. */
  readonly readMs: number;
  /** Reads it took: the verify read, the chain wait's reads and the settle reads. */
  readonly reads: number;
  /** The chain wait (#205); null when no lift was predicted. */
  readonly wait: ChainWait | null;
  /** When the read differs: a Frame read right after, and the chain it shows. */
  readonly after?: {
    readonly frame: string;
    readonly read: readonly ChainSlot[];
  };
};

/**
 * A Merge's chain wait as it went (#205): what the next live pass needs to
 * measure the real time a lift takes.
 */
export type ChainWait = {
  /** The wait planned: `CHAIN_BASE_MS + LIFT_MS x predicted lifts`. */
  readonly ms: number;
  /** From the drag to the end of the wait. */
  readonly endedMs: number;
  /** The lifts the read showed when the wait ended. */
  readonly seen: number;
  /** It ended before its time because a read showed the whole Prediction. */
  readonly early: boolean;
};

export type CarryOptions = {
  readonly now?: () => number;
  /** Each carried Merge with a predicted or read Wind chain (#265). */
  readonly onChain?: (check: ChainCheck) => void;
  /** When the last drag was sent; shared across the plans of a Run. */
  readonly drags?: { lastAt: number | null };
};

const sushiOf = (board: Board, at: number): Sushi | "locked" => {
  const p = board.positions[at];
  return p === undefined || p.kind !== "slot" ? "locked" : p.sushi;
};

/**
 * The Wind chain a read shows after a Merge onto `to`: the Slots right of it,
 * in row-major order, each one Tier above what `before` held, up to the
 * first that is not.
 */
export const readChain = (
  before: Board,
  after: Board,
  to: number
): ChainSlot[] => {
  const chain: ChainSlot[] = [];
  for (let at = to + 1; at < after.positions.length; at++) {
    const was = sushiOf(before, at);
    const now = sushiOf(after, at);
    if (typeof was !== "number" || typeof now !== "number" || now !== was + 1) {
      break;
    }
    chain.push({ position: at, tier: now });
  }
  return chain;
};

/** The first Slot right of `to`, within `length` Slots, where two Boards differ. */
const firstChainDiff = (
  read: Board,
  predicted: Board,
  to: number,
  length: number
): ChainCheck["firstDiff"] => {
  for (let at = to + 1; at <= to + length && at < read.positions.length; at++) {
    const r = sushiOf(read, at);
    const p = sushiOf(predicted, at);
    if (r !== p) {
      return { position: at, read: r, predicted: p };
    }
  }
  return null;
};

const chainText = (chain: readonly ChainSlot[]): string =>
  chain.length === 0
    ? "no lift"
    : `${plural(chain.length, "lift")} ${chain.map((c) => `${slotName(c.position)} T${c.tier}`).join(" ")}`;

const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

/** A chain check in the words of the Run's log. */
export const chainLine = (c: ChainCheck): string =>
  `Wind chain — step ${c.step} of ${c.of} (merge ${slotName(c.from)} onto ${slotName(c.to)}): predicted ${chainText(c.predicted)}; read ${chainText(c.read)}; ${
    c.firstDiff === null
      ? "as predicted"
      : `first differs at ${slotName(c.firstDiff.position)} (read ${sushiText(c.firstDiff.read)}, predicted ${sushiText(c.firstDiff.predicted)})`
  }; ${c.sinceLastDragMs === null ? "first drag" : `${seconds(c.sinceLastDragMs)} after the previous drag`}${c.resent === true ? ", sent again: the game took no notice of the first drag" : ""}, read ${seconds(c.readMs)} after this one in ${plural(c.reads, "read")}${
    c.wait === null
      ? ""
      : `; chain wait ${c.wait.ms} ms for ${plural(c.predicted.length, "lift")}, ended after ${c.wait.endedMs} ms with ${plural(c.wait.seen, "lift")} seen${c.wait.early ? " (the whole Prediction, early)" : ""}`
  }${
    c.after === undefined
      ? ""
      : `; a read right after shows ${chainText(c.after.read)} (frame ${c.after.frame})`
  }`;

/**
 * Carries steps out from the Board `start` was read as. After each drag the
 * read waits for a watched Slot to change, then is compared whole with the
 * step's Prediction. While it differs, a Merge's predicted Wind chain is
 * waited out first (`chainWaitOf`, #205): reads that end early only when
 * the furthest Slot still to change lands, so the next drag is never sent
 * while predicted lifts may still be landing. Then a read that still
 * differs and keeps changing is read again (an animation in progress) up to
 * `settleReadsOf` times.
 */
export const carryOut = async (
  steps: readonly CarriedStep[],
  start: BoardRead,
  game: Game,
  reader: BoardReader,
  /**
   * A Merge refilled the Combo window at this time: its drag, then the last
   * Wind lift the read shows (each lift is a Tier-up, game code).
   */
  onMerge: (at: number) => void,
  options: CarryOptions = {}
): Promise<CarryOutcome> => {
  const points = slotPositions();
  const now = options.now ?? Date.now;
  const drags = options.drags ?? { lastAt: null };
  let read = start;
  let merges = 0;
  let moves = 0;
  const done: CarriedStep[] = [];
  for (const [i, step] of steps.entries()) {
    const before = read;
    const previousDragAt = drags.lastAt;
    /** Sends the step's drag and reads until a watched Slot changes. */
    const send = async (): Promise<number> => {
      await game.drag(points[step.from]!, points[step.to]!, SUSHI_DRAG_OPTIONS);
      const at = now();
      drags.lastAt = at;
      reader.acted([
        step.from,
        step.to,
        ...(step.lifts ?? []).map((l) => l.position),
      ]);
      read = await reader.read({
        until: {
          previous: before.read,
          watch: watchOf(step),
          timeoutMs: VERIFY_TIMEOUT_MS,
        },
      });
      return at;
    };
    let draggedAt = await send();
    const sinceLastDragMs =
      previousDragAt === null ? null : draggedAt - previousDragAt;
    const notTaken = () =>
      read.read.timedOut && boardDiff(read.board, before.board).length === 0;
    // A drag the game took no notice of is sent once more at once: the
    // Board is as the plan's step expects it, and a re-plan would spend the
    // Combo window on the same plan (#244 soak 5: the meter broke after a
    // drop and a re-plan, 7 s with no Tier-up).
    const resent = notTaken();
    if (resent) {
      draggedAt = await send();
    }
    let diff = boardDiff(read.board, step.prediction);
    let reads = 1;
    const chainWait = chainWaitOf(step);
    const deadline = draggedAt + chainWait;
    let wait: ChainWait | null = null;
    const endWait = () => {
      if (chainWait > 0 && wait === null) {
        wait = {
          ms: chainWait,
          endedMs: now() - draggedAt,
          seen: readChain(before.board, read.board, step.to).length,
          early: diff.length === 0,
        };
      }
    };
    // A drag the game took no notice of (the verify read timed out) starts
    // no chain to wait for.
    let waiting = chainWait > 0 && !read.read.timedOut;
    let settledOut = read.read.timedOut;
    let settle = 0;
    while (diff.length > 0) {
      if (waiting) {
        const left = deadline - now();
        if (left <= 0) {
          waiting = false;
          endWait();
          continue;
        }
        // The predicted chain may still be landing: wait on the Game seam
        // until the furthest Slot still to change does, or the wait is out.
        reads++;
        read = await reader.read({
          until: {
            previous: read.read,
            watch: [diff.at(-1)!.position],
            timeoutMs: left,
          },
        });
        diff = boardDiff(read.board, step.prediction);
        if (read.read.timedOut) {
          waiting = false;
          endWait();
        }
        continue;
      }
      if (settledOut || settle >= settleReadsOf(step)) {
        break;
      }
      settle++;
      reads++;
      read = await reader.read({
        until: {
          previous: read.read,
          watch: diff.map((d) => d.position),
          timeoutMs: settleTimeoutOf(step),
        },
      });
      settledOut = read.read.timedOut;
      diff = boardDiff(read.board, step.prediction);
    }
    endWait();
    const dropped = boardDiff(read.board, before.board).length === 0;
    if (step.kind === "merge" && !dropped) {
      merges++;
      // Only a Merge the game took refills the Combo window: a dropped
      // drag's time counted as one let the Burst plan on a window already out.
      onMerge(draggedAt);
      const landed = readChain(before.board, read.board, step.to).length;
      if (landed > 1) {
        onMerge(draggedAt + comboRefillMs(DEFAULT_TIMING, landed));
      }
    } else if (!dropped) {
      moves++;
    }
    if (step.kind === "merge" && options.onChain !== undefined) {
      const predicted = (step.lifts ?? []).map((l) => ({
        position: l.position,
        tier: l.to,
      }));
      const shown = readChain(before.board, read.board, step.to);
      if (predicted.length > 0 || shown.length > 0) {
        const firstDiff = firstChainDiff(
          read.board,
          step.prediction,
          step.to,
          Math.max(predicted.length, shown.length) + 1
        );
        const kept =
          firstDiff === null ? null : await reader.keepFrame("wind-chain");
        options.onChain({
          step: i + 1,
          of: steps.length,
          from: step.from,
          to: step.to,
          predicted,
          read: shown,
          firstDiff,
          sinceLastDragMs,
          ...(resent ? { resent } : {}),
          readMs: now() - draggedAt,
          reads,
          wait,
          ...(kept === null
            ? {}
            : {
                after: {
                  frame: kept.frame,
                  read: readChain(before.board, kept.board, step.to),
                },
              }),
        });
      }
    }
    if (diff.length > 0) {
      // A dropped drag did nothing: not a Merge, nothing to count.
      if (!dropped) {
        done.push(step);
      }
      const what = `step ${i + 1} of ${steps.length} (${step.kind} ${slotName(step.from)} onto ${slotName(step.to)})`;
      return {
        kind: "mismatch",
        read,
        merges,
        moves,
        done,
        dropped,
        ...(dropped ? { droppedDrags: resent ? 2 : 1 } : {}),
        line: dropped
          ? `re-plan — ${what}: nothing on the Board changed, the drag was not taken${resent ? ", sent twice" : ""}`
          : `re-plan — ${what}: the read differs from the Prediction at ${describeDiff(diff)}`,
      };
    }
    done.push(step);
  }
  return { kind: "done", read, merges, moves, done };
};

/** How an Arrangement's batched Swaps went (ADR 0021), for its log line. */
export type SwapsCarried = {
  /** Drags sent. */
  readonly sent: number;
  /** Reads the Merge guard took before a Swap. */
  readonly guardReads: number;
  /** From the first drag to the end of the read compared with the Prediction. */
  readonly ms: number;
};

/**
 * Carries an Arrangement's Swaps out with no read between them (ADR 0021):
 * each drag goes as soon as the one before returns, the Slots it touched
 * marked acted (the drop animation, #259). One read after the last is
 * compared whole with the last Prediction, with settle reads while it
 * differs and keeps changing.
 *
 * The Merge guard: for each Slot touched since the last read, every Tier it
 * could hold whichever drags the game took (a Swap gives both its Slots the
 * union). Before a Swap whose two Slots could hold the same Tier (a dropped
 * Swap would make it a Merge and start a Wind chain), the Board is read
 * first: a read that differs from the Prediction so far ends the batch,
 * one that matches starts the sets again from it.
 *
 * Only Swaps: a Merge, a Move or a step with lifts throws.
 */
export const carrySwaps = async (
  steps: readonly CarriedStep[],
  start: BoardRead,
  game: Game,
  reader: BoardReader,
  options: { readonly now?: () => number } = {}
): Promise<CarryOutcome & { swaps: SwapsCarried }> => {
  const bad = steps.find(
    (s) => s.kind !== "swap" || (s.lifts?.length ?? 0) > 0
  );
  if (bad !== undefined) {
    throw new Error(
      `carrySwaps takes only Swaps: ${bad.kind} ${slotName(bad.from)} onto ${slotName(bad.to)}${(bad.lifts?.length ?? 0) > 0 ? " with lifts" : ""}`
    );
  }
  const points = slotPositions();
  const now = options.now ?? Date.now;
  /** The last read and the Prediction it was compared with. */
  let base = start;
  /** Positions dragged since `base`, in the order first touched. */
  let touched: number[] = [];
  /** Tiers each touched Slot could hold; an untouched Slot holds what `base` shows. */
  let could = new Map<number, Set<number>>();
  const tiersAt = (at: number): Set<number> => {
    const known = could.get(at);
    if (known !== undefined) {
      return known;
    }
    const s = sushiOf(base.board, at);
    return new Set(typeof s === "number" ? [s] : []);
  };
  let sent = 0;
  let guardReads = 0;
  let firstAt: number | null = null;

  /** The read after the drags since `base`, compared with `prediction`. */
  const readAgainst = async (prediction: Board, step: CarriedStep) => {
    let read = await reader.read({
      until: {
        previous: base.read,
        watch: touched,
        timeoutMs: VERIFY_TIMEOUT_MS,
      },
    });
    let diff = boardDiff(read.board, prediction);
    let settledOut = read.read.timedOut;
    for (let settle = 0; diff.length > 0 && !settledOut; settle++) {
      if (settle >= settleReadsOf(step)) {
        break;
      }
      read = await reader.read({
        until: {
          previous: read.read,
          watch: diff.map((d) => d.position),
          timeoutMs: settleTimeoutOf(step),
        },
      });
      settledOut = read.read.timedOut;
      diff = boardDiff(read.board, prediction);
    }
    return { read, diff };
  };

  const ended = (
    read: BoardRead,
    diff: readonly BoardDifference[]
  ): CarryOutcome & { swaps: SwapsCarried } => {
    const swaps: SwapsCarried = {
      sent,
      guardReads,
      ms: firstAt === null ? 0 : now() - firstAt,
    };
    const done = steps.slice(0, sent);
    if (diff.length === 0) {
      return { kind: "done", read, merges: 0, moves: sent, done, swaps };
    }
    const dropped = boardDiff(read.board, base.board).length === 0;
    const what = `${plural(sent, "Swap")} of ${steps.length} sent with no read between them`;
    return {
      kind: "mismatch",
      read,
      merges: 0,
      moves: sent,
      done,
      dropped,
      swaps,
      line: dropped
        ? `re-plan — ${what}: nothing on the Board changed, the drags were not taken`
        : `re-plan — ${what}: the read differs from the Prediction at ${describeDiff(diff)}`,
    };
  };

  for (const [i, step] of steps.entries()) {
    const couldMerge = (): boolean => {
      const to = tiersAt(step.to);
      return [...tiersAt(step.from)].some((t) => to.has(t));
    };
    if (couldMerge() && touched.length > 0) {
      // A dropped Swap could make this one a Merge: read first.
      guardReads++;
      const { read, diff } = await readAgainst(
        steps[i - 1]!.prediction,
        steps[i - 1]!
      );
      if (diff.length > 0) {
        return ended(read, diff);
      }
      base = read;
      touched = [];
      could = new Map();
    }
    if (couldMerge()) {
      throw new Error(
        `a Swap ${slotName(step.from)} onto ${slotName(step.to)} would Merge on the Board as read`
      );
    }
    const union = new Set([...tiersAt(step.from), ...tiersAt(step.to)]);
    firstAt ??= now();
    await game.drag(points[step.from]!, points[step.to]!, SUSHI_DRAG_OPTIONS);
    sent++;
    reader.acted([step.from, step.to]);
    could.set(step.from, union);
    could.set(step.to, new Set(union));
    for (const at of [step.from, step.to]) {
      if (!touched.includes(at)) {
        touched.push(at);
      }
    }
  }
  const last = steps.at(-1);
  if (last === undefined) {
    return ended(start, []);
  }
  const { read, diff } = await readAgainst(last.prediction, last);
  return ended(read, diff);
};

/** Plate and Fire effects at their base, for a park with no Save. */
const BASE_EFFECTS = { slotEffectBase: 1, fireEffectBase: 1 } as const;

export const modelOf = (snapshot: SaveSnapshot | null): StationModel | null => {
  if (snapshot === null) {
    return null;
  }
  const station = parseSushiStation(snapshot.save);
  return station === null ? null : fireModelFromSave(station);
};

const columnsText = (columns: readonly number[]): string =>
  columns.length === 0
    ? "no column"
    : `column${columns.length === 1 ? "" : "s"} ${columns.map((c) => c + 1).join(", ")}`;

/** What Auto knows better than the Save at a park: its Cook tier, fuel and levels. */
export type ParkInputs = {
  readonly cookTier: number;
  readonly fuel: number;
  readonly mittens: boolean;
  /** The Fill hold with no Cook rate budget: fuel stays the Bottleneck (ADR 0052). */
  readonly fillHold: boolean;
};

/**
 * A park's Slot layout and Fires (#218, ADR 0010): the Fires read from the
 * screen; with "Let Auto set Fires" on, Barium owned and a Save for the fuel,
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
  log: ModeLog,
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
    log("info", "Fires left as they are — Let Auto set Fires is off");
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

export const contextOf = (
  save: SushiSave | null,
  board: Board
): SushiContext =>
  save === null
    ? defaultContext(highestOn(board), { wind: false, comboMeter: false })
    : contextFromSave(save, board);

/**
 * The first Board read of a Run: most labels missing means Tier Vision is
 * off, so it is clicked on and the Board read again. Null when the labels
 * still do not show (logged).
 */
export const firstRead = async (
  game: Game,
  reader: BoardReader,
  log: ModeLog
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

/**
 * Runs one manual mode: `merge` (plain Merging, Wind lifts not planned for),
 * `wind` (Merges planned for Wind chains; refused without Heat of the East
 * Wind) or `park` (sort descending over the owned Slots, never Merging).
 */
export const runSushiMode = async (run: ModeRun): Promise<void> => {
  const { mode } = run;
  const log: ModeLog = (level, msg) => run.log(level, `sushi-${mode}: ${msg}`);

  const save = sushiSaveOf(run.save.latest());
  if (mode !== "park" && save === null) {
    log(
      "error",
      mode === "upgrade"
        ? "stop — no Save yet: upgrade needs it for levels, prices and the Research gate"
        : `stop — no Save yet: ${mode} needs it for Heat of the East Wind and the highest Tier ever`
    );
    return;
  }
  if (mode === "wind" && !contextFromSave(save!).windOwned) {
    log(
      "warn",
      "refused — Heat of the East Wind is not owned (Save), so a Merge lifts nothing; use merge"
    );
    return;
  }

  await run.noGameStands?.();
  if (run.trip === undefined) {
    await playMode(run, log);
    return;
  }
  const { onExit, runNow } = createStationCleanups(
    run.game,
    log,
    run.onExit ?? noExit
  );
  await run.trip(async () => {
    try {
      await playMode({ ...run, onExit }, log);
      await runNow();
    } catch (error) {
      if (isCancellation(error)) {
        // The backend's own cancellation too is a stop to `goAway`.
        throw new OperationCancelledError();
      }
      if (!endsHere(error)) {
        await runNow();
      }
      throw error;
    }
  });
};

/** The mode's work in the station, from the World 7 town. */
const playMode = async (run: ModeRun, log: ModeLog): Promise<void> => {
  const { game, token, mode } = run;
  const now = run.now ?? Date.now;
  // Again: the trip can have waited for a newer one.
  const snapshot = run.save.latest();
  const save = sushiSaveOf(snapshot);
  if (!(await openStation(game, token, log))) {
    return;
  }
  if (!(await turnMoveOff(game, log))) {
    return;
  }
  if (!(await turnTierVisionOn(game, log))) {
    return;
  }

  if (mode === "upgrade") {
    await runUpgrade(run, snapshot!, log, now);
    return;
  }

  const reader = createBoardReader({
    game,
    save: run.save,
    log: (level, msg) => log(level, msg),
    now,
    ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
  });

  const first = await firstRead(game, reader, log);
  if (first === null) {
    return;
  }
  let read = first;

  const model = modelOf(snapshot);
  let fires: number[] | null = null;
  if (mode === "park") {
    const parked = await parkLayout(
      game,
      reader,
      read,
      save,
      model,
      run.settings ?? {},
      log,
      run.onExit ?? noExit
    );
    if (parked === null) {
      return;
    }
    read = parked.read;
    fires = parked.fires;
  }

  const cookTier = cookTierOnBar(save?.stats[4]);
  const objective: ObjectiveSpec =
    mode === "wind"
      ? { kind: "progress", slotWorth: sushiProgress(cookTier) }
      : { kind: "merges" };
  const planning = run.planning ?? inPlacePlanning;
  const planOf = (
    board: Board,
    context: SushiContext,
    msSinceLastMerge?: number
  ) =>
    planning.answer(
      {
        kind: "plan",
        board,
        context,
        objective,
        budget: {
          ...DEFAULT_BUDGET,
          ...(msSinceLastMerge === undefined ? {} : { msSinceLastMerge }),
        },
      },
      token
    );

  let lastMergeAt: number | null = null;
  let plans = 0;
  let replans = 0;
  let merges = 0;
  let moves = 0;
  let dropped = 0;
  let ending = "";

  while (ending === "") {
    token.throwIfCancelled();
    if (plans >= MAX_PLANS) {
      log("error", `stop — ${MAX_PLANS} plans and the Board is still not done`);
      break;
    }
    // The Save's highest Tier, raised by any higher Tier made this Run (it stays on the Board).
    const context = contextOf(save, read.board);

    let steps: readonly CarriedStep[];
    if (fires !== null) {
      const onScreen: Board = { ...read.board, fires };
      const layout = parkedLayout(onScreen, model ?? BASE_EFFECTS);
      steps = planPark(onScreen, context, layout.order);
      if (steps.length === 0) {
        ending = "the Board is in the Parked layout";
        break;
      }
      log(
        "info",
        `park — ${plural(steps.length, "Move/Swap")} put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first`
      );
    } else {
      const since =
        lastMergeAt !== null &&
        now() - lastMergeAt < DEFAULT_TIMING.comboWindowMs
          ? now() - lastMergeAt
          : undefined;
      let result = await planOf(read.board, context, since);
      if (result.kind === "burst-ended") {
        log("info", `Burst ended — ${result.reason}`);
        lastMergeAt = null;
        result = await planOf(read.board, context);
      }
      if (result.kind !== "plan") {
        break; // unreachable: a fresh plan never ends a Burst
      }
      steps = result.steps;
      if (steps.length === 0) {
        ending =
          mode === "merge"
            ? "no pair left to Merge"
            : "no Merge gains Progress or frees a Slot";
        break;
      }
      const planned = steps.filter((s) => s.kind === "merge").length;
      log(
        "info",
        mode === "merge"
          ? `plan — ${plural(planned, "Merge")}${steps.length > planned ? ` and ${plural(steps.length - planned, "Move/Swap")}` : ""}: pairs on the Board`
          : `plan — ${plural(planned, "Merge")}${steps.length > planned ? ` and ${plural(steps.length - planned, "Move/Swap")}` : ""}: +${result.progressGained} Progress from Wind lifts${context.comboMeterOwned ? `, Combo ${result.comboScore}` : ""}`
      );
    }
    plans++;

    const start = read.board;
    const outcome = await carryOut(steps, read, game, reader, (at) => {
      lastMergeAt = at;
    });
    read = outcome.read;
    merges += outcome.merges;
    moves += outcome.moves;
    dropped = droppedInARow(dropped, start, outcome);
    if (outcome.kind === "mismatch") {
      replans++;
      log("info", outcome.line);
      if (dropped >= DROPPED_DRAGS_LIMIT) {
        log("error", `stop — the game took none of the last ${dropped} drags`);
        break;
      }
    }
  }

  const unreadable = reader.unreadableSlots();
  const done = `${plural(merges, "Merge")} and ${plural(moves, "Move/Swap")} in ${plural(plans, "plan")}, ${plural(replans, "re-plan")}`;
  log(
    unreadable.length > 0 ? "warn" : "info",
    `${ending === "" ? "ended" : "done"} — ${done}${ending === "" ? "" : `; ${ending}`}${
      unreadable.length > 0
        ? `; Unreadable Slots ${unreadable
            .map(
              (u) => `${slotName(u.position)}${u.frame ? ` (${u.frame})` : ""}`
            )
            .join(" ")}`
        : ""
    }`
  );
};

/** The `upgrade` mode: buys the Run args' list once, each purchase confirmed on screen. */
const runUpgrade = async (
  run: ModeRun,
  snapshot: SaveSnapshot,
  log: ModeLog,
  now: () => number
): Promise<void> => {
  const station = parseSushiStation(snapshot.save);
  const buys = run.buys ?? [];
  if (station === null) {
    log("error", "stop — the Save holds no Sushi Station");
    return;
  }
  if (buys.length === 0) {
    log("info", "done — the buy list is empty");
    return;
  }
  const result = await shopVisit({
    game: run.game,
    token: run.token,
    log,
    now,
    station,
    receivedAt: snapshot.receivedAt,
    overlay: run.overlay ?? upgradeOverlay,
    reserveHours: run.settings?.reserveHours ?? 0,
    list: buys,
    doubler: run.doubler ?? null,
  });
  log(
    result.refused > 0 ? "warn" : "info",
    `done — ${plural(result.purchases, "purchase")} of ${plural(buys.length, "listed level")}${result.refused > 0 ? `, ${plural(result.refused, "row")} took no click` : ""}`
  );
};
