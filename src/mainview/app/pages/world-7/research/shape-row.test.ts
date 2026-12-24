// The Grid shapes row with its plan (#414), rendered from the Sample Save.
import { afterAll, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type LensAnswer, planJob } from "@/shared/research/plan";
import * as planModule from "@/shared/research/shape-plan";
import {
  KNOWN_BONUSES,
  MULTIPLIER,
} from "@/shared/research/testing/known-account";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { type ResearchGlance, readGlance } from "./glance";
import type { LayoutView } from "./layout-switch";
import { NO_RATE } from "./measured-rate";
import { createResearchPlanner } from "./plan-off-thread";
import { ResearchPage, ResearchView } from "./research-page";
import { SHAPES_LABEL } from "./shapes-action";
import type { LensPlanState } from "./use-lens-plan";

const SAVE = JSON.stringify(sampleSave);
const GLANCE = readGlance(SAVE)!;

/** The Sample Save's account with every bonus its rate uses known. */
const INPUT = {
  account: { ...GLANCE.saved!.account, bonuses: KNOWN_BONUSES },
  multiplier: MULTIPLIER,
  additiveMeasured: false,
  shapes: GLANCE.shapePlaces,
};
const ANSWER = planJob(INPUT);
const planned = (
  shapes: Partial<LensAnswer["shapes"]> = {}
): LensPlanState => ({
  kind: "ready",
  answer: { ...ANSWER, shapes: { ...ANSWER.shapes, ...shapes } },
});

const render = (
  plan: LensPlanState,
  viewed?: LayoutView,
  glance: ResearchGlance = GLANCE
): string =>
  renderToStaticMarkup(
    createElement(ResearchView, {
      buyButton: () => null,
      state: { kind: "ready", glance, newer: false, rate: NO_RATE },
      plan,
      opened: "shapes",
      viewed,
      seen: null,
      tripButton: null,
      lensesButton: null,
      shapesButton: createElement("button", null, SHAPES_LABEL),
    })
  );

const text = (html: string): string =>
  html
    .replace(/<title>.*?<\/title>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const times = (html: string, mark: string): number =>
  html.split(mark).length - 1;
const ownerOf = (html: string, square: number): string | undefined =>
  html.match(
    new RegExp(`<g (?:data-shape="(\\d)" )?data-square="${square}"`)
  )?.[1];

describe("the Grid shapes row", () => {
  it("shows today's grid with its shapes while the plan is pending", () => {
    const html = render({ kind: "planning" });
    expect(text(html)).toContain("planning…");
    expect(html).toMatch(/data-view="changes" disabled/);
    expect(times(html, 'data-outline="lies"')).toBe(4);
    expect(html).not.toContain("data-boost");
    expect(ownerOf(html, 49)).toBe("1");
  });

  it("gives the known Save's plan: one step, +0.46%, and the steps in order", () => {
    const page = text(render(planned()));
    expect(page).toContain("Move 1 of 4 Grid shapes, in 1 step");
    expect(page).toMatch(
      /at once \+0\.46% EXP · in 30 days \+0\.\d+% EXP \(estimate\)/
    );
    const { x, y } = ANSWER.shapes.moves[0]!.to;
    expect(page).toContain(
      `1. ■ Blue Circle : drag it to ${x}, ${y} and press it there`
    );
  });

  it("names the non-EXP squares that lose their boost, and only those bought", () => {
    const page = text(render(planned()));
    expect(page).toContain(
      "Non-EXP squares that lose a boost: J10 Polymer Refinery (+15% gone), J9 Adequate Sized, Actually (+15% gone), I8 Sticker Depot (+15% gone)"
    );
    // I10 is at level 0.
    expect(page).not.toContain("I10 Materials Science (");
    expect(times(render(planned()), 'data-boost="loses"')).toBe(5);
    expect(page).toContain(
      "EXP squares that lose one, already counted in the gain: K10 Pts Every Ten (+15% gone)"
    );
  });

  it("switches between today, the changes and after", () => {
    const today = render(planned(), "today");
    const changes = render(planned());
    const after = render(planned(), "after");
    expect([today, changes, after].map((html) => ownerOf(html, 125))).toEqual([
      undefined,
      "1",
      "1",
    ]);
    expect([today, changes, after].map((html) => ownerOf(html, 49))).toEqual([
      "1",
      undefined,
      undefined,
    ]);
    expect(times(changes, 'data-outline="leaves"')).toBe(1);
    expect(times(changes, 'data-outline="arrives"')).toBe(1);
    expect(times(changes, 'data-outline="lies"')).toBe(3);
    expect(changes).toContain('data-boost="gains"');
    expect(changes).toContain('data-boost="loses"');
    for (const html of [today, after]) {
      expect(html).not.toContain("data-boost");
      expect(times(html, 'data-outline="lies"')).toBe(4);
    }
  });

  it("lists a shape that waits, and a press alone", () => {
    const page = text(
      render(
        planned({
          moves: [
            { shape: 3, kind: "aside", to: { x: 40, y: 60 } },
            { shape: 1, kind: "press", to: { x: 268, y: 97 } },
            { shape: 3, kind: "place", to: { x: 308, y: 135 } },
          ],
        })
      )
    );
    expect(page).toContain("Move 2 of 4 Grid shapes, in 3 steps");
    expect(page).toContain(
      "1. ■ Cyan Hexagon : drag it out of the way, to 40, 60 and press it there"
    );
    expect(page).toContain("2. ■ Blue Circle : press it where it lies");
    expect(page).toContain("3. ■ Cyan Hexagon : drag it to 308, 135");
  });

  it("says what limits a plan, only when it applies", () => {
    const limits = [
      "No order found gives",
      "Not proven best",
      "Fewer steps may do",
      "count as 0",
    ];
    const plain = text(render(planned())).split("Grid shapes")[1]!;
    const limited = text(
      render(
        planned({
          asPlanned: false,
          proven: false,
          shortest: false,
          missing: ["button0", "sushi53"],
        })
      )
    );
    for (const limit of limits) {
      expect(plain).not.toContain(limit);
      expect(limited).toContain(limit);
    }
    expect(limited).toContain("2 bonuses count as 0");
    expect(limited).toContain("at once +0.46% EXP (estimate)");
    expect(limited).toContain("Button 0, Sushi 53");
  });

  it("says that every shape stays when nothing is worth a move", () => {
    const { shapePlaces } = GLANCE;
    const page = text(
      render(
        planned({
          moves: [],
          shapes: shapePlaces,
          squares: [...INPUT.account.squares],
          atOnce: 0,
          in30Days: 0,
        })
      )
    );
    expect(page).toContain("Every Grid shape stays");
    expect(page).not.toContain("lose a boost");
  });

  it("has nothing to plan without a Grid shape", () => {
    const none = planned({ moves: [], shapes: [] });
    const html = render(none, undefined, {
      ...GLANCE,
      shapes: [],
      shapePlaces: [],
    });
    expect(text(html)).toContain("No Grid shape yet");
    expect(html).not.toContain("data-view");
  });
});

describe("planning the Grid shapes off the page's thread", () => {
  const planner = createResearchPlanner();
  afterAll(() => planner.dispose());

  it("plans nothing in the render", () => {
    const plan = spyOn(planModule, "planLayout");
    try {
      render(planned());
      renderToStaticMarkup(
        createElement(ResearchPage, { buyButton: () => null, rawJson: SAVE })
      );
      expect(plan).not.toHaveBeenCalled();
    } finally {
      plan.mockRestore();
    }
  });

  it("gives the same plan as in place, and plans nothing here", async () => {
    // Three Observations, two Lenses and one shape: a small plan (ADR 0043).
    const small = {
      ...INPUT,
      account: {
        ...INPUT.account,
        observations: INPUT.account.observations.map((observation, o) => ({
          ...observation,
          found: o < 3,
        })),
        lenses: (["magnifyingGlass", "opticalMonocle"] as const).map(
          (kind) => ({ kind, observation: 0 })
        ),
      },
      shapes: INPUT.shapes.slice(0, 1),
    };
    const here = planJob(small);
    const plan = spyOn(planModule, "planLayout");
    try {
      expect(await planner.ask(small)).toEqual(here);
      expect(plan).not.toHaveBeenCalled();
    } finally {
      plan.mockRestore();
    }
  });
});

describe("the shapes mode's button", () => {
  it("says which Lenses it plans for", () => {
    const row = text(render(planned()));
    expect(row).toContain(SHAPES_LABEL);
    expect(row).toContain("it plans for the Lenses as they lie now");
    expect(row).not.toContain("nothing to do now");
  });

  it("says when it would do nothing", () => {
    const stays = (additiveMeasured: boolean): LensPlanState => ({
      kind: "ready",
      answer: {
        ...ANSWER,
        additiveMeasured,
        invest: { ...ANSWER.invest, moves: 0 },
        shapes: { ...ANSWER.shapes, moves: [] },
      },
    });
    expect(text(render(stays(true)))).toContain("nothing to do now");
    // It has the Additive part to measure.
    expect(text(render(stays(false)))).not.toContain("nothing to do now");
    const none = { ...GLANCE, shapes: [], shapePlaces: [] };
    expect(text(render({ kind: "planning" }, undefined, none))).toContain(
      "no Grid shape is owned yet"
    );
  });
});

describe("a measured Additive part", () => {
  it("is no longer called a guess", () => {
    const now = "is not measured yet";
    expect(text(render(planned()))).toContain(now);
    const html = render({
      kind: "ready",
      answer: planJob({ ...INPUT, additiveMeasured: true }),
    });
    expect(text(html)).not.toContain(now);
    expect(text(html)).toMatch(/in 30 days \+0\.\d+% EXP(?! \(estimate)/);
  });
});
