// The Research screen for the `lenses` mode's tests, on top of the trip's
// stand-in for the game: the desk, the clipboard with its Lenses as the
// game's code moves them (docs/game-data/research.md), and the rates it
// shows. The rates come from the rules, with the multiplier the test gives.

import { planLensJob } from "../../../../../shared/research/lens-job";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  type PlacedLens,
  type ResearchAccount,
} from "../../../../../shared/research/rules";
import type { RawJson } from "../../../../../types/raw-json";
import type { Lens } from "../../../../../types/research";
import type { Point, Target } from "../../../../game/game";
import { namedTargets, perTarget } from "../../../../game/game";
import { Key } from "../../../keys";
import type { LensesDeps } from "../lenses";
import { createSim } from "./game-sim";

const TOWN = 300;
const DESK: Point = { x: 235, y: 160 };
const EXIT_Y = 53;
const LENS_KINDS = ["magnifyingGlass", "opticalMonocle", "kaleidoscope"];

/** What a drag does; it works when the list runs out. The game drops a Lens by
 *  where the mouse is when it gets to the release (#757): `left-at-start` and
 *  `left-at-target` are the two ends of a release it got to after the next
 *  click, before and after it drew the held Lens at the target. `stalled` is a
 *  release it gets to late: the Lens goes to the Observation the mouse is on by
 *  then, and on none stays where it was drawn last. No Frame changes till then. */
export type DragOutcome =
  | "works"
  | "lost"
  | "dropped-short"
  | "frozen"
  | "left-at-start"
  | "left-at-target"
  | "stalled";

/** Shorter than the Script waits before its next click. */
const STALL_MS = 200;

export type LensSimOptions = {
  account: ResearchAccount;
  lenses: Lens[];
  /** What the game's Research multiplier is now. */
  multiplier: number;
  save: (lenses: readonly Lens[], map: number) => RawJson;
  drags?: DragOutcome[];
  /** The game loses every drag of these Lenses, by slot. */
  stuck?: number[];
  /** Another one puts the Lenses that the game moves itself elsewhere. */
  seed?: number;
  /** What becomes of the n-th drag (from 1) that takes the Lens of `slot`, in
   *  place of what `drags` says. */
  outcomeOf?: (slot: number, nth: number) => DragOutcome | undefined;
  /** What `stalled` is: how long after the drag the game gets to the release,
   *  and whether it drew the held Lens at the target before. */
  stall?: { ms: number; drew: "start" | "target" };
  /** The Lens dropped last is still drawn larger at the next press, and is
   *  taken from as much farther away (#796). */
  grows?: boolean;
  /** The Lens that the n-th drag of the Run (from 1) takes, wherever it is
   *  pressed. */
  takes?: (nth: number) => number | undefined;
  /** The game gets two mouse moves of one moment as one, the last (a guess at
   *  what loses a hover, #817). */
  mergesMoves?: boolean;
  /** Observations whose panel never shows: the total rate stays in view. */
  noPanel?: readonly number[];
  /** How long the game draws nothing new after this click on the open screen,
   *  in ms: what it showed last stays. */
  drawsNothing?: () => number;
  map?: number;
  auto?: "on" | "off";
  teleports?: number;
  /** Maps whose point does not take a click. */
  closed?: readonly number[];
  /** See `SimOptions`. */
  slowTeleportTo?: number;
  level?: number;
  /** Steps to the left until the desk is in view; none by default. */
  stepsToDesk?: number;
  /** The Research screen stays open on Escape (seen live, #550). */
  ignoresEscape?: boolean;
  /** How late the first click on the desk opens it, in ms; the desk is out of
   *  view until then. */
  opensLate?: number;
  /** Clicks on its EXIT that do nothing, the first ones. */
  lostExitClicks?: number;
  /** What every plan of all the Lenses places; the real plan when left out. */
  layout?: PlacedLens[];
  onCall?: (op: string, sim: LensSimState) => void;
};

export type LensSimState = {
  lenses: Lens[];
  open: boolean;
  multiplier: number;
  /** Lenses the game took hold of, by slot. */
  grabbed: number[];
  /** Clicks and mouse moves on the open Research screen, but its EXIT. */
  pointed: Point[];
  /** Keys sent while the Research screen was open. */
  keysOverIt: number;
  /** Clicks that took a Lens off its place. */
  clickedLenses: number;
  /** Lenses a drop on a full Observation pushed out. */
  pushedOut: number;
};

export const createLensSim = (options: LensSimOptions) => {
  const state: LensSimState = {
    lenses: options.lenses.map((lens) => ({ ...lens })),
    open: false,
    multiplier: options.multiplier,
    grabbed: [],
    pointed: [],
    keysOverIt: 0,
    clickedLenses: 0,
    pushedOut: 0,
  };
  const drags = [...(options.drags ?? [])];
  let { stepsToDesk = 0, lostExitClicks = 0 } = options;
  let { opensLate = 0 } = options;
  let opensAt: number | null = null;
  /** Opens the screen when its late click is due. */
  const openWhenDue = () => {
    if (opensAt !== null && base.deps.now() >= opensAt) {
      opensAt = null;
      state.open = true;
    }
  };
  let mouse: Point = { x: 0, y: 0 };
  /** The game goes by the move before the last one (seen live). */
  let lastMove = mouse;
  let movedAt = -1;
  let stillUntil = 0;
  let frame = 0;
  let frozen = false;
  let stalled: {
    slot: number;
    from: Point;
    to: Point;
    until: number;
  } | null = null;
  let dropped: number | null = null;
  let sent = 0;
  const base = createSim(
    {
      map: options.map ?? 251,
      rolls: 0,
      missing: [],
      auto: options.auto ?? "on",
      teleports: options.teleports ?? 100,
      closed: options.closed ?? [],
      slowTeleportTo: options.slowTeleportTo,
      onCall: (op) => options.onCall?.(op, state),
    },
    ({ map }) => options.save(state.lenses, map)
  );
  const inner = base.deps.game;

  const capacity = lensesPerObservation(options.account.level);
  const placedOn = (o: number) =>
    state.lenses.filter(({ observation }) => observation === o);
  /** The game's own arithmetic, in Frame points. */
  const middleOf = ({ observation, x, y }: Lens, slot: number): Point => {
    if (observation === null) {
      return { x: x + 18, y: y + 50 };
    }
    const here = state.lenses.flatMap((lens, i) =>
      lens.observation === observation ? [i] : []
    );
    const by = here.length === 1 ? 0 : here.indexOf(slot) === 0 ? -6 : 6;
    return {
      x: 658 + 38 * (observation % 8) + by,
      y: 87 + 40 * Math.floor(observation / 8) + by,
    };
  };
  /** The slot of the Lens that a press takes; -1 for none. */
  const slotAt = (at: Point): number =>
    state.lenses.findIndex((lens, i) => {
      const { x, y } = middleOf(lens, i);
      const reach =
        17 *
        (placedOn(lens.observation ?? -1).length > 1 ? 0.82 : 1) *
        (options.grows && i === dropped ? 1.35 : 1);
      return Math.hypot(at.x - x, at.y - y) < reach;
    });
  const cornerOf = (o: number): Point => ({
    x: 640 + 38 * (o % 8),
    y: 37 + 40 * Math.floor(o / 8),
  });
  const observationAt = ({ x, y }: Point): number | null => {
    const [column, row] = [
      Math.floor((x - 642) / 38),
      Math.floor((y - 71) / 40),
    ];
    const o = column + 8 * row;
    return column >= 0 && column < 8 && row >= 0 && row < 8 && o < 43
      ? o
      : null;
  };
  let last = options.seed ?? 1;
  /** The same numbers for a seed, every time. */
  const below = (most: number): number => {
    last = (last * 48_271) % 2_147_483_647;
    return last % most;
  };
  /** Where the game puts a Lens that is pushed out, or dropped on an
   *  Observation that is not found. */
  const putByChance = (lens: Lens) =>
    Object.assign(lens, {
      observation: null,
      x: 680 + below(221),
      y: 100 + below(201),
    });
  const drop = (slot: number, to: Point) => {
    dropped = slot;
    const o = observationAt(to);
    const lens = state.lenses[slot]!;
    if (o !== null && !options.account.observations[o]?.found) {
      putByChance(lens);
      return;
    }
    if (o === null) {
      lens.observation = null;
      lens.x = to.x - 18;
      lens.y = to.y - 50;
      return;
    }
    const others = placedOn(o).filter((other) => other !== lens);
    if (others.length >= capacity) {
      putByChance(others[below(others.length)]!);
      state.pushedOut++;
    }
    lens.observation = o;
    Object.assign(lens, cornerOf(o));
  };
  /** The Lens lies on no Observation, drawn where it was or at the target. */
  const lose = (
    slot: number,
    from: Point,
    to: Point,
    at: "start" | "target"
  ) => {
    const lens = state.lenses[slot]!;
    const { x, y } =
      lens.observation === null ? lens : cornerOf(lens.observation);
    const [dx, dy] = at === "start" ? [0, 0] : [to.x - from.x, to.y - from.y];
    Object.assign(lens, { observation: null, x: x + dx, y: y + dy });
  };

  /** The release of a stall that is over, where the mouse is now. */
  const release = () => {
    if (stalled === null || base.deps.now() < stalled.until) {
      return;
    }
    const { slot, from, to } = stalled;
    stalled = null;
    if (observationAt(mouse) === null) {
      lose(slot, from, to, options.stall?.drew ?? "target");
    } else {
      drop(slot, mouse);
    }
  };

  const account = (lenses: Lens[]) => ({ ...options.account, lenses });
  const text = (y: number): string => {
    const over = observationAt(mouse);
    const found =
      over !== null &&
      !options.noPanel?.includes(over) &&
      Boolean(options.account.observations[over]?.found);
    const show = (value: number) =>
      value * state.multiplier < 1e9
        ? Math.round(value * state.multiplier).toLocaleString("en-US")
        : "1?23?";
    if (y === 552) {
      return `Lv.${options.level ?? options.account.level}`;
    }
    if (y === 449) {
      return "AvailablePoints:11";
    }
    if (y === 432 && !found) {
      return `CURRENTRESEARCH:${show(lensSum(account(state.lenses)).value)}XP/HR??`;
    }
    if (y === 454 && found) {
      const here = state.lenses.filter(
        ({ kind, observation }) =>
          kind === "kaleidoscope" || observation === over
      );
      return `RESEARCHRATE:${show(lensSum(account(here)).value)}XP/HR?`;
    }
    return y === 472 && found
      ? `INSIGHTRATE:${show(insightPerHour(account(state.lenses)).value[over] ?? 0)}/HR?`
      : "";
  };

  const { lenses: memory } = base.deps.memories;
  let shown: { text: Map<number, string>; id: string } | null = null;
  const deps: LensesDeps = {
    ...base.deps,
    plan: async (request) =>
      planLensJob(
        structuredClone({
          ...request,
          layout: request.layout ?? options.layout ?? null,
        })
      ),
    clearScreen: async () => {
      state.open &&= options.ignoresEscape === true;
      return base.deps.clearScreen();
    },
    game: {
      ...inner,
      look: (async (target: Target) => {
        const isOurs = Object.values(namedTargets(target)).some(({ image }) =>
          image.includes("world-7/research/")
        );
        if (!isOurs) {
          return inner.look(target);
        }
        openWhenDue();
        return perTarget(target, ({ image }) => {
          const at = image.endsWith("exit")
            ? state.open && { x: 922, y: EXIT_Y }
            : image.endsWith("desk_left") &&
              !state.open &&
              opensAt === null &&
              stepsToDesk <= 0 &&
              base.state.map === TOWN && { x: DESK.x - 31, y: DESK.y - 30 };
          return at ? [{ point: at, score: 1 }] : [];
        });
      }) as typeof inner.look,
      click: async (point, o) => {
        release();
        await inner.click(point, o);
        if (state.open && point.y !== EXIT_Y) {
          state.pointed.push(point);
          state.clickedLenses += slotAt(point) < 0 ? 0 : 1;
          stillUntil = base.deps.now() + (options.drawsNothing?.() ?? 0);
        }
        if (state.open && point.y === EXIT_Y && --lostExitClicks < 0) {
          state.open = false;
        }
        mouse = point;
        lastMove = point;
        if (
          base.state.map === TOWN &&
          stepsToDesk <= 0 &&
          point.x === DESK.x &&
          point.y === DESK.y
        ) {
          opensAt = base.deps.now() + opensLate;
          opensLate = 0;
          openWhenDue();
        }
      },
      key: async (key, o) => {
        openWhenDue();
        state.keysOverIt += state.open ? 1 : 0;
        await inner.key(key, o);
        if (key === Key.LEFT && base.state.map === TOWN && !state.open) {
          stepsToDesk--;
        }
      },
      hover: async (point) => {
        release();
        await inner.hover(point);
        if (state.open) {
          state.pointed.push(point);
        }
        const isMerged =
          options.mergesMoves === true && movedAt === base.deps.now();
        movedAt = base.deps.now();
        if (point.x !== lastMove.x || point.y !== lastMove.y) {
          mouse = isMerged ? mouse : lastMove;
          lastMove = point;
        }
      },
      drag: async (from, to, o) => {
        options.onCall?.("drag", state);
        release();
        if (stalled !== null) {
          throw new Error("a drag in a stall is not simulated");
        }
        await inner.drag(from, to, o);
        const slot = options.takes?.(++sent) ?? slotAt(from);
        const next = drags.shift() ?? "works";
        const nth = state.grabbed.filter((one) => one === slot).length + 1;
        const outcome = options.outcomeOf?.(slot, nth) ?? next;
        mouse = to;
        if (outcome === "lost" || slot < 0 || options.stuck?.includes(slot)) {
          return;
        }
        state.grabbed.push(slot);
        if (outcome === "dropped-short") {
          drop(slot, { x: 860, y: 380 });
          return;
        }
        if (outcome === "left-at-start" || outcome === "left-at-target") {
          lose(
            slot,
            from,
            to,
            outcome === "left-at-start" ? "start" : "target"
          );
          return;
        }
        if (outcome === "stalled") {
          stalled = {
            slot,
            from,
            to,
            until: base.deps.now() + (options.stall?.ms ?? STALL_MS),
          };
          return;
        }
        frozen ||= outcome === "frozen";
        drop(slot, to);
      },
      readText: async (request, o) => {
        release();
        const { y } = request.region;
        if (!state.open || y === 49) {
          return inner.readText(request, o);
        }
        const isStill = base.deps.now() < stillUntil;
        if ((frozen || stalled !== null || isStill) && shown) {
          return { text: shown.text.get(y) ?? "", places: [], frame: shown.id };
        }
        shown = {
          text: new Map(
            [432, 449, 454, 472, 552].map((line) => [line, text(line)])
          ),
          id: `frame-${++frame}`,
        };
        return { text: shown.text.get(y) ?? "", places: [], frame: shown.id };
      },
    },
  };
  return {
    deps,
    state,
    published: base.published,
    logs: base.logs,
    keptFrames: base.keptFrames,
    saves: base.saves,
    memory,
    character: base.state,
    calls: () => base.calls,
    drags: () => base.calls.filter(({ op }) => op === "drag"),
    where: () =>
      state.lenses
        .map(({ kind, observation }) => `${kind![0]}${observation ?? "-"}`)
        .sort(),
  };
};

/** The Save's `Research[5]` of Lenses. */
export const lensSlots = (lenses: readonly Lens[]): number[] =>
  lenses.flatMap(({ kind, observation, x, y }) => [
    x,
    y,
    observation ?? -1,
    LENS_KINDS.indexOf(kind ?? ""),
  ]);
