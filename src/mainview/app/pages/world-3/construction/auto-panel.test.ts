// Construction Auto on the page (#522): what it says of itself, the switches,
// when it comes back, and the past Construction Cycles.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ConstructionCycleSummary } from "@/shared/construction/cycle-summary";
import { ALL_JOBS } from "@/shared/construction/due";
import { settingsOf } from "@/shared/construction/settings";
import { sampleCycle } from "@/shared/construction/testing/cycle";
import type {
  ConstructionAutoState,
  ConstructionHuntState,
} from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { type AutoView, type HuntView, NO_AUTO } from "./auto-view";
import { ConstructionView } from "./construction-page";
import { readGlance } from "./glance";

const NOW = 1_800_000_000_000;
const GLANCE = readGlance(JSON.stringify(sampleSave))!;
const STATE: ConstructionAutoState = {
  sessionId: "a",
  running: null,
  next: { at: NOW, jobs: "all", why: "regular" },
  failure: null,
  formulaOff: null,
};
const on = (
  state: Partial<ConstructionAutoState> = {},
  edit: Partial<AutoView> = {}
): AutoView => ({
  ...NO_AUTO,
  isOn: true,
  state: { ...STATE, ...state },
  ...edit,
});
const html = (auto: AutoView): string =>
  renderToStaticMarkup(
    createElement(ConstructionView, {
      state: { kind: "ready", glance: GLANCE, rawJson: "", newer: false },
      goal: "auto",
      onGoal: () => {},
      now: NOW,
      plan: { kind: "planning" },
      opened: null,
      auto,
      autoButton: createElement("button", null, "start"),
    })
  );
const text = (auto: AutoView): string =>
  html(auto)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("what it says", () => {
  it("off, it says what a start does, also what is gone for good", () => {
    const said = text(NO_AUTO);
    expect(said).toContain("off. Started, it does each job below");
    expect(said).toContain("trashes Surplus Cogs for good");
    expect(html(NO_AUTO)).not.toContain('data-later="auto"');
  });

  it.each([
    [{ running: "board" }, "on: now it lays the Cog board"],
    [{ next: null }, "on: waits for its turn in the Queue"],
    [{}, "4 hours after the last time. Nothing in the game is touched"],
    [
      { next: { at: NOW, jobs: ["trash", "board"], why: "failed" } },
      "to try again what went wrong, for the trash and the Cog board only",
    ],
    [{ failure: "Trash: no" }, "The last Run went wrong, and it tries again"],
  ] as [Partial<ConstructionAutoState>, string][])("%j", (state, said) => {
    expect(text(on(state))).toContain(said);
  });

  it("when it comes back is also in Later", () => {
    const page = html(on());
    expect(page).toContain('data-later="auto"');
    expect(page.indexOf('data-later="auto"')).toBeGreaterThan(
      page.indexOf("data-later-list")
    );
  });

  it("a formula that is off: which total, and that no Cog moves", () => {
    const off = [{ total: "buildRate", screen: 50, rules: 40 }] as const;
    const said = text(on({ formulaOff: [...off] }));
    expect(said).toContain(
      "moves no Cog on the Cog board until it is started again: the build rate is 50 where the formula gives 40"
    );
    // Off, the next start tries anew.
    expect(text(on({ formulaOff: [...off] }, { isOn: false }))).not.toContain(
      "moves no Cog"
    );
  });
});

describe("the switches", () => {
  it("one per row, all on at first", () => {
    expect(text(NO_AUTO).match(/Construction Auto does this/g)).toHaveLength(5);
  });

  it("off, the row says it is the player's and is not due", () => {
    const said = text({
      ...NO_AUTO,
      switches: { ...ALL_JOBS, buildings: false, trash: false },
    });
    expect(said.match(/Construction Auto does this/g)).toHaveLength(3);
    expect(said).toContain("you do this: Construction Auto trashes nothing");
    expect(said).toContain("not due : you do this");
  });

  it("settings of an older version get those they lack", () => {
    expect(settingsOf({ goal: "exp" })).toEqual({
      goal: "exp",
      switches: ALL_JOBS,
      hunt: true,
    });
    expect(settingsOf()).toEqual({
      goal: "auto",
      switches: ALL_JOBS,
      hunt: true,
    });
  });
});

describe("the Cog hunt", () => {
  const HUNT: ConstructionHuntState = {
    sessionId: "h",
    running: null,
    nextAt: NOW,
    rounds: 3,
    withoutGain: 2,
    startedAt: NOW,
    closing: null,
    ended: null,
  };
  const hunting = (edit: Partial<HuntView>): AutoView => ({
    ...NO_AUTO,
    hunt: { ...NO_AUTO.hunt, ...edit },
  });

  it("is switched on at first, and says what a start does for good", () => {
    const said = text(NO_AUTO);
    expect(said).toContain("Construction Auto collects Jewel Cogs only");
    expect(said).toContain("only the button starts it");
    expect(said).toContain("not running. Started, it collects Ulti Cogs");
    expect(said).toContain("trashes hundreds of Surplus Cogs for good");
  });

  it("switched off it stays off, and the page says what that changes", () => {
    expect(settingsOf({ hunt: false }).hunt).toBe(false);
    expect(text(hunting({ isSwitchedOn: false }))).toContain(
      "it plays only when you start it: Construction Auto fills"
    );
  });

  it("how far it is, and that the other jobs wait for it", () => {
    const said = text(hunting({ isOn: true, state: HUNT }));
    expect(said).toContain("3 rounds played, 2 in a row without gain");
    expect(said.match(/a Cog hunt is on, and does this/g)).toHaveLength(3);
  });

  it("why the last one ended", () => {
    const ended = {
      at: NOW,
      kind: "doubt",
      why: "the totals are off",
    } as const;
    expect(text(hunting({ state: { ...HUNT, ended } }))).toContain(
      "ended by a doubt, and nothing more was trashed: the totals are off"
    );
  });

  it("a past round says that it was one", () => {
    const hunt = { round: 4, withoutGain: 1, closing: null };
    const said = text({
      ...NO_AUTO,
      sessions: [{ sessionId: "h", cycles: [sampleCycle(NOW, { hunt })] }],
    });
    expect(said).toContain("one Cog hunt");
    expect(said).toContain("Hunt round 4");
  });
});

describe("past Construction Cycles", () => {
  const past = (edit: Partial<ConstructionCycleSummary>) =>
    text({
      ...NO_AUTO,
      sessions: [{ sessionId: "a", cycles: [sampleCycle(NOW, edit)] }],
    });

  it("none yet", () => {
    expect(text(NO_AUTO)).toContain("none yet");
  });

  it("what one did", () => {
    const rate = { buildRate: 10, constructionExp: 1, flaggyRate: 2 };
    const said = past({
      finished: [25, 25, 5],
      opened: [12],
      trashed: 3,
      drags: 1,
      collected: { jewel: 2, byMaker: [0, 0, 0, 7], unknown: 0 },
      rates: {
        before: rate,
        after: { ...rate, buildRate: 20 },
        planned: rate,
        untouched: rate,
      },
    });
    expect(said).toContain("built Undead Shrine x2, ");
    expect(said).toContain("1 Cog slot opened · 3 Cogs trashed");
    expect(said).toContain("Cog board laid with 1 drag");
    expect(said).toContain("collected 2 Jewel Cogs, 7 Ulti");
    expect(said).toContain("build rate 10 before, 20 after");
  });

  it("a failed one says why", () => {
    const said = past({ ended: "failed", why: "Trash: it does not read" });
    expect(said).toContain("a part failed");
    expect(said).toContain("Trash: it does not read");
    expect(said).toContain("nothing changed");
  });
});
