// A small stand-in station for tests: it holds a Board, answers the looks a
// Cook Run makes, and takes the Cooks and the drags as the game's rules have
// them. For tests of what a Run does to the Board; a test of one read or one
// lost click is a Recording (`sushi-recording.ts`).

import {
  type Board,
  formatBoard,
  type SushiContext,
} from "@/shared/sushi/board";
import { drag } from "@/shared/sushi/rules";
import { SHAKER_KINDS } from "@/shared/sushi/shakers";
import type {
  ClickOptions,
  Game,
  Point,
  ReadSlotsRequest,
} from "../../../../game/game";
import type { RecordedLook } from "../../../../game/recording";
import { boardRequest } from "../board-reader";
import { COOK_BUTTON } from "../cook";
import { SHAKER_BUTTON, shakerPanelRequest } from "../shakers";
import { GLOVE, GLOVE_REQUEST } from "../station";
import {
  firesLook,
  fuelBarLook,
  gloveLook,
  type PanelCounts,
  panelLook,
  readyLooks,
  slotPoint,
  slotsOf,
  tabLook,
} from "./sushi-recording";

export type StationSimSpec = {
  board: Board;
  /** The Tier on the fuel bar: each Cook comes out at it. */
  cookTier: number;
  /** The Tier a Cook comes out at when it is not the bar's as read. */
  cooksAs?: number;
  context: SushiContext;
  /** The Fires on screen (Save codes); all green when left out. */
  fires?: readonly number[];
  /** Whether the game takes the n-th drag (from 1); every one when left out. */
  takesDrag?: (n: number) => boolean;
  /** Cooks a second while the Cook button is held, after the press's own;
   *  15 when left out, 0 for a game that does not repeat it. */
  cooksPerSecond?: number;
  /** The Cooks the fuel pays for; no end of them when left out. */
  fuelCooks?: number;
  /** Whether the game takes the n-th press of the Cook button (from 1); every
   *  one when left out. */
  takesCook?: (n: number) => boolean;
  /** Salt, Pepper and Saffron uses on the panel; a click takes one. */
  shakers?: PanelCounts;
  /** MOVE is on until the glove is clicked. */
  isMoveOn?: boolean;
};

/** A request without its wait: what it reads. */
const keyOf = (request: unknown): string => {
  const { until: _, ...plain } = request as Record<string, unknown>;
  return JSON.stringify(plain);
};

/** `base` answers whatever the station does not. */
export const stationSim = (base: Game, spec: StationSimSpec) => {
  let board = spec.board;
  let drags = 0;
  let isMoveOn = spec.isMoveOn === true;
  const shakers = [...(spec.shakers ?? [0, 0, 0])] as [
    number | null,
    number | null,
    number | null,
  ];
  /** `cook`, `merge 4>3`, `move 4>3`, `swap 4>3`, `click x,y`, as sent. */
  const inputs: string[] = [];
  /** How long each press of the Cook button was held, ms. */
  const holds: number[] = [];
  let fuelCooks = spec.fuelCooks ?? Infinity;
  const looks = [
    ...readyLooks(),
    tabLook("sushi"),
    gloveLook("off"),
    fuelBarLook(spec.cookTier),
    firesLook(spec.fires),
  ];
  const slotAt = (p: Point): number =>
    board.positions.findIndex((_, at) => {
      const s = slotPoint(at);
      return s.x === p.x && s.y === p.y;
    });
  const lookFor = (match: (look: RecordedLook) => boolean): RecordedLook => {
    const look = looks.find(match);
    if (look === undefined) {
      throw new Error("the station has no answer for this look");
    }
    return look;
  };
  const game = {
    ...base,
    look: async (targets: unknown) => {
      const look = lookFor(
        (l) =>
          l.op === "look" &&
          JSON.stringify("targets" in l ? l.targets : l.target) ===
            JSON.stringify(targets)
      );
      return "sightings" in look ? look.sightings : [];
    },
    readSlots: async (request: unknown) => {
      if (keyOf(request) === keyOf(boardRequest())) {
        const read = slotsOf(formatBoard(board));
        // A wait that nothing on the watched Slots changed runs out.
        const { until } = request as ReadSlotsRequest;
        return {
          ...read,
          timedOut:
            until !== undefined &&
            until.watch.every(
              (at) =>
                JSON.stringify(read.slots[at]) ===
                JSON.stringify(until.previous[at])
            ),
        };
      }
      if (keyOf(request) === keyOf(shakerPanelRequest())) {
        const panel = panelLook(shakers);
        return panel.op === "readSlots" ? panel.result : null;
      }
      if (isMoveOn && keyOf(request) === keyOf(GLOVE_REQUEST)) {
        const glove = gloveLook("on");
        return glove.op === "readSlots" ? glove.result : null;
      }
      const look = lookFor(
        (l) => l.op === "readSlots" && keyOf(l.request) === keyOf(request)
      );
      return look.op === "readSlots" ? look.result : null;
    },
    readText: async () => ({ text: "?", places: [] }),
    click: async (point: Point, options?: ClickOptions) => {
      if (point !== COOK_BUTTON) {
        inputs.push(`click ${point.x},${point.y}`);
        const kind = SHAKER_KINDS.findIndex((k) => SHAKER_BUTTON[k] === point);
        if (kind >= 0) {
          shakers[kind] = (shakers[kind] ?? 0) - 1;
        }
        if (point === GLOVE) {
          isMoveOn = false;
        }
        return;
      }
      const holdTime = options?.holdTime ?? 0;
      holds.push(holdTime);
      if (spec.takesCook?.(holds.length) === false) {
        inputs.push("lost cook");
        return;
      }
      const cooks = Math.max(
        1,
        Math.floor((holdTime / 1000) * (spec.cooksPerSecond ?? 15) + 1e-9)
      );
      for (let n = 0; n < cooks && fuelCooks > 0; n++) {
        const at = board.positions.findIndex(
          (p) => p.kind === "slot" && p.sushi === null
        );
        if (at < 0) {
          break;
        }
        fuelCooks--;
        inputs.push("cook");
        board = {
          ...board,
          positions: board.positions.map((p, i) =>
            i === at && p.kind === "slot"
              ? { ...p, sushi: spec.cooksAs ?? spec.cookTier }
              : p
          ),
        };
      }
    },
    drag: async (from: Point, to: Point) => {
      const [a, b] = [slotAt(from), slotAt(to)];
      const outcome = drag(board, spec.context, a, b);
      if (outcome.kind === "refused") {
        throw new Error(outcome.reason);
      }
      drags++;
      if (spec.takesDrag?.(drags) === false) {
        inputs.push(`lost ${a}>${b}`);
        return;
      }
      inputs.push(`${outcome.kind} ${a}>${b}`);
      board = outcome.board;
    },
  } as unknown as Game;
  return { game, inputs, holds, board: () => board };
};
