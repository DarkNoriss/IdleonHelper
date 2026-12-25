/** What the player reads at the Queue about what an app start brings back
 *  (#673, ADR 0091). */
export type QueueNote =
  /** Another app that runs owns the data folder: nothing was brought back, and
   *  nothing of this app's Queue is kept. */
  | "other-app"
  /** It could not be told whether another app does; the same follows. */
  | "no-mark"
  /** What was kept does not read: nothing was brought back. */
  | "unreadable"
  /** Autos ended because the backend is gone: they count as on. */
  | "backend-gone"
  /** The last change could not be written: an app start would bring back what
   *  was on before it. */
  | "not-kept";
