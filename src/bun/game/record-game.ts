// Record mode (#196): wraps a Run's Game so the Run writes a Recording folder
// the replay adapter (replay-game.ts) loads as is. Every look asks the Game to
// save the Frame it answered on (`saveFrameTo`) into the folder's `frames/`,
// and the manifest is rewritten after each call, so a Run that fails or is
// cancelled still leaves a Recording of what it did up to then. A Game that
// is not wrapped never sends `saveFrameTo`, so a normal Run saves no Frame.

import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { RunSave } from "../save/run-save";
import type { SaveSnapshot } from "../save/save-holder";
import type { Game, Sighting, Target, Targets } from "./game";
import { isTarget, perTarget } from "./game";
import {
  type RecordedInput,
  type RecordedLook,
  type RecordedSave,
  type RecordedSaveAnswer,
  type RecordedSaveRead,
  RECORDING_MANIFEST,
  RECORDING_VERSION,
  type Recording,
  type RecordingStep,
  withOptions,
} from "./recording";

export type Recorder = {
  /** The Game to hand the Script: the wrapped Game, recording every call. */
  game: Game;
  /** The Save to hand the Script, recording every read; when one was given. */
  save?: RunSave;
  /** The Recording folder, absolute. */
  folder: string;
  /** The Recording so far. */
  recording: () => Recording;
  /** Resolves once the manifest on disk holds every call made so far. */
  saved: () => Promise<void>;
};

const FRAMES = "frames";
const SAVES = "saves";

/** A copy that later changes to the caller's object cannot reach. */
const copy = <T>(value: T): T => structuredClone(value);

/**
 * Wraps `inner` so each call it answers is written to a Recording in
 * `folder` (created if missing). A call that throws is not recorded. With
 * `innerSave`, each Save read is recorded too, each distinct Save once as
 * `saves/<n>.json`. With `resolveTarget`, each look also keeps the Targets
 * as the Game searched for them (`searched`), so an agent can repeat the
 * search on the look's Frame.
 */
export const recordGame = (
  inner: Game,
  folder: string,
  innerSave?: RunSave,
  resolveTarget?: (target: Target) => Target
): Recorder => {
  const root = resolve(folder);
  const steps: RecordingStep[] = [{ looks: [] }];
  const saves: RecordedSave[] = [];
  /** The file each Save was written to, by the snapshot it came as. */
  const saveFiles = new Map<SaveSnapshot, string>();
  let frames = 0;
  let writes: Promise<void> = Promise.resolve();
  let writeError: unknown = null;

  const recording = (): Recording => ({
    version: RECORDING_VERSION,
    // A step nothing happened on yet (after the last input) is left out.
    steps: steps.filter(
      (step) => step.looks.length > 0 || step.input !== undefined
    ),
    ...(saves.length === 0 ? {} : { saves: copy(saves) }),
  });

  const write = async (): Promise<void> => {
    await mkdir(root, { recursive: true });
    await writeFile(
      join(root, RECORDING_MANIFEST),
      `${JSON.stringify(recording(), null, 2)}\n`
    );
  };

  /** Queues a manifest write behind the last, so writes never overlap. */
  const save = (): void => {
    writes = writes.then(write).catch((error: unknown) => {
      writeError = error;
    });
  };

  /** The next Frame's path, relative to the folder, and absolute. */
  const nextFrame = (suffix = ""): { relative: string; absolute: string } => {
    const relative = `${FRAMES}/${String(frames++).padStart(3, "0")}${suffix}.png`;
    return { relative, absolute: join(root, relative) };
  };

  /**
   * Runs a look with a Frame path, then records it on the step that was
   * showing when it started. The Frame is kept only if the Game wrote it,
   * and copied to `keepAt` too when the caller asked for it there.
   */
  const looked = async <R>(
    call: (saveFrameTo: string) => Promise<R>,
    record: (result: R) => RecordedLook,
    keepAt?: string
  ): Promise<R> => {
    const step = steps[steps.length - 1]!;
    const frame = nextFrame();
    const result = await call(frame.absolute);
    const written = existsSync(frame.absolute) ? frame.relative : undefined;
    if (written !== undefined && keepAt !== undefined) {
      await mkdir(dirname(keepAt), { recursive: true });
      await copyFile(frame.absolute, keepAt);
    }
    step.frame ??= written;
    step.looks.push({
      ...record(result),
      ...(written === undefined ? {} : { frame: written }),
    });
    save();
    return result;
  };

  /** What a look searched for, in the Target's form; nothing without a resolver. */
  const searched = (
    target: Target | Targets
  ): { searched?: Target | Targets } =>
    resolveTarget === undefined
      ? {}
      : {
          searched: copy(
            perTarget(target, (t) => resolveTarget(t)) as Target | Targets
          ),
        };

  /** Records one Save read, writing the Save's file the first time. */
  const readSave = (
    read: RecordedSaveRead,
    snapshot: SaveSnapshot | null
  ): SaveSnapshot | null => {
    let answer: RecordedSaveAnswer | null = null;
    if (snapshot !== null) {
      let file = saveFiles.get(snapshot);
      if (file === undefined) {
        file = `${SAVES}/${String(saveFiles.size).padStart(3, "0")}.json`;
        saveFiles.set(snapshot, file);
        const absolute = join(root, file);
        const json = JSON.stringify(snapshot.save);
        const writeSave = async (): Promise<void> => {
          await mkdir(join(root, SAVES), { recursive: true });
          await writeFile(absolute, json);
        };
        writes = writes.then(writeSave).catch((error: unknown) => {
          writeError = error;
        });
      }
      const { lastUpdated, receivedAt, fromCache } = snapshot;
      answer = { file, lastUpdated, receivedAt, fromCache };
    }
    saves.push({ ...read, answer });
    save();
    return snapshot;
  };

  const recordedSave: RunSave | undefined =
    innerSave === undefined
      ? undefined
      : {
          latest: () => readSave({ op: "latest" }, innerSave.latest()),
          waitForNewer: async (after, options) =>
            readSave(
              { op: "waitForNewer", after, timeoutMs: options.timeoutMs },
              await innerSave.waitForNewer(after, options)
            ),
        };

  /** Records an input once the Game sent it; the next step begins. */
  const sent = async (
    input: RecordedInput,
    call: () => Promise<void>
  ): Promise<void> => {
    await call();
    steps[steps.length - 1]!.input = copy(input);
    steps.push({ looks: [] });
    save();
  };

  const lookAs =
    (op: "look" | "waitFor") =>
    (target: Target | Targets, options?: { saveFrameTo?: string }) =>
      looked(
        (saveFrameTo) =>
          (inner[op] as (t: Target | Targets, o: object) => Promise<unknown>)(
            target,
            { ...options, saveFrameTo }
          ),
        (sightings): RecordedLook =>
          isTarget(target)
            ? {
                op,
                target: copy(target),
                ...(searched(target) as { searched?: Target }),
                sightings: copy(sightings as Sighting[]),
              }
            : {
                op,
                targets: copy(target),
                ...(searched(target) as { searched?: Targets }),
                sightings: copy(sightings as Record<string, Sighting[]>),
              },
        options?.saveFrameTo
      );

  const game: Game = {
    look: lookAs("look") as Game["look"],
    waitFor: lookAs("waitFor") as Game["waitFor"],

    classify: (request, options) =>
      looked(
        (saveFrameTo) => inner.classify(request, { ...options, saveFrameTo }),
        (result) => ({
          op: "classify",
          request: copy(request),
          result: copy(result),
        }),
        options?.saveFrameTo
      ),

    readSlots: (request, options) =>
      looked(
        (saveFrameTo) => inner.readSlots(request, { ...options, saveFrameTo }),
        (result) => ({
          op: "readSlots",
          request: copy(request),
          result: copy(result),
        }),
        options?.saveFrameTo
      ),

    readText: (request, options) =>
      looked(
        (saveFrameTo) => inner.readText(request, { ...options, saveFrameTo }),
        (result) => ({
          op: "readText",
          request: copy(request),
          result: copy(result),
        }),
        options?.saveFrameTo
      ),

    readTexts: (request, options) =>
      looked(
        (saveFrameTo) => inner.readTexts(request, { ...options, saveFrameTo }),
        (result) => ({
          op: "readTexts",
          request: copy(request),
          result: copy(result),
        }),
        options?.saveFrameTo
      ),

    // Recorded as the replay adapter reads it: a `waitFor` look, then a
    // `click` input when something was seen.
    clickWhenSeen: async (target, options) => {
      const step = steps[steps.length - 1]!;
      const sighting = await looked(
        (saveFrameTo) =>
          inner.clickWhenSeen(target, { ...options, saveFrameTo }),
        (seen): RecordedLook => ({
          op: "waitFor",
          target: copy(target),
          ...(searched(target) as { searched?: Target }),
          sightings: seen === null ? [] : [copy(seen)],
        }),
        options?.saveFrameTo
      );
      if (sighting !== null) {
        step.input = withOptions(
          { op: "click", point: copy(sighting.point) },
          copy(options?.click)
        );
        steps.push({ looks: [] });
        save();
      }
      return sighting;
    },

    snapshot: async (options) => {
      const snapshot = await inner.snapshot(options);
      const step = steps[steps.length - 1]!;
      // Keep a copy beside the Frames, so the Recording carries its snapshots.
      const frame = nextFrame("-snapshot");
      let path = snapshot.path;
      try {
        await mkdir(join(root, FRAMES), { recursive: true });
        await copyFile(snapshot.path, frame.absolute);
        path = frame.relative;
      } catch {
        // Not on disk where the Game said (a fake Game): keep its path.
      }
      step.looks.push(
        options?.matcher === undefined
          ? { op: "snapshot", path }
          : { op: "snapshot", matcher: copy(options.matcher), path }
      );
      save();
      return snapshot;
    },

    // No Frame: the check takes none.
    sessionLocked: async () => {
      const locked = await inner.sessionLocked();
      steps[steps.length - 1]!.looks.push({ op: "sessionLocked", locked });
      save();
      return locked;
    },

    click: (point, options) =>
      sent(withOptions({ op: "click", point }, options), () =>
        inner.click(point, options)
      ),
    clickAll: (points, options) =>
      sent(withOptions({ op: "clickAll", points }, options), () =>
        inner.clickAll(points, options)
      ),
    drag: (start, end, options) =>
      sent(withOptions({ op: "drag", start, end }, options), () =>
        inner.drag(start, end, options)
      ),
    dragFor: (start, end, durationMs, options) =>
      sent(
        withOptions({ op: "dragFor", start, end, durationMs }, options),
        () => inner.dragFor(start, end, durationMs, options)
      ),
    scroll: (point, delta, options) =>
      sent(withOptions({ op: "scroll", point, delta }, options), () =>
        inner.scroll(point, delta, options)
      ),
    hover: (point) => sent({ op: "hover", point }, () => inner.hover(point)),
    key: (key, options) =>
      sent(withOptions({ op: "key", key }, options), () =>
        inner.key(key, options)
      ),
  };

  save();

  return {
    game,
    ...(recordedSave === undefined ? {} : { save: recordedSave }),
    folder: root,
    recording,
    saved: async () => {
      await writes;
      if (writeError !== null) {
        throw writeError;
      }
    },
  };
};
