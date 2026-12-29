// The Dashboard alerts, rendered for a state of the main process (#791).
import { describe, expect, it, spyOn } from "bun:test";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  DashboardAlert,
  DashboardAlertsState,
} from "@/shared/dashboard-alerts";
import * as buyModule from "@/shared/research/buy-plan";
import * as lookModule from "@/shared/research/look";
import * as weekModule from "@/shared/research/week-plan";
import { sushiAlerts } from "@/shared/sushi/alerts";
import * as sushiLookModule from "@/shared/sushi/look";
import { SHAKER_KINDS } from "@/shared/sushi/shakers";
import { AlertsBlockView } from "./alerts-block";

const NOW = 1_800_000_000_000;

const ALERT: DashboardAlert = {
  id: "research.points",
  title: "Research Points to spend",
  text: "11 Research Points left.",
  page: "world7/research",
  runs: [{ scriptId: "world7.research.research", args: ["buy"] }],
};
const ready = (
  given: Partial<Extract<DashboardAlertsState, { kind: "ready" }>> = {}
): DashboardAlertsState => ({
  kind: "ready",
  receivedAt: NOW - 120_000,
  isKeptSave: false,
  isUpdating: false,
  alerts: [ALERT],
  notes: [],
  notWorkedOut: [],
  ...given,
});
const render = (state: DashboardAlertsState | null) =>
  renderToStaticMarkup(
    createElement(AlertsBlockView, { state, now: NOW, open: () => {} })
  );

/** Presses every button of what a component returned. */
const pressAll = (node: ReactNode): void => {
  if (Array.isArray(node)) {
    node.forEach(pressAll);
  } else if (
    isValidElement<{ onClick?: () => void; children?: ReactNode }>(node)
  ) {
    node.props.onClick?.();
    pressAll(node.props.children);
  }
};

describe("the Dashboard alerts", () => {
  it("shows each with its words and the age of the Save", () => {
    const html = render(ready());
    expect(html).toContain('data-alert="research.points"');
    expect(html).toContain("Research Points to spend");
    expect(html).toContain("11 Research Points left.");
    expect(html).toContain("by the Save of 2m ago");
    expect(html).not.toContain("updating");
  });

  it("says that an answer is still to come, or that there is none", () => {
    for (const [state, kind, words] of [
      [null, "checking", "Checking"],
      [{ kind: "checking" }, "checking", "Checking"],
      [{ kind: "noSave" }, "noSave", "there is none yet"],
      [{ kind: "failed" }, "failed", "tried again at the next Save"],
    ] as const) {
      const html = render(state);
      expect(html).toContain(`data-alerts-pending="${kind}"`);
      expect(html).toContain(words);
    }
    expect(render(ready({ isUpdating: true }))).toContain("updating");
    expect(render(ready({ alerts: [] }))).toContain("nothing needs you now");
  });

  it("never says that nothing is to do by a Save kept from before", () => {
    const html = render(ready({ alerts: [], isKeptSave: true }));
    expect(html).toContain("kept from before");
    expect(html).toContain("not known until a new one comes");
    expect(html).not.toContain("nothing needs you now");
    expect(render(ready())).not.toContain("kept from before");
  });

  it("opens the alert's page and does nothing else", () => {
    const opened: string[] = [];
    pressAll(
      AlertsBlockView({
        state: ready(),
        now: NOW,
        open: (page) => opened.push(page),
      })
    );
    expect(opened).toEqual(["world7/research"]);
    expect(render(ready()).match(/<button/g)).toHaveLength(1);
  });

  it("shows what only the player can do as a note, not as an alert", () => {
    const html = render(
      ready({
        alerts: [],
        notes: [
          {
            id: "research.lens-outside",
            text: "A Kaleidoscope at 318, 250 lies outside the Lens panel.",
            page: "world7/research",
          },
        ],
      })
    );
    expect(html).toContain('data-alert-note="research.lens-outside"');
    expect(html).toContain("A Kaleidoscope at 318, 250");
    expect(html).toContain("nothing needs you now");
    expect(html).not.toContain("data-alert=");
  });

  it("names a feature whose alerts are missing, and does not say that nothing is to do", () => {
    const html = render(
      ready({ alerts: [], notWorkedOut: ["the Sushi Station"] })
    );
    expect(html).toContain("The alerts of the Sushi Station could not");
    expect(html).not.toContain("nothing needs you now");
  });

  it("leads from each Sushi alert to the Sushi Station's page", () => {
    const opened: string[] = [];
    pressAll(
      AlertsBlockView({
        state: ready({
          alerts: sushiAlerts(
            {
              upgrade: { reason: "a row" },
              spices: SHAKER_KINDS.map((kind) => ({
                kind,
                reason: kind,
                bucks: null,
              })),
            },
            { isShown: () => true, settings: {} }
          ),
        }),
        now: NOW,
        open: (page) => opened.push(page),
      })
    );
    expect(opened).toEqual(Array(4).fill("world7/sushi-station"));
  });

  it("works nothing out in the render", () => {
    const spies = [
      spyOn(lookModule, "researchLook"),
      spyOn(weekModule, "planWeek"),
      spyOn(buyModule, "planBuys"),
      spyOn(sushiLookModule, "sushiLook"),
    ];
    render(ready());
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
