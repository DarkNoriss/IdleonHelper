// The Daily Auto's block, rendered for a state of the main process (#675).
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DailyAutoState, DailyStepShown } from "@/shared/daily-auto";
import { DailyAutoBlockView } from "./daily-auto-block";

const NOW = 1_800_000_000_000;

const step = (given: Partial<DailyStepShown> = {}): DailyStepShown => ({
  id: "research",
  name: "Research",
  page: "world7/research",
  spends: "Research Points",
  isOn: true,
  state: "waiting",
  why: null,
  againAt: null,
  isTriedAgain: false,
  ...given,
});
const render = (given: Partial<DailyAutoState> = {}, isPaused = false) =>
  renderToStaticMarkup(
    createElement(DailyAutoBlockView, {
      state: {
        isOn: true,
        problem: null,
        plan: "playing",
        isDayKnown: true,
        canRunNow: false,
        steps: [step()],
        ...given,
      },
      isPaused,
      now: NOW,
      onOn: () => {},
      onSwitch: () => {},
      onRunNow: () => {},
      open: () => {},
    })
  );

describe("the Daily Auto on the dashboard", () => {
  it("shows each step with its state and its reason", () => {
    const html = render({
      steps: [
        step({ id: "a", state: "done" }),
        step({ id: "b", state: "nothingDue", why: "all is quiet" }),
        step({ id: "c", state: "now" }),
        step({ id: "d", state: "next" }),
        step({ id: "e", state: "waiting" }),
        step({ id: "f", state: "skipped", why: "its Auto is off" }),
        step({
          id: "g",
          state: "failed",
          why: "a click was lost",
          isTriedAgain: true,
        }),
        step({
          id: "h",
          state: "goesOn",
          why: "the time was up",
          againAt: NOW + 600_000,
        }),
        step({ id: "i", state: "off", isOn: false }),
      ],
    });
    for (const words of [
      "nothing was due: all is quiet",
      "its Auto is off",
      "a click was lost",
      "tried once more after the last step",
      "the time was up",
      "goes on in about 10 min",
      "yours to do",
      "may spend: Research Points",
    ]) {
      expect(html).toContain(words);
    }
    expect(
      [...html.matchAll(/data-daily-state="(\w+)"/g)].map(([, state]) => state)
    ).toEqual([
      "done",
      "nothingDue",
      "now",
      "next",
      "waiting",
      "skipped",
      "failed",
      "goesOn",
      "off",
    ]);
  });

  it("says what the plan waits for", () => {
    expect(render({ plan: "waitsForSave" })).toContain("a new Save");
    expect(render({ plan: "over" })).toContain("after the daily reset");
    expect(render({ isOn: false })).toContain("once, and stays off");
    expect(render({}, true)).toContain("the Queue is paused");
    expect(render({ plan: "off" }, true)).not.toContain("the Queue is paused");
    expect(render({ isOn: false, plan: "off", isDayKnown: false })).toContain(
      "the last day the app saw"
    );
    expect(render({ steps: [step({ isOn: false, state: "off" })] })).toContain(
      "no step is switched on"
    );
  });

  it("says that the Autos were let go, and that the button's plan was dropped", () => {
    const silent = render({ problem: "list-silent" });
    expect(silent).toContain("the Autos look by themselves again");
    expect(silent).toContain("data-daily-plan");
    expect(render({ isOn: false, problem: "button-late" })).toContain(
      "press the button again"
    );
  });

  it("lets the button be pressed only while it would play something", () => {
    expect(render()).toMatch(/<button[^>]*disabled=""[^>]*>run today/);
    expect(render({ canRunNow: true })).not.toMatch(
      /<button[^>]*disabled=""[^>]*>run today/
    );
  });

  it("is locked in an app that does not own its data folder", () => {
    const html = render({ isOn: false, problem: "other-app", steps: [] });
    expect(html).toContain('data-daily-problem="other-app"');
    expect(html).toMatch(/<input[^>]*disabled=""/);
    expect(html).not.toContain("data-daily-plan");
  });
});
