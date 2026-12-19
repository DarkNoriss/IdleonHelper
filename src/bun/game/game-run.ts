import { bindSave, noSave, type RunSave } from "../save/run-save";
import type { SaveSource } from "../save/save-holder";
import {
  type CancellationToken,
  createCancellationToken,
} from "../utils/cancellation-token";
import type { Game, Target } from "./game";
import { recordGame } from "./record-game";

/** What the Game is bound to: the Run's id and cancellation. */
export type RunBinding = { runId: string; token: CancellationToken };

/** Builds Games for one transport; each adapter (live, replay) provides one. */
export type GameAdapter = {
  create: (run: RunBinding) => Game;
  /** Stops the backend work of one Run. */
  cancel: (runId: string) => void;
  /**
   * Where the Run's Save comes from, called after `create` for the same Run.
   * The Save is not part of the Game seam (ADR 0007); without it a Run has
   * no Save.
   */
  save?: (run: RunBinding) => SaveSource;
  /**
   * A Target as this adapter searches for it (image resolved, defaults filled
   * in); a recorded Run keeps it beside each look (#230).
   */
  resolveTarget?: (target: Target) => Target;
};

/** A Run's Game together with the handle to cancel the Run. */
export type GameRun = RunBinding & {
  game: Game;
  /** The Run's Save (`ctx.save`), bound to its token. */
  save: RunSave;
  cancel: () => void;
  /** The Recording folder when the Run is recorded (#196). */
  recording?: string;
  /** Resolves once the Recording on disk is up to date; at once if not recording. */
  saved: () => Promise<void>;
};

export type GameRunOptions = {
  /**
   * Record the Run into this folder: each look's Frame as a PNG, its
   * Sightings, the input sent and the Saves read, in the format the replay
   * adapter reads.
   */
  recordTo?: string;
};

/**
 * Opens a Game for a Run. The queue engine passes the Queue item's id as the
 * Run id and gets a fresh token; an ad-hoc Run (dev command server, authoring
 * bench) passes nothing and gets a fresh id and token.
 */
export const openGameRun = (
  adapter: GameAdapter,
  run: Partial<RunBinding> = {},
  options: GameRunOptions = {}
): GameRun => {
  const runId = run.runId ?? crypto.randomUUID();
  const token = run.token ?? createCancellationToken();
  const game = adapter.create({ runId, token });
  const save = bindSave(adapter.save?.({ runId, token }) ?? noSave, token);
  const recorder =
    options.recordTo === undefined
      ? undefined
      : recordGame(game, options.recordTo, save, adapter.resolveTarget);
  return {
    runId,
    token,
    game: recorder?.game ?? game,
    save: recorder?.save ?? save,
    cancel: () => {
      token.cancel();
      adapter.cancel(runId);
    },
    ...(recorder === undefined ? {} : { recording: recorder.folder }),
    saved: recorder?.saved ?? (async () => {}),
  };
};
