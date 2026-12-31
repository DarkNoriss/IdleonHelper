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
import { boardRequest, slotPositions } from "../board-reader";
import { COOK_BUTTON } from "../cook";
import { FUEL_BAR_REQUEST } from "../fuel-bar";
import { FUEL_TEXT_REQUEST } from "../fuel-text";
import { SHAKER_BUTTON, shakerPanelRequest } from "../shakers";
import { GLOVE, GLOVE_REQUEST } from "../station";
import { SUSHI_CLICK_OPTIONS } from "../sushi-station-constants";
import {
  firesLook,
  fuelBarLook,
  fuelTextLook,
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
  /** The Tier a Cook comes out at when it is not the bar's as read; or that
   *  of the n-th Cook (from 1). */
  cooksAs?: number | ((n: number) => number);
  /** What the fuel bar's label shows at its n-th read (from 1), null when it
   *  does not read; `cookTier` when left out. */
  barShows?: (n: number) => number | null;
  context: SushiContext;
  /** The Fires on screen (Save codes); all green when left out. */
  fires?: readonly number[];
  /** Whether the game takes the n-th drag (from 1); every one when left out. */
  takesDrag?: (n: number) => boolean;
  /** A drag with nothing to pick up does nothing, as in the game; it throws
   *  when left out, as no plan should send one. */
  ignoresEmptyDrags?: boolean;
  /** How many Board reads after the n-th drag (from 1) do not show it yet; none
   *  when left out. Drags show in the order sent, one more with each read. */
  lateDrags?: (n: number) => number;
  /** Cooks a second while the Cook button is held, after the press's own;
   *  15 when left out, 0 for a game that does not repeat it. */
  cooksPerSecond?: number;
  /** The Cooks the fuel pays for; no end of them when left out. */
  fuelCooks?: number;
  /** A Cook's fuel cost: the fuel line then shows what `fuelCooks` is worth.
   *  The line does not read when left out. */
  fuelCost?: number;
  /** The Cooks' fuel that comes while the n-th hold (from 1) lasts. */
  fuelGained?: (hold: number) => number;
  /** How many of the n-th hold's (from 1) last Cooks the next Board read does
   *  not show yet; none when left out. */
  lateCooks?: (hold: number) => number;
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
  /** Drags taken but not shown yet: the Board each left, and the reads to go. */
  const unshown: { board: Board; reads: number }[] = [];
  /** The Board on screen while `unshown` holds any. */
  let shown = spec.board;
  /** The Board as the next read shows it. */
  const nextShown = (): Board => {
    const next = unshown[0];
    if (next === undefined) {
      return board;
    }
    if (next.reads-- <= 0) {
      shown = next.board;
      unshown.shift();
    }
    return shown;
  };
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
  let cooked = 0;
  let barReads = 0;
  let longHolds = 0;
  /** Slots whose sushi the next Board read does not show yet. */
  let undrawn: readonly number[] = [];
  const looks = [
    ...readyLooks(),
    tabLook("sushi"),
    gloveLook("off"),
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
        const hidden = undrawn;
        undrawn = [];
        const onScreen = nextShown();
        const read = slotsOf(
          formatBoard({
            ...onScreen,
            positions: onScreen.positions.map((p, at) =>
              hidden.includes(at) && p.kind === "slot"
                ? { ...p, sushi: null }
                : p
            ),
          })
        );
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
      // Some Slots of the Board alone, as the Swap pace test looks at a pair.
      const { positions, until } = request as ReadSlotsRequest;
      const some = positions.map((p) =>
        slotPositions().findIndex((s) => s.x === p.x && s.y === p.y)
      );
      if (
        !some.includes(-1) &&
        keyOf(request) === keyOf(boardRequest(positions))
      ) {
        const all = slotsOf(formatBoard(nextShown())).slots;
        const slots = some.map((at) => all[at]!);
        return {
          slots,
          timedOut:
            until !== undefined &&
            until.watch.every(
              (i) =>
                JSON.stringify(slots[i]) === JSON.stringify(until.previous[i])
            ),
        };
      }
      if (keyOf(request) === keyOf(FUEL_BAR_REQUEST)) {
        barReads++;
        const bar = fuelBarLook(
          spec.barShows === undefined ? spec.cookTier : spec.barShows(barReads)
        );
        return bar.op === "readSlots" ? bar.result : null;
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
    readText: async (request: unknown) => {
      const isFuel = keyOf(request) === keyOf(FUEL_TEXT_REQUEST);
      const line = fuelTextLook(
        isFuel && spec.fuelCost !== undefined
          ? String(Math.floor(fuelCooks * spec.fuelCost))
          : null
      );
      return line.op === "readText" ? line.result : null;
    },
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
      const landed: number[] = [];
      for (let n = 0; n < cooks && fuelCooks >= 1; n++) {
        const at = board.positions.findIndex(
          (p) => p.kind === "slot" && p.sushi === null
        );
        if (at < 0) {
          break;
        }
        fuelCooks--;
        cooked++;
        landed.push(at);
        inputs.push("cook");
        const tier =
          typeof spec.cooksAs === "function"
            ? spec.cooksAs(cooked)
            : (spec.cooksAs ?? spec.cookTier);
        board = {
          ...board,
          positions: board.positions.map((p, i) =>
            i === at && p.kind === "slot" ? { ...p, sushi: tier } : p
          ),
        };
      }
      if (holdTime > SUSHI_CLICK_OPTIONS.holdTime) {
        longHolds++;
        const late = spec.lateCooks?.(longHolds) ?? 0;
        undrawn = landed.slice(Math.max(0, landed.length - late));
        fuelCooks += spec.fuelGained?.(longHolds) ?? 0;
      }
    },
    drag: async (from: Point, to: Point) => {
      const [a, b] = [slotAt(from), slotAt(to)];
      const outcome = drag(board, spec.context, a, b);
      if (outcome.kind === "refused") {
        if (spec.ignoresEmptyDrags === true) {
          drags++;
          inputs.push(`nothing ${a}>${b}`);
          return;
        }
        throw new Error(outcome.reason);
      }
      drags++;
      if (spec.takesDrag?.(drags) === false) {
        inputs.push(`lost ${a}>${b}`);
        return;
      }
      inputs.push(`${outcome.kind} ${a}>${b}`);
      const reads = spec.lateDrags?.(drags) ?? 0;
      if (unshown.length === 0) {
        shown = board;
      }
      if (unshown.length > 0 || reads > 0) {
        unshown.push({ board: outcome.board, reads });
      }
      board = outcome.board;
    },
  } as unknown as Game;
  return { game, inputs, holds, board: () => board };
};
