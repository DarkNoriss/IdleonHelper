// The Daily Auto's block, rendered for a state of the main process (#675).
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  DailyAutoState,
  DailyShortShown,
  DailyStepShown,
} from "@/shared/daily-auto";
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
const short = (given: Partial<DailyShortShown> = {}): DailyShortShown => ({
  id: "buildings",
  name: "Buildings",
  page: "world3/construction",
  spends: "refinery salts",
  isOn: true,
  state: "notDue",
  why: null,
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
        shorts: [short()],
        gapMinutes: 15,
        nextVisit: null,
        ...given,
      },
      isPaused,
      now: NOW,
      onOn: () => {},
      onSwitch: () => {},
      onRunNow: () => {},
      onGap: () => {},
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
        step({
          id: "j",
          state: "waiting",
          why: "another Auto has the character",
          againAt: NOW + 300_000,
        }),
      ],
    });
    for (const words of [
      "nothing was due: all is quiet",
      "its Auto is off",
      "a click was lost",
      "tried once more after the last step",
      "the time was up",
      "goes on in about 10 min",
      "another Auto has the character",
      "asked for again in about 5 min",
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
      "waiting",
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

  it("says when the next visit comes, and for what", () => {
    const names = ["Buildings", "Flags"];
    const inTen = { at: NOW + 600_000, names, atMost: false };
    expect(render({ nextVisit: inTen })).toContain(
      "next visit: in about 10 min, for Buildings, Flags"
    );
    expect(render({ nextVisit: { ...inTen, atMost: true } })).toContain(
      "in at most 10 min"
    );
    expect(render({ nextVisit: { ...inTen, at: null } })).toContain(
      "as soon as the game is free"
    );
    expect(render()).toContain("next visit: not known yet");
    expect(render({ shorts: [short({ state: "now" })] })).toContain(
      "a visit is on its way"
    );
    expect(render({ isOn: false, plan: "off" })).toContain("no visit comes");
    expect(
      render({ shorts: [short({ isOn: false, state: "off" })] })
    ).toContain("no short entry is switched on");
  });

  it("shows each short entry with what keeps it, and the gap", () => {
    const html = render({
      gapMinutes: 45,
      shorts: [
        short({ state: "due", why: "its Daily step will do it: Construction" }),
        short({ id: "flags", isOn: false, state: "off" }),
      ],
    });
    expect(html).toContain("its Daily step will do it: Construction");
    expect(html).toContain('data-short-state="off"');
    expect(html).toMatch(/<option[^>]*selected=""[^>]*>45 min/);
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
