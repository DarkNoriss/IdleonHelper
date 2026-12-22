import { describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSushiStation } from "@/parsers/sushi-station";
import * as arrangeModule from "@/shared/sushi/arrange";
import * as doublersModule from "@/shared/sushi/doublers";
import * as nextStepsModule from "@/shared/sushi/next-steps";
import { type NextSteps, nextSteps } from "@/shared/sushi/next-steps";
import * as plannerModule from "@/shared/sushi/planner";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import type { SushiSettings } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { Advisor } from "./advisor";
import { fullBoardStation } from "./testing/station-fixtures";

const sampleStation = parseSushiStation(sampleSave);

/** The Sample Save's plans by settings: each is planned once for every test that renders it. */
const samplePlans = new Map<string, NextSteps>();

const planOf = (
  station: NonNullable<typeof sampleStation>,
  settings: typeof SUSHI_AUTO_DEFAULTS
) => {
  if (station !== sampleStation) {
    return nextSteps({ station, settings });
  }
  const key = JSON.stringify(settings);
  const plan = samplePlans.get(key) ?? nextSteps({ station, settings });
  samplePlans.set(key, plan);
  return plan;
};

const render = (
  settings: SushiSettings = {},
  station = sampleStation,
  planned = true
) => {
  const all = { ...SUSHI_AUTO_DEFAULTS, ...settings };
  return renderToStaticMarkup(
    createElement(Advisor, {
      station,
      plan: planned && station !== null ? planOf(station, all) : null,
      planning: !planned,
      doublers: { ranking: null, pending: true },
      saveAgeMs: 3 * 60_000,
      settings: all,
      onSettings: () => {},
    })
  );
};

/** The markup's text, tags dropped and entities decoded enough to search. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("the Advisor page on the Sample Save", () => {
  it("lists Auto's next steps, each with 'because ...'", () => {
    const page = text(render());
    expect(page).toContain("what Auto would do next");
    expect(page).toContain("buy 200 levels, first Combo Meter Lv 1");
    expect(page).toContain("because Must-have Combo Meter");
    // Heat of the East Wind owned and no Cook rate budget (the default, #267):
    // Cook tier c* - 6, the deepest the study measured, and the Fill hold.
    expect(page).toContain(
      "set the fuel bar to Cook tier 30 (c* - 6): 355 Cooks an hour, no Cook rate budget"
    );
    expect(page).toContain("Cook Tier 30 into 61 empty Slots");
    expect(page).toContain(
      "because Fill hold — with Heat of the East Wind owned"
    );
    expect(page).toMatch(/sleep \d+ (s|min)/);
    expect(page).not.toContain("you do this");
  });

  it("greys a step a setting turns off as 'you do this'", () => {
    const html = render({ letAutoBuyUpgrades: false });
    expect(text(html)).toContain("you do this");
    expect(html).toContain('data-you-do-this="true"');
  });

  it("marks each answer save or board read, as of the Save's age", () => {
    const page = text(render());
    expect(page).toContain("save");
    expect(page).toContain("board read");
    expect(page).toContain("as of the Save, 3m ago");
  });

  it("draws the 15 x 8 Board from the Save with its 15 Fires", () => {
    const html = render();
    expect(html.match(/data-position="/g)).toHaveLength(120);
    expect(html.match(/data-fire-column="/g)).toHaveLength(15);
    expect(text(html)).toContain("board now");
    expect(text(html)).toContain("parked layout");
  });

  it("shows the next upgrade and the Must-have list", () => {
    const page = text(render());
    expect(page).toContain("next upgrade");
    expect(page).toContain("Combo Meter Lv 1");
    expect(page).toContain("affordable now");
    expect(page).toContain("Sushi Tier Vision");
    expect(page).toContain("Heat of the East Wind");
  });

  it("shows the settings that change the list", () => {
    const page = text(render());
    for (const label of [
      "Let the script pick the Cook tier",
      "Let Auto buy upgrades",
      "Let Auto set Fires",
      "Let Auto use Shakers",
      "priority",
      "bucks reserve",
    ]) {
      expect(page).toContain(label);
    }
  });

  it("shows the Knowledge tab step when the Save banks a pending level", () => {
    const sushi = JSON.parse(sampleSave.data.Sushi) as number[][];
    // Tier 61 is at Lv 0 on the Sample Save: its first level costs 3 EXP.
    sushi[6]![60] = 3;
    const station = parseSushiStation({
      ...sampleSave,
      data: { ...sampleSave.data, Sushi: JSON.stringify(sushi) },
    });
    const page = text(render({}, station));
    expect(page).toContain(
      "Open the Knowledge tab: 1 level pending on Tier 61"
    );
    expect(page).toContain(
      "because banked Knowledge EXP becomes levels only while the BONUS tab is open: Tier 61 +1"
    );
    expect(text(render())).not.toContain("Knowledge tab");
  });

  // #205: the page planned in its render, over a second on a full Board,
  // so the window stayed black until the plan was done. Its time bound is
  // advisor.perf.test.ts (ADR 0043); here, the render plans nothing.
  it("paints while the plan is still coming, Board and all, planning nothing", () => {
    const station = fullBoardStation();
    const spies = [
      spyOn(nextStepsModule, "nextSteps"),
      spyOn(plannerModule, "plan"),
      spyOn(arrangeModule, "pickArrangement"),
      spyOn(doublersModule, "rankDoublers"),
    ];
    let html: string;
    try {
      html = render({}, station, false);
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      for (const spy of spies) {
        spy.mockRestore();
      }
    }
    const page = text(html);
    expect(page).toContain("planning Auto's next steps");
    expect(page).toContain("0 doublers available");
    expect(page).toContain("ranking…");
    expect(page).toContain("board now");
    expect(page).toContain("parked layout: planning");
    expect(page).not.toContain("Slots change");
    expect(html.match(/data-position="/g)).toHaveLength(120);
    expect(page).toContain("next upgrade");
    expect(page).toContain("Let Auto buy upgrades");
  });

  it("asks for a Save when there is none", () => {
    expect(text(render({}, null))).toContain("no sushi station data");
  });
});
