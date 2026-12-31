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
 *  (docs/game-input.md). A game that shows nothing new is Frozen Frames' to tell.
 *  It is weighed when a plan ends, so a sort's drags count in fours
 *  (`SORT_SENDS_LIMIT`), and its batch (ADR 0124), sent with no look at what
 *  the game took, as one: it stops after the batch and 12 more. For 36 Swaps
 *  that is about 30 s, or about 46 s where the Frames are byte-identical, as
 *  each wait is then made twice (`judgeTimedOutWait`); both calculated. */
export const DROPPED_DRAGS_LIMIT = 10;
/** Sends of one drag before the plan is dropped. Two, as a Combo window (6 s)
 *  has no room for more. */
const SENDS_LIMIT = 2;
/** Sends of one drag of a sort or of Organize, where no Combo runs. With 2,
 *  about 1 in 340 Swaps failed twice live (#836).
 *  Past it the plan is made again, and `DROPPED_DRAGS_LIMIT` counts on. */
export const SORT_SENDS_LIMIT = 4;
/**
 * How long a Swap that needed another send is watched for being swapped back
 * (ADR 0123): the send before it may only have shown late, and then the two
 * undo each other. Nothing may read the Board again after a sort's last Swap,
 * so this is as long as a drag's own wait; that no second send shows later
 * still is a guess.
 */
export const SWAP_BACK_MS = VERIFY_TIMEOUT_MS;
/** Plans in a row that end on a Swap swapped back before the Run stops. Such a
 *  send was taken, so `DROPPED_DRAGS_LIMIT` does not count it. */
export const SWAPPED_BACK_PLANS_LIMIT = 3;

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
  if (drops === 0) {
    // Its last send was taken: it swapped a late one back.
    return 0;
  }
  return boardDiff(outcome.read.board, start).length > 0
    ? drops
    : count + drops;
};
export const noneTakenText = (drags: number): string =>
  `the game took none of the last ${drags} drags`;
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

export const describeDiff = (diff: readonly BoardDifference[]): string =>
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
      /** The last drags of a dropped step the game took no notice of; 1 if not
       *  said, 0 when its last send swapped a late one back. */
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

/** A drag that is about to be sent again. */
export type Resend = {
  readonly from: number;
  readonly to: number;
  /** Which send of the drag this is, from 2, of `of` at most. */
  readonly send: number;
  readonly of: number;
  /** `lost`: no read showed it. `swapped back`: it showed late, after it was
   *  sent again, and the second send undid it. */
  readonly why: "lost" | "swapped back";
};

export type CarryOptions = {
  readonly now?: () => number;
  /** Sends of one drag at most; `SENDS_LIMIT` when left out. */
  readonly sends?: number;
  /** Drags sent before `start` was read may still land (ADR 0124): the first
   *  step may be one of them, and is looked at as one sent again. */
  readonly mayStillLand?: boolean;
  readonly onResend?: (resend: Resend) => void;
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
 *
 * A drag no read showed is sent again before the next one, up to
 * `options.sends` times. A Swap sent again is then watched for being swapped
 * back (`SWAP_BACK_MS`).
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
  const sendsLimit = options.sends ?? SENDS_LIMIT;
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
    // A drag the game took no notice of is sent again at once: the
    // Board is as the plan's step expects it, and a re-plan would spend the
    // Combo window on the same plan (#244 soak 5: the meter broke after a
    // drop and a re-plan, 7 s with no Tier-up).
    let sends = 1;
    /** The sends in a row, up to the last, that no read showed. */
    let lost = 0;
    let wasSwappedBack = false;
    /** Whether a Swap that shows now is undone by its last send (ADR 0123). */
    const isSwappedBack = async (): Promise<boolean> => {
      if (boardDiff(read.board, before.board).length === 0) {
        return false;
      }
      for (let look = 0; look < SETTLE_READS; look++) {
        read = await reader.read({
          until: {
            previous: read.read,
            watch: watchOf(step),
            timeoutMs: SWAP_BACK_MS,
            mayRunOut: true,
          },
        });
        if (boardDiff(read.board, before.board).length === 0) {
          return true;
        }
        if (read.read.timedOut) {
          return false;
        }
      }
      return false;
    };
    for (;;) {
      let why: Resend["why"];
      wasSwappedBack = false;
      if (notTaken()) {
        lost++;
        why = "lost";
      } else if (
        ((sends > 1 && step.kind === "swap") ||
          (i === 0 && options.mayStillLand === true)) &&
        (await isSwappedBack())
      ) {
        lost = 0;
        wasSwappedBack = true;
        why = "swapped back";
      } else {
        break;
      }
      if (sends >= sendsLimit) {
        break;
      }
      sends++;
      options.onResend?.({
        from: step.from,
        to: step.to,
        send: sends,
        of: sendsLimit,
        why,
      });
      draggedAt = await send();
    }
    const resent = sends > 1;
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
        ...(dropped
          ? { droppedDrags: wasSwappedBack ? 0 : Math.max(lost, 1) }
          : {}),
        line: dropped
          ? `re-plan — ${what}: ${wasSwappedBack ? "it showed late and was swapped back" : "nothing on the Board changed, the drag was not taken"}${sends === 1 ? "" : sends === 2 ? ", sent twice" : `, sent ${sends} times`}`
          : `re-plan — ${what}: the read differs from the Prediction at ${describeDiff(diff)}`,
      };
    }
    done.push(step);
  }
  return { kind: "done", read, merges, moves, done };
};
