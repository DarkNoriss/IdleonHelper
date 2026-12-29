// The alerts of every feature as the one list the dashboard shows (ADR 0120).
import type { DashboardAlertsState } from "../../shared/dashboard-alerts";

export type AlertsPart = {
  /** How the dashboard names it when its alerts could not be worked out. */
  readonly name: string;
  readonly state: DashboardAlertsState;
};

/** One state from those of the parts, in their order. It waits for the first
 *  answer of each, so "nothing needs you" is said of all of them. */
export const joinAlerts = (
  parts: readonly AlertsPart[]
): DashboardAlertsState => {
  const states = parts.map(({ state }) => state);
  if (states.some(({ kind }) => kind === "noSave")) {
    return { kind: "noSave" };
  }
  if (states.some(({ kind }) => kind === "checking")) {
    return { kind: "checking" };
  }
  const ready = states.flatMap((state) =>
    state.kind === "ready" ? [state] : []
  );
  if (ready.length === 0) {
    return { kind: "failed" };
  }
  return {
    kind: "ready",
    receivedAt: Math.min(...ready.map(({ receivedAt }) => receivedAt)),
    isKeptSave: ready.some(({ isKeptSave }) => isKeptSave),
    isUpdating: ready.some(({ isUpdating }) => isUpdating),
    alerts: ready.flatMap(({ alerts }) => alerts),
    notes: ready.flatMap(({ notes }) => notes),
    notWorkedOut: parts.flatMap(({ name, state }) =>
      state.kind === "failed" ? [name] : []
    ),
  };
};

/** Takes the state of each part as it changes and publishes the joined one. */
export const createJoinedAlerts = (
  names: readonly string[],
  publish: (state: DashboardAlertsState) => void
) => {
  const states = new Map<string, DashboardAlertsState>(
    names.map((name) => [name, { kind: "noSave" }])
  );
  let published = "";
  return {
    publisherOf:
      (name: string) =>
      (state: DashboardAlertsState): void => {
        states.set(name, state);
        const joined = joinAlerts(
          [...states].map(([name, state]) => ({ name, state }))
        );
        const text = JSON.stringify(joined);
        if (text !== published) {
          published = text;
          publish(joined);
        }
      },
  } as const;
};
