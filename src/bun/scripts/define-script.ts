import type { Game } from "../game/game";
import type { CleanupGame } from "../game/game-run";
import type { RunSave } from "../save/run-save";
import type { CancellationToken } from "../utils/cancellation-token";

/** Work that must happen however a Run ends, e.g. turning MOVE mode off. */
export type ExitCleanup = (game: CleanupGame) => Promise<void>;

/**
 * Registers an exit cleanup; returns its removal. Cleanups still registered
 * when the Run ends (done, cancelled or failed) run on a Game that ignores
 * the Run's cancellation.
 */
export type OnExit = (cleanup: ExitCleanup) => () => void;

/** An `onExit` that keeps nothing, for contexts built in tests. */
export const noExit: OnExit = () => () => {};

export type ScriptContext<TArgs extends unknown[] = []> = {
  token: CancellationToken;
  /** The Run's Game; its calls are bound to the Run and take no token. */
  game: Game;
  /**
   * The latest Save the view sent (ADR 0007) and a wait for a newer one,
   * bound to the Run. A Script that needs the Save and finds none logs why
   * and stops.
   */
  save: RunSave;
  args: TArgs;
  onExit: OnExit;
};

export type ScriptRecurringConfig<TArgs extends unknown[]> = {
  intervalFromArgs: (args: TArgs) => number;
};

/**
 * What a Run returns to be run again: the Queue puts the same Queue item back
 * at `nextRunAt` (epoch ms) and runs other items in between (ADR 0012). A Run
 * that returns anything else runs once (or on its `recurring` interval).
 */
export type NextRun = { nextRunAt: number };

/** The next-run time a Run's result carries, if any. */
export const nextRunAtOf = (result: unknown): number | undefined => {
  if (typeof result !== "object" || result === null) {
    return undefined;
  }
  const at = (result as Partial<NextRun>).nextRunAt;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
};

/** What a Script says about a Run cut off because the game froze (#457). */
type CutOffRules<TArgs extends unknown[]> = {
  /**
   * Whether the Queue item starts over: only when, with these args, the Script
   * sees what is left to do or does no harm by repeating itself. Without it
   * the item ends and the player is told.
   */
  startsOver?: (args: TArgs) => boolean;
  /** One sentence the notice adds when the item ends. */
  cutOffNote?: string;
  /** Clears what the Run published; called once the cut-off Run has ended. */
  onCutOff?: (args: TArgs) => void;
};

/** `startsOver` of a Script that is safe to repeat with any args. */
export const always = (): boolean => true;

export type ScriptConfig<TArgs extends unknown[] = [], TResult = void> = {
  id: string;
  name: string;
  recurring?: ScriptRecurringConfig<TArgs>;
  run: (context: ScriptContext<TArgs>) => Promise<TResult>;
} & CutOffRules<TArgs>;

export type ScriptDescriptor = {
  id: string;
  name: string;
  recurring: boolean;
  intervalFromArgs?: (args: unknown[]) => number;
  run: (context: ScriptContext<unknown[]>) => Promise<unknown>;
} & CutOffRules<unknown[]>;

export const defineScript = <TArgs extends unknown[] = [], TResult = void>(
  config: ScriptConfig<TArgs, TResult>
): ScriptDescriptor => ({
  id: config.id,
  name: config.name,
  startsOver: (args) => config.startsOver?.(args as TArgs) ?? false,
  cutOffNote: config.cutOffNote,
  onCutOff: (args) => config.onCutOff?.(args as TArgs),
  recurring: Boolean(config.recurring),
  intervalFromArgs: config.recurring
    ? (args) => config.recurring!.intervalFromArgs(args as TArgs)
    : undefined,
  run: (context) =>
    config.run({
      token: context.token,
      game: context.game,
      save: context.save,
      args: context.args as TArgs,
      onExit: context.onExit,
    }),
});
