// The one list the dashboard shows, from the alerts of every feature (ADR 0120).
import { describe, expect, test } from "bun:test";
import type {
  DashboardAlert,
  DashboardAlertsState,
} from "../../shared/dashboard-alerts";
import { createJoinedAlerts, joinAlerts } from "./joined";

const alert = (id: string): DashboardAlert => ({
  id,
  title: id,
  text: id,
  page: "world7/sushi-station",
  runs: [{ scriptId: "world7.sushiStation.upgrade", args: [] }],
});
const ready = (
  id: string,
  given: Partial<Extract<DashboardAlertsState, { kind: "ready" }>> = {}
): DashboardAlertsState => ({
  kind: "ready",
  receivedAt: 5,
  isKeptSave: false,
  isUpdating: false,
  alerts: [alert(id)],
  notes: [],
  notWorkedOut: [],
  ...given,
});
const join = (a: DashboardAlertsState, b: DashboardAlertsState) =>
  joinAlerts([
    { name: "A", state: a },
    { name: "B", state: b },
  ]);

describe("the joined alerts", () => {
  test("are those of each part in order, by the oldest Save", () => {
    expect(
      join(ready("a"), ready("b", { receivedAt: 3, isUpdating: true }))
    ).toEqual(
      ready("a", {
        receivedAt: 3,
        isUpdating: true,
        alerts: [alert("a"), alert("b")],
      })
    );
  });

  test("wait for the first answer of every part", () => {
    expect(join(ready("a"), { kind: "checking" })).toEqual({
      kind: "checking",
    });
    expect(join({ kind: "noSave" }, ready("b"))).toEqual({ kind: "noSave" });
  });

  test("a part that failed is named and hides no other", () => {
    expect(join(ready("a"), { kind: "failed" })).toEqual(
      ready("a", { notWorkedOut: ["B"] })
    );
    expect(join({ kind: "failed" }, { kind: "failed" })).toEqual({
      kind: "failed",
    });
  });

  test("are published once for each change", () => {
    const states: DashboardAlertsState[] = [];
    const joined = createJoinedAlerts(["A", "B"], (s) => states.push(s));
    joined.publisherOf("A")(ready("a"));
    joined.publisherOf("B")(ready("b"));
    joined.publisherOf("B")(ready("b"));
    expect(states.map(({ kind }) => kind)).toEqual(["noSave", "ready"]);
  });
});
