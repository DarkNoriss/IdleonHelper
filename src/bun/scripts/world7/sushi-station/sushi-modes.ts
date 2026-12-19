// The Sushi Station Script's manual modes (#236, ADR 0009, ADR 0012): each
// opens the station, turns MOVE mode off and Tier Vision on, then carries a
// plan out predict-and-verify: after each drag it waits on the Slots the step
// touches, compares the whole read with the step's Prediction, goes on while
// they agree and plans again from the read Board when they do not.

import {
  type Board,
  boardDiff,
  type BoardDifference,
  COLUMNS,
  contextFromSave,
  defaultContext,
  highestOn,
  type Sushi,
  type SushiContext,
} from "@/shared/sushi/board";
import {
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  type Objective,
  plan,
  progressObjective,
  stepMs,
  sushiProgress,
} from "@/shared/sushi/planner";
import type { Lift } from "@/shared/sushi/rules";
import { planSort } from "@/shared/sushi/sort";
import type { SushiMode } from "@/types/scripts";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { CancellationToken } from "../../../utils/cancellation-token";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  slotPositions,
  type SushiSave,
  sushiSaveOf,
} from "./board-reader";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";

export type { SushiMode };
export const SUSHI_MODES: readonly SushiMode[] = ["merge", "wind", "park"];

/** Time past a step's expected duration that its first verify read waits. */
export const VERIFY_MARGIN_MS = 1500;
/** Further reads while the read still differs and keeps changing (an animation). */
export const SETTLE_READS = 3;
/** Drags in a row the game takes no notice of before the Run stops. */
export const DROPPED_DRAGS_LIMIT = 3;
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

/** How long a step's first verify read waits for a watched Slot to change. */
export const verifyTimeoutOf = (step: CarriedStep): number =>
  stepMs(DEFAULT_TIMING, { lifts: step.lifts ?? [] }) + VERIFY_MARGIN_MS;

/** How long each settle read waits for a still-differing Slot to change. */
export const settleTimeoutOf = (step: CarriedStep): number =>
  stepMs(DEFAULT_TIMING, { lifts: step.lifts ?? [] });

export type ModeLog = StationLog;

export type ModeRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  mode: SushiMode;
  log: ModeLog;
  now?: () => number;
  /** Where Frames with Unreadable Slots are kept. */
  frameDir?: string;
};

export const cellName = (at: number): string =>
  `r${Math.floor(at / COLUMNS)}c${at % COLUMNS}`;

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
        `${cellName(d.position)} ${sushiText(d.read)}/${sushiText(d.predicted)}`
    )
    .join(" ")} (read/predicted)`;

const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

/** Merge mode's objective: as many Merges as the plan can make; Wind lifts count for nothing. */
const mergeObjective: Objective = {
  name: "merge",
  score: (node) => [node.merges],
};

type Outcome =
  | { kind: "done"; read: BoardRead; merges: number; moves: number }
  | {
      kind: "mismatch";
      read: BoardRead;
      merges: number;
      moves: number;
      line: string;
      dropped: boolean;
    };

/**
 * Carries steps out from the Board `start` was read as. After each drag the
 * read waits for a watched Slot to change, then is compared whole with the
 * step's Prediction; a read that still differs and keeps changing is read
 * again (an animation in progress) up to `SETTLE_READS` times.
 */
const carryOut = async (
  steps: readonly CarriedStep[],
  start: BoardRead,
  game: Game,
  reader: BoardReader,
  onMerge: () => void
): Promise<Outcome> => {
  const points = slotPositions();
  let read = start;
  let merges = 0;
  let moves = 0;
  for (const [i, step] of steps.entries()) {
    const before = read;
    await game.drag(points[step.from]!, points[step.to]!, SUSHI_DRAG_OPTIONS);
    reader.acted([
      step.from,
      step.to,
      ...(step.lifts ?? []).map((l) => l.position),
    ]);
    if (step.kind === "merge") {
      merges++;
      onMerge();
    } else {
      moves++;
    }
    read = await reader.read({
      until: {
        previous: before.read,
        watch: watchOf(step),
        timeoutMs: verifyTimeoutOf(step),
      },
    });
    let diff = boardDiff(read.board, step.prediction);
    for (
      let settle = 0;
      diff.length > 0 && !read.read.timedOut && settle < SETTLE_READS;
      settle++
    ) {
      read = await reader.read({
        until: {
          previous: read.read,
          watch: diff.map((d) => d.position),
          timeoutMs: settleTimeoutOf(step),
        },
      });
      diff = boardDiff(read.board, step.prediction);
    }
    if (diff.length > 0) {
      const dropped = boardDiff(read.board, before.board).length === 0;
      if (dropped) {
        // The drag did nothing: not a Merge, nothing to count.
        if (step.kind === "merge") {
          merges--;
        } else {
          moves--;
        }
      }
      const what = `step ${i + 1} of ${steps.length} (${step.kind} ${cellName(step.from)} onto ${cellName(step.to)})`;
      return {
        kind: "mismatch",
        read,
        merges,
        moves,
        dropped,
        line: dropped
          ? `re-plan — ${what}: nothing on the Board changed, the drag was not taken`
          : `re-plan — ${what}: the read differs from the Prediction at ${describeDiff(diff)}`,
      };
    }
  }
  return { kind: "done", read, merges, moves };
};

const contextOf = (save: SushiSave | null, board: Board): SushiContext =>
  save === null
    ? defaultContext(highestOn(board), { wind: false, comboMeter: false })
    : contextFromSave(save, board);

/**
 * Runs one manual mode: `merge` (plain Merging, Wind lifts not planned for),
 * `wind` (Merges planned for Wind chains; refused without Heat of the East
 * Wind) or `park` (sort descending over the owned Slots, never Merging).
 */
export const runSushiMode = async (run: ModeRun): Promise<void> => {
  const { game, token, mode } = run;
  const now = run.now ?? Date.now;
  const log: ModeLog = (level, msg) => run.log(level, `sushi-${mode}: ${msg}`);

  const save = sushiSaveOf(run.save.latest());
  if (mode !== "park" && save === null) {
    log(
      "error",
      `stop — no Save yet: ${mode} needs it for Heat of the East Wind and the highest Tier ever`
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

  if (!(await openStation(game, token, log))) {
    return;
  }
  if (!(await turnMoveOff(game, log))) {
    return;
  }
  if (!(await turnTierVisionOn(game, log))) {
    return;
  }

  const reader = createBoardReader({
    game,
    save: run.save,
    log: (level, msg) => log(level, msg),
    now,
    ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
  });

  let read = await reader.read();
  if (read.tierVisionOff) {
    if (
      !(await turnTierVisionOn(
        game,
        log,
        "most sushi on the Board showed no Tier label"
      ))
    ) {
      return;
    }
    read = await reader.read();
    if (read.tierVisionOff) {
      log(
        "error",
        "stop — most sushi still show no readable Tier label with Tier Vision on"
      );
      return;
    }
  }

  const cookTier = Math.max(1, save?.stats[4] ?? 1);
  const objective =
    mode === "wind"
      ? progressObjective({ slotWorth: sushiProgress(cookTier) })
      : mergeObjective;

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
    if (mode === "park") {
      steps = planSort(read.board, context);
      if (steps.length === 0) {
        ending = "the Board is parked, highest Tier first";
        break;
      }
      log(
        "info",
        `park — ${plural(steps.length, "Move/Swap")} sort the Board descending over its owned Slots`
      );
    } else {
      const since =
        lastMergeAt !== null &&
        now() - lastMergeAt < DEFAULT_TIMING.comboWindowMs
          ? now() - lastMergeAt
          : undefined;
      let result = plan(read.board, context, objective, {
        ...DEFAULT_BUDGET,
        ...(since === undefined ? {} : { msSinceLastMerge: since }),
      });
      if (result.kind === "burst-ended") {
        log("info", `Burst ended — ${result.reason}`);
        lastMergeAt = null;
        result = plan(read.board, context, objective, DEFAULT_BUDGET);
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

    const outcome = await carryOut(steps, read, game, reader, () => {
      lastMergeAt = now();
    });
    read = outcome.read;
    merges += outcome.merges;
    moves += outcome.moves;
    if (outcome.kind === "mismatch") {
      replans++;
      log("info", outcome.line);
      dropped = outcome.dropped ? dropped + 1 : 0;
      if (dropped >= DROPPED_DRAGS_LIMIT) {
        log(
          "error",
          `stop — the game took none of the last ${DROPPED_DRAGS_LIMIT} drags`
        );
        break;
      }
    } else {
      dropped = 0;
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
              (u) => `${cellName(u.position)}${u.frame ? ` (${u.frame})` : ""}`
            )
            .join(" ")}`
        : ""
    }`
  );
};
