// The Slot layout at park (#218, #238): the Slot moves the rules module
// plans, carried out with Movement Mittens. Occupied Slots are cleared with
// Moves first (MOVE off); then MOVE on once, every Slot move, MOVE off, each
// toggle confirmed by the glove pixel and each Slot move by its two corners.
// A Script that turned MOVE on registers an exit cleanup that turns it off
// however the Run ends.

import { type Board, COLUMNS } from "@/shared/sushi/board";
import { planSlotLayout, type SlotMoveStep } from "@/shared/sushi/slot-layout";
import type { Game, Hsv, SlotsRead } from "../../../game/game";
import type { OnExit } from "../../define-script";
import {
  type BoardRead,
  type BoardReader,
  slotPositions,
} from "./board-reader";
import { GLOVE, readMove, type StationLog, turnMoveOff } from "./station";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_DRAG_OPTIONS,
} from "./sushi-station-constants";

/**
 * How long the read after a Slot move waits. readSlots' `until` sees only
 * labels and bright pixels, not corner colours, so it waits it out.
 */
export const SLOT_MOVE_WAIT_MS = 800;
/** Layout plans in one park at most (each mismatch plans again). */
export const SLOT_LAYOUT_PLANS = 3;
/** A Slot move that changes nothing this many times in a row stops rearranging. */
export const UNCHANGED_SLOT_MOVES_LIMIT = 2;
/**
 * How far a corner colour may be from the one predicted (OpenCV HSV). Tight:
 * corners are flat UI colours, and the regular Plate is only S 15, V 21 off
 * the panel of a locked position.
 */
export const CORNER_TOLERANCE = { h: 4, s: 10, v: 10 } as const;

const cell = (at: number): string =>
  `r${Math.floor(at / COLUMNS)}c${at % COLUMNS}`;

const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

const near = (a: Hsv, b: Hsv): boolean => {
  const dh = Math.abs(a.h - b.h);
  return (
    Math.min(dh, 180 - dh) <= CORNER_TOLERANCE.h &&
    Math.abs(a.s - b.s) <= CORNER_TOLERANCE.s &&
    Math.abs(a.v - b.v) <= CORNER_TOLERANCE.v
  );
};

/** A Slot move's two corners after it, against before: traded places, unchanged, or neither. */
export const cornersOf = (
  before: SlotsRead,
  after: SlotsRead,
  move: Pick<SlotMoveStep, "from" | "to">
): "moved" | "unchanged" | "other" => {
  const b = (at: number) => before.slots[at]!.hsv;
  const a = (at: number) => after.slots[at]!.hsv;
  const { from, to } = move;
  if (near(a(from), b(to)) && near(a(to), b(from))) {
    return "moved";
  }
  if (near(a(from), b(from)) && near(a(to), b(to))) {
    return "unchanged";
  }
  return "other";
};

/** The Plate at a position of a Board, -1 when it is locked. */
const plateAt = (board: Board, at: number): number => {
  const p = board.positions[at];
  return p?.kind === "slot" ? p.plate : -1;
};

export type ClearOutcome = {
  kind: "done" | "mismatch";
  read: BoardRead;
  line?: string;
};

/** Slot moves made, and deferred for want of empty Slots (the Cycle summary). */
export type SlotMoveCount = { done: number; deferred: number };

export type ArrangeRun = {
  /** Counts the Slot moves made and deferred into this, when given. */
  count?: SlotMoveCount;
  game: Game;
  reader: BoardReader;
  read: BoardRead;
  /** The columns that will be green; empty when every Fire is alike. */
  hotColumns: readonly number[];
  /** Movement Mittens owned by the Save; null without a Save (the glove tells). */
  mittens: boolean | null;
  log: StationLog;
  onExit: OnExit;
  /** Carries the clearing Moves out predict-and-verify (the modes' carry-out). */
  clear: (
    steps: readonly {
      kind: "move";
      from: number;
      to: number;
      prediction: Board;
    }[],
    start: BoardRead
  ) => Promise<ClearOutcome>;
};

/**
 * Makes the Slot layout right before a park. Returns the Board as read
 * after, or null when MOVE stayed on (the Run should stop; the exit cleanup
 * tries again).
 */
export const arrangeSlots = async (
  run: ArrangeRun
): Promise<BoardRead | null> => {
  const { game, reader, log } = run;
  let read = run.read;
  const points = slotPositions();

  for (let attempt = 0; attempt < SLOT_LAYOUT_PLANS; attempt++) {
    const plan = planSlotLayout(read.board, run.hotColumns);
    const wanted = plan.slotMoves.length + plan.deferred.length;
    if (wanted === 0) {
      return read;
    }
    if (run.mittens === false) {
      log(
        "info",
        `Slot layout left as it is — ${plural(wanted, "Slot move")} would fix it, but Movement Mittens is not owned (Save)`
      );
      return read;
    }
    if (attempt === 0) {
      for (const line of plan.deferred) {
        log("warn", line);
      }
      if (run.count !== undefined) {
        run.count.deferred += plan.deferred.length;
      }
    }
    if (plan.slotMoves.length === 0) {
      return read;
    }
    if ((await readMove(game)) === "absent") {
      log(
        "info",
        `Slot layout left as it is — ${plural(plan.slotMoves.length, "Slot move")} would fix it, but no MOVE glove is on screen (Movement Mittens not owned)`
      );
      return read;
    }
    for (const move of plan.slotMoves) {
      log("info", move.reason);
    }

    if (plan.clears.length > 0) {
      const cleared = await run.clear(plan.clears, read);
      read = cleared.read;
      if (cleared.kind === "mismatch") {
        log("info", cleared.line ?? "re-plan — the clearing Moves");
        continue;
      }
    }

    const removeCleanup = run.onExit(async (cleanup) => {
      // No input on Frozen Frames (#243): the session check comes first.
      if (await cleanup.sessionLocked()) {
        log(
          "warn",
          "MOVE left on — the Windows session is locked (Frozen Frames): no input sent; the next Run turns it off"
        );
        return;
      }
      await turnMoveOff(cleanup, log, "the Run ended with MOVE on");
    });
    await game.click(GLOVE, SUSHI_CLICK_OPTIONS);
    if ((await readMove(game)) !== "on") {
      removeCleanup();
      log(
        "warn",
        "Slot moves skipped — MOVE mode did not turn on after a click on the glove"
      );
      return read;
    }
    log(
      "info",
      `MOVE on — ${plural(plan.slotMoves.length, "Slot move")}${
        plan.clears.length > 0
          ? `, ${plan.clears.length} sushi cleared off them first`
          : ""
      }`
    );

    let replan = false;
    let unchanged = 0;
    for (let i = 0; i < plan.slotMoves.length;) {
      const move = plan.slotMoves[i]!;
      await game.drag(points[move.from]!, points[move.to]!, SUSHI_DRAG_OPTIONS);
      reader.acted([move.from, move.to]);
      const moved = new Map([
        [move.from, plateAt(move.prediction, move.from)],
        [move.to, plateAt(move.prediction, move.to)],
      ]);
      reader.slotsMoved(moved);
      const after = await reader.read({
        until: {
          previous: read.read,
          watch: [move.from, move.to],
          timeoutMs: SLOT_MOVE_WAIT_MS,
        },
      });
      const verdict = cornersOf(read.read, after.read, move);
      if (verdict === "moved") {
        if (run.count !== undefined) {
          run.count.done++;
        }
        read = after;
        unchanged = 0;
        i++;
        continue;
      }
      // Not taken: the Plates are where they were.
      reader.slotsMoved(
        new Map([
          [move.from, plateAt(read.board, move.from)],
          [move.to, plateAt(read.board, move.to)],
        ])
      );
      const what = `Slot ${cell(move.from)} -> ${cell(move.to)}`;
      if (verdict === "unchanged") {
        unchanged++;
        if (unchanged >= UNCHANGED_SLOT_MOVES_LIMIT) {
          log(
            "warn",
            `Slot moves stopped — ${what} changed nothing twice; parking goes on`
          );
          break;
        }
        continue;
      }
      log("info", `re-plan — ${what}: its corners differ from the Prediction`);
      replan = true;
      break;
    }

    if (
      !(await turnMoveOff(
        game,
        log,
        replan
          ? "to plan the Slot moves again"
          : unchanged >= UNCHANGED_SLOT_MOVES_LIMIT
            ? "rearranging stopped"
            : "the Slot moves are done"
      ))
    ) {
      return null;
    }
    removeCleanup();
    read = await reader.read();
    if (!replan) {
      return read;
    }
  }
  return read;
};
