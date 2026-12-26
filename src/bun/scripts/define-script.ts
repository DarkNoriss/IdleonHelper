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
  /**
   * The jobs this one Run was asked for (#671), as the Script names them; all
   * of them when it is not set. They are not a part of the item's `args`. A
   * Script that does not read this does all of its jobs.
   */
  jobs?: readonly string[];
  /**
   * What the Queue has before this item's own next Run, were that to come at
   * `at` (epoch ms): another item's turn, or the Daily plan (#758, ADR 0116).
   * Null when that Run is the next. Not set for an ad-hoc Run, which has none.
   * It is what the Queue knows now: an item can still be put in before then.
   */
  beforeNextRun?: ((at: number) => string | null) | undefined;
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

/**
 * How the work of an Auto's Run really ended (ADR 0093). "Completed" does not
 * say it: an Auto catches its own failures and comes back.
 */
export type WorkEnd =
  | {
      kind: "done";
      /** One line on what was done or left, for the player to read. Display
       *  only: nothing may read it to decide anything. */
      text?: string;
    }
  /** Nothing was due by a Save that tells. */
  | { kind: "nothingDue"; why: string }
  /** Something went wrong, or could not be told for want of a Save. */
  | {
      kind: "failed";
      why: string;
      /** Whether another try today is safe, and can do more than this one. */
      mayTryAgain: boolean;
    }
  /** Another Auto has the character off its map, so this work was not begun,
   *  and nothing went wrong: the next Run looks again (ADR 0116). Minehead can
   *  have finished a game that stood before it found that out; the next Save
   *  shows it. */
  | { kind: "away"; why: string }
  /** This Run is over and the work is not: the next Run goes on with it. */
  | { kind: "moreToday"; why: string };

/** What each Run of an Auto returns, unless it was stopped. */
export type AutoResult = NextRun & {
  work: WorkEnd;
  /** The only jobs that `work` is about: when the Auto itself came back for
   *  some alone, or left the others to another Queue item. */
  jobs?: readonly string[];
};

/** The next-run time a Run's result carries, if any. */
export const nextRunAtOf = (result: unknown): number | undefined => {
  if (typeof result !== "object" || result === null) {
    return undefined;
  }
  const at = (result as Partial<NextRun>).nextRunAt;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
};

/** The Run whose outcome a Script hears of. */
export type EndedRun = {
  /** Its Queue item, or the ad-hoc Run itself. */
  itemId: string;
};

export type CutOffRun = EndedRun & {
  /** Whether its Queue item runs again: not when the player stopped it
   *  meanwhile, and never for an ad-hoc Run. */
  startsOver: boolean;
};

/** Who is in play after a block of the Queue: the character the game froze
 *  with, another one the player goes on with, or nobody could compare. */
export type CharacterBack = "same" | "other" | "unknown";

/** What a Script says about a Run cut off because the game froze, and about
 *  what it keeps across Runs once the game is back (#457). */
type CutOffRules<TArgs extends unknown[], TResult> = {
  /**
   * Whether the Queue item starts over: only when, with these args, the Script
   * sees what is left to do or does no harm by repeating itself. Without it
   * the item ends and the player is told.
   */
  startsOver?: (args: TArgs) => boolean;
  /** One sentence the notice adds when the item ends. */
  cutOffNote?: string;
  /** Clears what the Run published; called once the cut-off Run has ended. */
  onCutOff?: (args: TArgs, run: CutOffRun) => void;
  /**
   * Keeps what the Run returned; called once it is certain that the Run was
   * not cut off. A Run can return in spite of the cut, or before the Freeze
   * check that cuts it off is over, so it keeps nothing itself.
   */
  onCompleted?: (result: TResult, run: EndedRun) => void;
  /**
   * Another start of the game is in play than the one that froze: forgets what
   * the Script saw or did in the game, and keeps its plans. Every Script is
   * told, before the next Run, whoever restarted the game.
   */
  onGameRestarted?: () => void;
  /** A character is in play again after the Queue was blocked, restarted game
   *  or not; called after `onGameRestarted`. */
  onCharacterBack?: (character: CharacterBack) => void;
};

/** `startsOver` of a Script that is safe to repeat with any args. */
export const always = (): boolean => true;

/** `isAuto` of a Script whose first arg is its mode, one of them `auto`. */
export const isAutoMode = ([mode]: readonly unknown[]): boolean =>
  mode === "auto";

export type ScriptConfig<TArgs extends unknown[] = [], TResult = void> = {
  id: string;
  name: string;
  recurring?: ScriptRecurringConfig<TArgs>;
  /** Whether a Queue item with these args is the Script's Auto: an app start
   *  brings it back (#673, ADR 0091). Without it no item is. */
  isAuto?: (args: TArgs) => boolean;
  run: (context: ScriptContext<TArgs>) => Promise<TResult>;
} & CutOffRules<TArgs, TResult>;

export type ScriptDescriptor = {
  id: string;
  name: string;
  recurring: boolean;
  intervalFromArgs?: (args: unknown[]) => number;
  isAuto?: (args: unknown[]) => boolean;
  run: (context: ScriptContext<unknown[]>) => Promise<unknown>;
} & CutOffRules<unknown[], unknown>;

export const defineScript = <TArgs extends unknown[] = [], TResult = void>(
  config: ScriptConfig<TArgs, TResult>
): ScriptDescriptor => ({
  id: config.id,
  name: config.name,
  startsOver: (args) => config.startsOver?.(args as TArgs) ?? false,
  cutOffNote: config.cutOffNote,
  onCutOff: (args, run) => config.onCutOff?.(args as TArgs, run),
  onCompleted: (result, run) => config.onCompleted?.(result as TResult, run),
  onGameRestarted: config.onGameRestarted,
  onCharacterBack: config.onCharacterBack,
  recurring: Boolean(config.recurring),
  isAuto: (args) => config.isAuto?.(args as TArgs) ?? false,
  intervalFromArgs: config.recurring
    ? (args) => config.recurring!.intervalFromArgs(args as TArgs)
    : undefined,
  run: (context) =>
    config.run({
      token: context.token,
      game: context.game,
      save: context.save,
      args: context.args as TArgs,
      jobs: context.jobs,
      beforeNextRun: context.beforeNextRun,
      onExit: context.onExit,
    }),
});
