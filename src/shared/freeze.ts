/**
 * What the player reads in the Queue dock after the game froze (#480). The
 * main process sends the facts; the view words them. Kept in memory only,
 * until the player closes it.
 */
export type FreezeNotice = { readonly id: string } & NewFreezeNotice;

export type NewFreezeNotice =
  /** A Queue item whose Script does not start over: it left the Queue. */
  | {
      readonly kind: "ended";
      readonly scriptName: string;
      /** Since when the picture stood still; epoch ms. */
      readonly frozeAt: number;
      /** What the Script itself says about being cut off: one full sentence. */
      readonly note?: string;
    }
  /** The app restarted the game and the character is in play again. */
  | {
      readonly kind: "restarted";
      /** When the restart began; epoch ms. */
      readonly at: number;
      readonly tookMs: number;
      /** From the last save before the freeze to the freeze. */
      readonly lostMs: number;
    }
  /** A Game restart was ended after the app had closed the game. */
  | { readonly kind: "stays-closed"; readonly at: number };

/** Why a Freeze check could prove nothing (#459). */
export type NoProofCause =
  /** The Local save is missing or cannot be read. */
  | "local-save"
  /** No character was in play since this start of the game. */
  | "no-character"
  /** The game shows its main menu, where the Heartbeat always stands still. */
  | "main-menu";

/** The steps of a Game restart, in their order. */
export const RESTART_STEPS = [
  "closing",
  "starting",
  "picking",
  "in-play",
] as const;

export type RestartStep = (typeof RESTART_STEPS)[number];

/** Why a step of a Game restart failed (#460). */
export type RestartFailure =
  /** Steam is not there to start the game again, so it was not closed. */
  | "steam-missing"
  /** The game runs with more rights than the app. */
  | "no-rights"
  /** It was forced and is still there. */
  | "not-closed"
  /** The picture changed just before the close, and no character is in play. */
  | "other-frame"
  /** Its window shows no picture, so the app cannot be sure which game it is. */
  | "no-picture"
  /** Steam started nothing: it may be asking something. */
  | "no-process"
  | "no-window"
  /** A process of the game is there, without a window. */
  | "already-running"
  /** The main menu did not come: loading, a sign-in or no connection. */
  | "no-main-menu"
  /** No character could be picked on the main menu. */
  | "no-pick"
  /** Play was pressed and the main menu stayed. */
  | "play-dead"
  /** The main menu was left and no character came in play. */
  | "not-in-play"
  /** Something else; the log says what. */
  | "unknown";

/** Why the Queue is blocked, with the facts its words need. */
export type BlockReason =
  /**
   * The game is a Frozen game; since when its picture stands still, epoch ms.
   * `canRestart`: turning "restart a frozen game" on restarts it. Not when the
   * character is not known, or no longer kept.
   */
  | {
      readonly kind: "frozen";
      readonly since: number;
      readonly canRestart: boolean;
    }
  /** A Game restart was ended before the character was in play. */
  | {
      readonly kind: "stopped";
      readonly game: "closed" | "started";
      /** Whether turning the switch on goes on with it. */
      readonly canRestart: boolean;
    }
  /** A step of the Game restart failed. */
  | {
      readonly kind: "step-failed";
      readonly step: RestartStep;
      readonly because: RestartFailure;
    }
  /**
   * It froze again soon after a Game restart, for the third time in a row or
   * more: the app waits before it restarts it once more (#457).
   */
  | {
      readonly kind: "frozen-again";
      readonly since: number;
      readonly times: number;
    }
  /** Every planned try failed, and how the last one did. */
  | {
      readonly kind: "tries-used";
      readonly tries: number;
      readonly step: RestartStep;
      readonly because: RestartFailure;
    }
  /** The app closed the game as often as it may in one Game restart. */
  | { readonly kind: "closes-used"; readonly closes: number }
  /** The main menu shows nobody with the name the game froze with. */
  | { readonly kind: "name-not-found"; readonly frozeWith: string | null }
  /** The frozen game is gone, or the player started another: it is his. */
  | { readonly kind: "left-to-player"; readonly frozeWith: string | null }
  /** The Freeze check ended without proof: the game may be frozen. */
  | { readonly kind: "no-proof"; readonly because: NoProofCause }
  /**
   * Another character is in play than the one the game froze with, or it is
   * not sure. `frozeWith` is that one's name as the Local save had it.
   */
  | { readonly kind: "other-character"; readonly frozeWith: string | null };

/** What the player can press on a Blocked Queue; the main process says which. */
export type BlockButton =
  /** Goes on with the Game restart now, from wherever the game stands. */
  | "try-now"
  | "look-now"
  /** Goes on with the character in play, whoever it is. */
  | "go-on";

/** No Run starts and no Queue item is lost until a character is in play. */
export type BlockedQueue = {
  readonly kind: "blocked";
  readonly reason: BlockReason;
  /** When the app looks at the game next, epoch ms; null while it looks. */
  readonly nextLookAt: number | null;
  /** When the app goes on with the Game restart by itself, epoch ms; null when
   *  it does not. */
  readonly nextTryAt: number | null;
  readonly buttons: readonly BlockButton[];
};

/** The Freeze check: the Run that is going waits, and the app watches the game. */
export type CheckingGame = {
  readonly kind: "checking";
  /** Since when the picture stands still; epoch ms. */
  readonly since: number;
  /** How long both signs have to stand still for a proof; longer when the
   *  count started again. */
  readonly limitMs: number;
};

/** A Game restart is under way. */
export type RestartingGame = {
  readonly kind: "restarting";
  readonly step: RestartStep;
  /** When it began; epoch ms. */
  readonly startedAt: number;
};

/** What the app is doing about a frozen game; one thing at a time. */
export type FreezeActivity = CheckingGame | RestartingGame | BlockedQueue;

/** The app's one state about a frozen game, published beside the Queue. */
export type FreezeState = {
  /** Null while all is well. */
  readonly activity: FreezeActivity | null;
  /**
   * "restart a frozen game". The main process alone holds it, so a view that
   * is loaded again shows what is true. Off at each start and never kept
   * (#482).
   */
  readonly isRestartOn: boolean;
  /** The newest first, `MAX_NOTICES` at most. */
  readonly notices: readonly FreezeNotice[];
};

export const MAX_NOTICES = 5;
