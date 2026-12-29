// The Dashboard alerts as the main process publishes them (#781, ADR 0113).
// An alert is plain data: what it says, and the Runs that clear it. Whoever
// starts Scripts from alerts needs to know nothing of the feature behind one.
import type { ScriptMap } from "@/types/scripts";
import type { NavigationPage } from "../mainview/app/page-ids";

/** A Run that anyone can start as it is. */
export type ScriptRun = {
  [K in keyof ScriptMap]: {
    readonly scriptId: K;
    readonly args: ScriptMap[K]["args"];
  };
}[keyof ScriptMap];

export type DashboardAlert = {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly page: NavigationPage;
  /** What clears it, in the order to play them. */
  readonly runs: readonly [ScriptRun, ...ScriptRun[]];
};

/** Something only the player can do: it has no Run, so it is no alert. */
export type DashboardNote = {
  readonly id: string;
  readonly text: string;
  readonly page: NavigationPage;
};

export type DashboardAlertsState =
  | { readonly kind: "noSave" }
  /** The first Save is being looked at. */
  | { readonly kind: "checking" }
  /** They could not be worked out; the next Save is another try. */
  | { readonly kind: "failed" }
  | {
      readonly kind: "ready";
      /** When the app got the Save they are by, by our clock. */
      readonly receivedAt: number;
      /** It is one the app kept from before: it does not tell what holds for the
       *  day only, such as the Observation rolls left. */
      readonly isKeptSave: boolean;
      /** A newer Save, or what a Run learned, is being looked at. */
      readonly isUpdating: boolean;
      readonly alerts: readonly DashboardAlert[];
      readonly notes: readonly DashboardNote[];
      /** Whose alerts could not be worked out, so none of them is here. */
      readonly notWorkedOut: readonly string[];
    };
