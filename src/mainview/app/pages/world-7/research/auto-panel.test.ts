// Research Auto on the page (#420): what it says of itself, the switches, and
// the past Research Cycles.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CYCLES_SHOWN,
  type ResearchCycleLine,
} from "@/shared/research/cycle-summary";
import { ALL_JOBS, layoutBasis } from "@/shared/research/due";
import { leftToPlayer } from "@/shared/research/due-now";
import type { ResearchAutoState } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { type AutoView, joinCycles, NO_AUTO } from "./auto-view";
import { dailyPlanOf } from "./daily-forecast";
import { readGlance } from "./glance";
import { NO_RATE } from "./measured-rate";
import { ResearchView } from "./research-page";

const DAY = 24 * 3_600_000;
const GLANCE = readGlance(JSON.stringify(sampleSave))!;

const STATE: ResearchAutoState = {
  sessionId: "a",
  running: null,
  nextLookAt: Date.now() + 3_600_000,
  lastRuns: null,
  formulaOff: null,
  investment: null,
  forecast: null,
  leftFrom: null,
  failure: null,
};
const on = (
  state: Partial<ResearchAutoState> = {},
  edit: Partial<AutoView> = {}
): AutoView => ({
  ...NO_AUTO,
  isOn: true,
  state: { ...STATE, ...state },
  ...edit,
});

const html = (auto: AutoView): string =>
  renderToStaticMarkup(
    createElement(ResearchView, {
      state: { kind: "ready", glance: GLANCE, newer: false, rate: NO_RATE },
      plan: { kind: "planning" },
      seen: null,
      tripButton: null,
      buyButton: () => null,
      lensesButton: null,
      shapesButton: null,
      auto,
      autoButton: createElement("button", null, "start"),
    })
  );
const text = (auto: AutoView): string =>
  html(auto)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const cycle = (edit: Partial<ResearchCycleLine> = {}): ResearchCycleLine => ({
  start: 1_800_000_000_000,
  end: 1_800_000_000_000 + 150_000,
  rollsUsed: 8,
  found: [26],
  bought: [{ square: 48, level: 1 }],
  lensesMoved: 12,
  shapesMoved: 1,
  rateBefore: 7_868_979,
  rateAfter: 4_001_278,
  ended: "done",
  why: null,
  rollsLeft: 8,
  multiplier: 500,
  paid: null,
  isLocked: false,
  investment: null,
  ...edit,
});

describe("what Research Auto does", () => {
  it("says what starting it means, what it does now, and when it looks again", () => {
    expect(text(NO_AUTO)).toContain("off. Started, it does each job below");
    expect(text(on({ running: "lenses" }))).toContain(
      "now it places the Lenses"
    );
    expect(text(on())).toContain("looks at the Save again");
  });

  it("says what went wrong, and where the character came from", () => {
    const page = text(on({ failure: "no desk", leftFrom: 251 }));
    expect(page).toContain("it tries again: no desk");
    expect(page).toContain("took the character from Gooble Goop Creek");
  });

  it("says why no layout is changed, until it is started again", () => {
    const formulaOff = { predicted: 1000, read: 1050 };
    const page = text(on({ formulaOff }));
    expect(page).toContain("shows 1,050 EXP per hour where the formula gives");
    expect(page.match(/until Research Auto is started again/g)).toHaveLength(2);
    expect(leftToPlayer(on({ formulaOff }))).toEqual({
      lenses: true,
      shapes: true,
    });
  });
});

describe("the switches", () => {
  it("leave a job to the player", () => {
    const switches = { ...ALL_JOBS, lenses: false };
    const page = html(on({}, { switches }));
    expect(page.match(/<input[^>]*checked=""/g)).toHaveLength(3);
    expect(page.split('data-job="lenses"')[1]).toContain(
      "</span>: you do this"
    );
    expect(leftToPlayer(on({}, { switches }))).toEqual({
      lenses: true,
      shapes: false,
    });
    expect(dailyPlanOf(GLANCE, true)).not.toEqual(dailyPlanOf(GLANCE, false));
  });
});

describe("the last plan of Research Auto", () => {
  const { saved, shapePlaces } = GLANCE;
  const lastRuns = {
    character: saved!.character,
    plan: {
      at: Date.now() - 3_600_000,
      basis: layoutBasis({ saved, shapes: shapePlaces })!,
    },
    outOfView: [],
    settled: {},
  };

  it("holds for a day while it is on, and starts anew after", () => {
    expect(text(on({ lastRuns }))).toContain("not due : planned");
    expect(text(on({ lastRuns }, { isOn: false }))).not.toContain(
      "not due : planned"
    );
  });
});

describe("an investment", () => {
  const investment = { since: Date.now() - 2 * DAY, perHour: 7_868_979 };

  it("says the lower rate is on purpose, and about when it is back", () => {
    const page = text(
      on({
        investment,
        forecast: { at: Date.now() - 2 * DAY, rateBack: 8, totalAhead: 17 },
      })
    );
    expect(page).toContain("EXP per hour is lower on purpose since");
    expect(page).toContain("is back in about 6 days");
    expect(page).toContain("the total is ahead in about 15 days (estimate)");
  });

  it("warns at the one-use Lenses that they end it", () => {
    const warning = "an investment is running: pressing this ends it";
    expect(text(on({ investment }))).toContain(warning);
    expect(text(on())).not.toContain(warning);
  });

  it("is still known after a restart of the app", () => {
    const cycles = [cycle({ investment })];
    expect(text({ ...NO_AUTO, cycles })).toContain("lower on purpose");
    // Research Auto knows better once it ran.
    expect(text(on({}, { cycles }))).not.toContain("lower on purpose");
  });
});

describe("the past Research Cycles", () => {
  it("are closed at the bottom, each with what it did", () => {
    const page = html({ ...NO_AUTO, cycles: [cycle()] });
    expect(page.lastIndexOf("<details")).toBeGreaterThan(
      page.lastIndexOf("data-job=")
    );
    expect(page).not.toContain("<details open");
    const words = text({ ...NO_AUTO, cycles: [cycle()] });
    expect(words).toContain("· 3 min · done");
    expect(words).toContain(
      "8 rolls used · found Coralcave Coral · bought I10 Materials Science to 1 · 12 Lenses moved · 1 Grid shape moved"
    );
    expect(words).toContain("EXP per hour 7,868,979 before, 4,001,278 after");
  });

  it("say how one ended that did not get through", () => {
    const words = text({
      ...NO_AUTO,
      cycles: [cycle({ ended: "failed", why: "Lenses: no drag took" })],
    });
    expect(words).toContain("ended early");
    expect(words).toContain("Lenses: no drag took");
  });

  it("join what was kept and what ends since, each once", () => {
    const at = (start: number) => cycle({ start });
    const joined = joinCycles(
      [at(5), at(3)],
      Array.from({ length: CYCLES_SHOWN + 5 }, (_, i) => at(5 - i))
    );
    expect(joined).toHaveLength(CYCLES_SHOWN);
    expect(joined.slice(0, 3).map(({ start }) => start)).toEqual([5, 4, 3]);
  });
});
