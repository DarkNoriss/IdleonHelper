// A scripted Game for helper tests: answers looks from a callback and records
// every call, so a test asserts the looks and input a helper sent. The replay
// adapter (#195) answers from a Recording; this one is for small, hand-written
// scenarios.

import type {
  Game,
  Point,
  Sighting,
  Target,
  Targets,
} from "../../../game/game";
import { isTarget } from "../../../game/game";

export type FakeCall =
  | { op: "look" | "waitFor"; targets: Targets; options?: unknown }
  | { op: "classify"; request: unknown }
  | { op: "click"; point: Point; options?: unknown }
  | { op: "clickAll"; points: Point[]; options?: unknown }
  | { op: "clickWhenSeen"; target: Target; options?: unknown }
  | { op: "drag" | "dragFor" | "scroll" | "key" | "snapshot"; args: unknown[] };

/** Answers one Target: the points it is seen at, or none. */
export type Sees = (target: Target, op: "look" | "waitFor") => Point[];

const sightingsOf = (points: Point[]): Sighting[] =>
  points.map((point) => ({ point, score: 1 }));

export const createFakeGame = (sees: Sees = () => []) => {
  const calls: FakeCall[] = [];

  const answer = (
    op: "look" | "waitFor",
    target: Target | Targets,
    options: unknown
  ) => {
    if (isTarget(target)) {
      calls.push({ op, targets: { target }, options });
      return sightingsOf(sees(target, op));
    }
    calls.push({ op, targets: target, options });
    return Object.fromEntries(
      Object.entries(target).map(([name, t]) => [
        name,
        sightingsOf(sees(t, op)),
      ])
    );
  };

  const game: Game = {
    look: (async (target: Target | Targets, options?: unknown) =>
      answer("look", target, options)) as Game["look"],
    waitFor: (async (target: Target | Targets, options?: unknown) =>
      answer("waitFor", target, options)) as Game["waitFor"],
    classify: async (request) => {
      calls.push({ op: "classify", request });
      return request.regions.map(() => ({
        match: null,
        score: 0,
        nonZeroPixels: 0,
      }));
    },
    click: async (point, options) => {
      calls.push({ op: "click", point, options });
    },
    clickAll: async (points, options) => {
      calls.push({ op: "clickAll", points, options });
    },
    clickWhenSeen: async (target, options) => {
      calls.push({ op: "clickWhenSeen", target, options });
      const first = sightingsOf(sees(target, "waitFor"))[0];
      return first ?? null;
    },
    drag: async (...args) => {
      calls.push({ op: "drag", args });
    },
    dragFor: async (...args) => {
      calls.push({ op: "dragFor", args });
    },
    scroll: async (...args) => {
      calls.push({ op: "scroll", args });
    },
    key: async (...args) => {
      calls.push({ op: "key", args });
    },
    snapshot: async (...args) => {
      calls.push({ op: "snapshot", args });
      return { path: "C:\\frames\\snapshot.png" };
    },
  };

  /** The ops called, in order, for compact sequence assertions. */
  const ops = () => calls.map((c) => c.op);

  return { game, calls, ops };
};
