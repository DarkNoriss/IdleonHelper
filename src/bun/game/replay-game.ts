// Replay Game adapter (#195): answers looks from a Recording and records the
// input a Script sends, so a Script runs under `bun test` with no Game window
// and no backend. It never re-runs matching (decision 5 on #191).

import type { CancellationToken } from "../utils/cancellation-token";
import {
  type Classification,
  type Game,
  isTarget,
  type Sighting,
  type Snapshot,
  type Target,
  type Targets,
} from "./game";
import type { GameAdapter } from "./game-run";
import type { RecordedInput, RecordedLook, Recording } from "./recording";

export type Replay = {
  game: Game;
  /** The input the Script sent, in order, as RecordedInput. */
  readonly input: RecordedInput[];
  /** The current step's index; it moves on after each input. */
  step: () => number;
  /** The current step's Frame path, as written in the Recording. */
  frame: () => string | undefined;
};

export type ReplayOptions = {
  /** The Run's token; a cancelled Run's Game calls throw. */
  token?: CancellationToken;
};

type LookKey = { op: RecordedLook["op"] } & Record<string, unknown>;

/** JSON with sorted keys and no undefined fields: Targets compare as data. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0
          )
        )
      : v
  );

/** The fields that identify a look, without its answer. */
const keyOf = (look: RecordedLook): LookKey => {
  switch (look.op) {
    case "classify":
      return { op: look.op, request: look.request };
    case "snapshot":
      return { op: look.op, matcher: look.matcher };
    default:
      return "target" in look
        ? { op: look.op, target: look.target }
        : { op: look.op, targets: look.targets };
  }
};

/** Drops undefined options so recorded input reads like the call. */
const withOptions = <I extends RecordedInput>(
  input: I,
  options: object | undefined
): I => (options === undefined ? input : { ...input, options });

/**
 * Builds a replay Game over a Recording. Looks are matched by op and Target
 * (as data) on the current step only; a look the step never recorded throws,
 * naming the step and the Target. Each input is kept and moves to the next
 * step; the input is not checked against the Recording (assert on `input`).
 */
export const createReplayGame = (
  recording: Recording,
  options: ReplayOptions = {}
): Replay => {
  const input: RecordedInput[] = [];
  let step = 0;
  /** How many times each look has been answered on the current step. */
  let answered = new Map<string, number>();

  const checkCancelled = () => options.token?.throwIfCancelled();

  const answer = <L extends RecordedLook>(key: LookKey): L => {
    checkCancelled();
    const wanted = canonical(key);
    const matches = (recording.steps[step]?.looks ?? []).filter(
      (look) => canonical(keyOf(look)) === wanted
    );
    if (matches.length === 0) {
      const { op, ...rest } = key;
      const beyond =
        step >= recording.steps.length
          ? ` (the Recording has ${recording.steps.length} steps)`
          : "";
      throw new Error(
        `Replay: step ${step} has no recorded ${op} for ${canonical(rest)}${beyond}`
      );
    }
    const times = answered.get(wanted) ?? 0;
    answered.set(wanted, times + 1);
    return matches[Math.min(times, matches.length - 1)] as L;
  };

  const send = async (sent: RecordedInput): Promise<void> => {
    checkCancelled();
    input.push(sent);
    step += 1;
    answered = new Map();
  };

  type SightingsLook = Extract<RecordedLook, { sightings: unknown }>;
  const lookAs = (op: "look" | "waitFor") =>
    (async (target: Target | Targets) =>
      answer<SightingsLook>(
        isTarget(target) ? { op, target } : { op, targets: target }
      ).sightings) as Game["look"];

  const waitFor = lookAs("waitFor");

  const game: Game = {
    look: lookAs("look"),
    waitFor,
    classify: async (request): Promise<Classification[]> =>
      answer<Extract<RecordedLook, { op: "classify" }>>({
        op: "classify",
        request,
      }).result,
    click: (point, clickOptions) =>
      send(withOptions({ op: "click", point }, clickOptions)),
    clickAll: (points, clickOptions) =>
      send(withOptions({ op: "clickAll", points }, clickOptions)),
    clickWhenSeen: async (target, seenOptions): Promise<Sighting | null> => {
      const [first] = await waitFor(target);
      if (first === undefined) {
        return null;
      }
      await send(
        withOptions({ op: "click", point: first.point }, seenOptions?.click)
      );
      return first;
    },
    drag: (start, end, dragOptions) =>
      send(withOptions({ op: "drag", start, end }, dragOptions)),
    dragFor: (start, end, durationMs, dragOptions) =>
      send(withOptions({ op: "dragFor", start, end, durationMs }, dragOptions)),
    scroll: (point, delta, scrollOptions) =>
      send(withOptions({ op: "scroll", point, delta }, scrollOptions)),
    key: (key, keyOptions) => send(withOptions({ op: "key", key }, keyOptions)),
    snapshot: async (snapshotOptions): Promise<Snapshot> => ({
      path: answer<Extract<RecordedLook, { op: "snapshot" }>>({
        op: "snapshot",
        matcher: snapshotOptions?.matcher,
      }).path,
    }),
  };

  return {
    game,
    input,
    step: () => step,
    frame: () => recording.steps[step]?.frame,
  };
};

/**
 * A GameAdapter over one Recording, for code that opens Runs with
 * `openGameRun`. Every Run replays the Recording from its first step; the
 * Replay of the latest Run is `latest()`.
 */
export const createReplayAdapter = (
  recording: Recording
): GameAdapter & { latest: () => Replay | undefined } => {
  let latest: Replay | undefined;
  return {
    create: ({ token }) => {
      latest = createReplayGame(recording, { token });
      return latest.game;
    },
    cancel: () => {},
    latest: () => latest,
  };
};
