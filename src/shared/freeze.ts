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

/** The app's one state about a frozen game, published beside the Queue. */
export type FreezeState = {
  /** The newest first, `MAX_NOTICES` at most. */
  readonly notices: readonly FreezeNotice[];
};

export const MAX_NOTICES = 5;
