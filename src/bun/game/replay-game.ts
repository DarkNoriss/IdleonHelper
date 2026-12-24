// Replay Game adapter (#195): answers looks from a Recording and records the
// input a Script sends, so a Script runs under `bun test` with no Game window
// and no backend. It never re-runs matching (decision 5 on #191).

import { readFileSync } from "node:fs";
import type { RawJson } from "../../types/raw-json";
import type { SaveSnapshot, SaveSource } from "../save/save-holder";
import type { CancellationToken } from "../utils/cancellation-token";
import {
  type Classification,
  type Game,
  type ReadTextRequest,
  isTarget,
  type Sighting,
  type SlotsRead,
  type Snapshot,
  type Target,
  type Targets,
  type TextRead,
  type TextsRead,
} from "./game";
import type { CleanupGame, GameAdapter } from "./game-run";
import {
  type RecordedInput,
  type RecordedLook,
  type RecordedSave,
  type Recording,
  withOptions,
} from "./recording";

export type Replay = {
  game: Game;
  /**
   * The Save the Run read, served back read by read in the recorded order
   * (waits do not wait). Past the last recorded read of an op, `latest`
   * repeats its last answer and `waitForNewer` times out (null).
   */
  save: SaveSource;
  /**
   * The Run's cleanup Game: the same Recording and input list, but it
   * answers after the Run is cancelled.
   */
  cleanup: CleanupGame;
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
    case "readSlots":
    case "readText":
    case "readTexts":
      return { op: look.op, request: look.request };
    case "snapshot":
      return { op: look.op, matcher: look.matcher };
    case "sessionLocked":
      return { op: look.op };
    default:
      return "target" in look
        ? { op: look.op, target: look.target }
        : { op: look.op, targets: look.targets };
  }
};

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

  const answer = <L extends RecordedLook>(key: LookKey, check = true): L => {
    if (check) {
      checkCancelled();
    }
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

  const send = async (sent: RecordedInput, check = true): Promise<void> => {
    if (check) {
      checkCancelled();
    }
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

  /** The session check: unlocked when the step recorded none (older Recordings). */
  const sessionLocked = async (): Promise<boolean> => {
    checkCancelled();
    const recorded = (recording.steps[step]?.looks ?? []).some(
      (look) => look.op === "sessionLocked"
    );
    return recorded
      ? answer<Extract<RecordedLook, { op: "sessionLocked" }>>(
          { op: "sessionLocked" },
          false
        ).locked
      : false;
  };

  /**
   * A text read: the recorded answer, or, when the step recorded none for
   * this request (older Recordings, or a read of another line), no text at
   * all, so the Script falls back as on a read that does not read.
   */
  const readText = async (request: ReadTextRequest): Promise<TextRead> => {
    checkCancelled();
    const wanted = canonical({ op: "readText", request });
    const recorded = (recording.steps[step]?.looks ?? []).some(
      (look) => look.op === "readText" && canonical(keyOf(look)) === wanted
    );
    return recorded
      ? answer<Extract<RecordedLook, { op: "readText" }>>(
          { op: "readText", request },
          false
        ).result
      : { text: "", places: [] };
  };

  const game: Game = {
    look: lookAs("look"),
    waitFor,
    classify: async (request): Promise<Classification[]> =>
      answer<Extract<RecordedLook, { op: "classify" }>>({
        op: "classify",
        request,
      }).result,
    readSlots: async (request): Promise<SlotsRead> =>
      answer<Extract<RecordedLook, { op: "readSlots" }>>({
        op: "readSlots",
        request,
      }).result,
    readText: (request) => readText(request),
    readTexts: async (request): Promise<TextsRead> =>
      answer<Extract<RecordedLook, { op: "readTexts" }>>({
        op: "readTexts",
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
    hover: (point) => send({ op: "hover", point }),
    key: (key, keyOptions) => send(withOptions({ op: "key", key }, keyOptions)),
    snapshot: async (snapshotOptions): Promise<Snapshot> => ({
      path: answer<Extract<RecordedLook, { op: "snapshot" }>>({
        op: "snapshot",
        matcher: snapshotOptions?.matcher,
      }).path,
    }),
    sessionLocked: () => sessionLocked(),
  };

  const cleanup: CleanupGame = {
    click: (point, clickOptions) =>
      send(withOptions({ op: "click", point }, clickOptions), false),
    readSlots: async (request): Promise<SlotsRead> =>
      answer<Extract<RecordedLook, { op: "readSlots" }>>(
        { op: "readSlots", request },
        false
      ).result,
  };

  let saveRead = 0;
  /** Each Save file parsed once; each read keeps its own freshness. */
  const saveFiles = new Map<string, RawJson>();
  const snapshotOf = (read: RecordedSave): SaveSnapshot | null => {
    if (read.answer === null) {
      return null;
    }
    const { file, ...freshness } = read.answer;
    let save = saveFiles.get(file);
    if (save === undefined) {
      save = JSON.parse(readFileSync(file, "utf8")) as RawJson;
      saveFiles.set(file, save);
    }
    return { save, ...freshness };
  };
  const nextSave = (op: RecordedSave["op"]): SaveSnapshot | null => {
    checkCancelled();
    const reads = recording.saves ?? [];
    const read = reads[saveRead];
    if (read !== undefined) {
      saveRead += 1;
      return snapshotOf(read);
    }
    if (op === "waitForNewer") {
      return null;
    }
    const last = reads.findLast((r) => r.op === "latest");
    return last === undefined ? null : snapshotOf(last);
  };
  const save: SaveSource = {
    latest: () => nextSave("latest"),
    waitForNewer: async (_after, { token }) => {
      token.throwIfCancelled();
      return nextSave("waitForNewer");
    },
  };

  return {
    game,
    cleanup,
    save,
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
    save: () => latest!.save,
    cleanup: () => latest!.cleanup,
    latest: () => latest,
  };
};
