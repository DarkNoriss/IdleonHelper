/**
 * What the player reads in the Queue dock after the game froze (#480). The
 * main process sends the facts; the view words them. Kept in memory only,
 * until the player closes it.
 */
export type FreezeNotice = {
  readonly id: string;
  /** A Queue item whose Script does not start over: it left the Queue. */
  readonly kind: "ended";
  readonly scriptName: string;
  /** Since when the picture stood still; epoch ms. */
  readonly frozeAt: number;
  /** What the Script itself says about being cut off: one full sentence. */
  readonly note?: string;
};

/** Why a Freeze check could prove nothing (#459). */
export type NoProofCause =
  /** The Local save is missing or cannot be read. */
  | "local-save"
  /** No character was in play since this start of the game. */
  | "no-character"
  /** The game shows its main menu, where the Heartbeat always stands still. */
  | "main-menu";

/**
 * Why the Queue is blocked, with the facts its words need. A cause that comes
 * later (a failed step of the restart, another character in play) is one more
 * kind here, with its own facts.
 */
export type BlockReason =
  /** The game is a Frozen game; since when its picture stands still, epoch ms. */
  | { readonly kind: "frozen"; readonly since: number }
  /** The Freeze check ended without proof: the game may be frozen. */
  | { readonly kind: "no-proof"; readonly because: NoProofCause };

/** What the player can press on a Blocked Queue; the main process says which. */
export type BlockButton = "look-now";

/** No Run starts and no Queue item is lost until a character is in play. */
export type BlockedQueue = {
  readonly kind: "blocked";
  readonly reason: BlockReason;
  /** When the app looks at the game next, epoch ms; null while it looks. */
  readonly nextLookAt: number | null;
  readonly buttons: readonly BlockButton[];
};

/** The Freeze check: the Run that is going waits, and the app watches the game. */
export type CheckingGame = {
  readonly kind: "checking";
  /** Since when the picture stands still; epoch ms. */
  readonly since: number;
  /** How long both signs have to stand still for a proof. */
  readonly limitMs: number;
};

/** What the app is doing about a frozen game; one thing at a time. */
export type FreezeActivity = CheckingGame | BlockedQueue;

/** The app's one state about a frozen game, published beside the Queue. */
export type FreezeState = {
  /** Null while all is well. */
  readonly activity: FreezeActivity | null;
  /** The newest first, `MAX_NOTICES` at most. */
  readonly notices: readonly FreezeNotice[];
};

export const MAX_NOTICES = 5;
