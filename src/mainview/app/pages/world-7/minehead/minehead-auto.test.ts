// Minehead Auto on the page (#572): what it says, its switches, and the past
// Minehead Cycles.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type MineheadCycleLine,
  mineheadCycleLine,
} from "@/shared/minehead/cycle-summary";
import { playedCycle } from "@/shared/minehead/testing/played-cycle";
import type { MineheadAutoState } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { AutoPanel } from "./auto-panel";
import {
  type AutoView,
  bySession,
  joinCycles,
  mineheadSessionOf,
  NO_AUTO,
} from "./auto-view";
import { autoText, cycleWords } from "./auto-words";
import { readGlance } from "./glance";
import { MineheadView } from "./minehead-page";
import { PastCycles } from "./past-cycles";

const STATE: MineheadAutoState = {
  sessionId: "one",
  running: null,
  game: 0,
  nextLook: null,
  said: null,
  failure: null,
};
const on = (state: Partial<MineheadAutoState>): AutoView => ({
  ...NO_AUTO,
  isOn: true,
  state: { ...STATE, ...state },
});
const line = (at: number, session = "one"): MineheadCycleLine =>
  mineheadCycleLine(session, playedCycle(at));

describe("what Minehead Auto says", () => {
  it("is off, waits, works, or comes back at a time and why", () => {
    expect(autoText(NO_AUTO)).toStartWith("off.");
    expect(autoText({ ...NO_AUTO, isOn: true })).toContain("its turn");
    expect(autoText(on({ running: "play", game: 2 }))).toBe(
      "on: now it plays game 2 of this Run"
    );
    const at = Date.UTC(2026, 0, 5, 12);
    expect(autoText(on({ nextLook: { at, why: "timeUp" } }))).toMatch(
      /^on: comes back .*Jan.*, because daily tries are left/
    );
  });

  it("shows the last line, and a failure only while it is on", () => {
    const html = (auto: AutoView) =>
      renderToStaticMarkup(createElement(AutoPanel, { auto, button: null }));
    const auto = on({ said: "All done", failure: "HP did not read" });
    expect(html(auto)).toContain("All done");
    expect(html(auto)).toContain("it tries again: HP did not read");
    expect(html({ ...auto, isOn: false })).not.toContain("HP did not read");
  });

  it("is of its own Queue item, not of another mode's", () => {
    const item = (itemId: string, mode: string) =>
      ({
        itemId,
        scriptId: "world7.minehead.minehead",
        args: [mode],
      }) as unknown as Parameters<typeof mineheadSessionOf>[0][number];
    expect(mineheadSessionOf([item("a", "play")])).toBeNull();
    expect(mineheadSessionOf([item("a", "play"), item("b", "auto")])).toBe("b");
  });
});

describe("the switches", () => {
  const render = (switches: AutoView["switches"]): string =>
    renderToStaticMarkup(
      createElement(MineheadView, {
        state: {
          kind: "ready",
          glance: readGlance(JSON.stringify(sampleSave))!,
          newer: false,
          perHour: null,
        },
        auto: { switches, onSwitch: () => {} },
      })
    );
  const isOn = (html: string, job: string): boolean =>
    new RegExp(`data-switch="${job}".*?<input[^>]*>`)
      .exec(html)![0]
      .includes('checked=""');

  it("show each job as it is switched, and what is due goes by them", () => {
    const both = render({ play: true, buy: true });
    expect([isOn(both, "play"), isOn(both, "buy")]).toEqual([true, true]);
    const none = render({ play: false, buy: false });
    expect([isOn(none, "play"), isOn(none, "buy")]).toEqual([false, false]);
    expect(none).toContain("you do this");
    expect(both).not.toContain("you do this");
  });
});

describe("the past Minehead Cycles", () => {
  it("say what was done and how the numbers changed", () => {
    const [head, did, numbers] = cycleWords(line(10));
    expect(head).toEndWith("done");
    expect(did).toContain("1 game played, 0 won");
    expect(did).toContain("to 97");
    expect(numbers).toContain("Strength 1.2M → 1.25M");
    // It did not change
    expect(numbers).toContain("an hour 11.6K");
    const failed = { ...line(10), ended: "failed" as const, why: "no tab" };
    expect(cycleWords(failed).at(-1)).toBe("no tab");
  });

  it("are listed by Minehead session, and a game opens to its Turns", () => {
    const cycles = [line(30, "two"), line(20), line(10)];
    expect(bySession(cycles).map((session) => session.length)).toEqual([1, 2]);
    const html = renderToStaticMarkup(createElement(PastCycles, { cycles }));
    expect(html.match(/data-session=/g)).toHaveLength(2);
    expect(html.match(/data-cycle=/g)).toHaveLength(3);
    expect(html).toMatch(
      /<details[^>]*data-game="lost".*?25% at START.*?<ol.*?2 tiles of 4 · Hit .*?lost a life/
    );
    expect(html).toContain("4 lives");
  });

  it("join what is on disk and what just ended, each once", () => {
    expect(
      joinCycles([line(20)], [line(10), line(20)]).map(({ start }) => start)
    ).toEqual([20, 10]);
  });
});
