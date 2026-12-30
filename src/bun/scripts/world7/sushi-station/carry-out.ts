// Carrying a plan out predict-and-verify (#236, ADR 0009): after each drag it
// waits on the Slots the step touches, compares the whole read with the
// step's Prediction, goes on while they agree and leaves the re-plan to its
// caller when they do not.

import {
  type Board,
  boardDiff,
  type BoardDifference,
  type Sushi,
  slotName,
} from "@/shared/sushi/board";
import {
  chainWaitMs,
  comboRefillMs,
  DEFAULT_TIMING,
  stepMs,
} from "@/shared/sushi/planner";
import type { Creation, Lift } from "@/shared/sushi/rules";
import { plural } from "@/shared/sushi/words";
import type { Game } from "../../../game/game";
import {
  type BoardRead,
  type BoardReader,
  slotPositions,
} from "./board-reader";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";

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
/** Drags in a row the game takes no notice of before the Run stops. A slow game
 *  loses up to 7 in a row, and at 3 a loaded PC ended about half the Runs
 *  (docs/game-input.md). A game that shows nothing new is Frozen Frames' to tell. */
export const DROPPED_DRAGS_LIMIT = 10;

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
  /** Each Merge the game took, as its read shows it. */
  readonly onMerged?: () => void;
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
      options.onMerged?.();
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
