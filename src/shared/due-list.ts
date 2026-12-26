// The Due list as the main process publishes it (#674, ADR 0092): what there is
// to do in the game now, what not and why, and what comes due next.

export type DueState = "due" | "not due" | "not known";

/** When an entry comes due next, by our clock. */
export type NextDue = {
  at: number;
  what: string;
  /** It may well be sooner. */
  atMost: boolean;
};

export type DueEntry = {
  id: string;
  /** Due as often as the Save says, or once each Game day. */
  kind: "short" | "step";
  /** The Daily step whose work a short entry does a part of. */
  step: string | null;
  name: string;
  /** A page id. */
  page: string;
  /** What a Run for it may spend, in words. */
  spends: string;
  state: DueState;
  /** "Not due" is what a Run did or found, which the Save cannot show yet. */
  isByRun: boolean;
  /** What of it the player's switches leave out; missing for nothing. */
  off?: readonly string[];
  /** One line each; for the player to read, never to match on. */
  why: readonly string[];
  /** "unknown" when the Save is too old to tell; null when the Save gives no
   *  time, and while the entry is due. */
  next: NextDue | "unknown" | null;
};

export type DueListState =
  | { readonly kind: "noSave" }
  /** The first Save is being looked at. */
  | { readonly kind: "reading" }
  /** The list could not be worked out; it is tried again. */
  | { readonly kind: "failed" }
  | {
      readonly kind: "ready";
      /** In the order of the day. */
      readonly entries: readonly DueEntry[];
      /** When the app got the Save it is by, by our clock. */
      readonly receivedAt: number;
      /** That Save is one kept from before this app start. */
      readonly isKeptSave: boolean;
      /** A newer Save, or what a Run did, is being looked at. */
      readonly isUpdating: boolean;
    };
