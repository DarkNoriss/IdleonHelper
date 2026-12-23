// The 30-day forecast on the Research page (#421): its words and curve, one a
// daily plan, and a worker of its own with nothing in its place (ADR 0014).
import { afterAll, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as forecastModule from "@/shared/research/forecast";
import {
  type ForecastInput,
  forecastResearch,
  type ResearchForecast,
} from "@/shared/research/forecast";
import { KNOWN, MULTIPLIER } from "@/shared/research/testing/known-account";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { QueueItem } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import {
  createForecastKeeper,
  type DailyPlan,
  dailyPlanOf,
} from "./daily-forecast";
import { createForecaster } from "./forecast-off-thread";
import { readGlance } from "./glance";
import { NO_RATE } from "./measured-rate";
import { ResearchPage, ResearchView } from "./research-page";
import { researchSessionOf } from "./session-id";
import type { ForecastState } from "./use-forecast";

/** What the page gets from the main process: nothing yet. */
const MAIN = {
  seen: null,
  tripButton: null,
  buyButton: () => null,
  lensesButton: null,
  shapesButton: null,
  read: null,
  screen: null,
};

const INPUT: ForecastInput = {
  account: KNOWN,
  multiplier: MULTIPLIER,
  squares: KNOWN.squares,
};

/** 30 days of 10 EXP left alone; planned, half of it for 10 days, then twice. */
const FORECAST: ResearchForecast = {
  days: Array.from({ length: 31 }, (_, day) => ({
    planned: day <= 10 ? 5 * day : 50 + 20 * (day - 10),
    leftAlone: 10 * day,
  })),
  rateBack: 10,
  totalAhead: 16,
  gain: 0.5,
  proven: true,
  missing: ["jelly7"],
};

const SAVE = JSON.stringify(sampleSave);
const GLANCE = readGlance(SAVE)!;

const page = (forecast: ForecastState): string =>
  renderToStaticMarkup(
    createElement(ResearchView, {
      state: { kind: "ready", glance: GLANCE, newer: false, rate: NO_RATE },
      plan: { kind: "planning" },
      forecast,
      ...MAIN,
    })
  );
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const shown = (edit: Partial<ResearchForecast> = {}): string =>
  page({ kind: "ready", savedAt: null, forecast: { ...FORECAST, ...edit } });

describe("the forecast beside the status", () => {
  it("says that it is being worked out, with no curve yet", () => {
    const html = page({ kind: "working" });
    expect(text(html)).toContain("the next 30 days are being worked out…");
    expect(html).not.toContain("data-curve");
  });

  it("says that it is not available without a worker", () => {
    expect(text(page({ kind: "unavailable" }))).toContain(
      "the 30-day forecast is not available"
    );
  });

  it("draws both curves, and gives when the rate is back and the total ahead", () => {
    const html = shown();
    expect(html.match(/data-curve="/g)).toHaveLength(2);
    expect(text(html)).toContain(
      "EXP per hour is lower at first, on purpose. EXP per hour is back about day 10, the total is ahead about day 16: about +50% EXP in total after 30 days (estimate)."
    );
  });

  it("gives no day without about", () => {
    const words = text(shown().replace(/<svg.*?<\/svg>/g, " "));
    expect(words).toContain("about day 30 150%");
    expect(words.replace(/about day \d+/g, "")).not.toMatch(/day \d/);
  });

  it("says when neither comes within the 30 days", () => {
    expect(
      text(shown({ rateBack: null, totalAhead: null, gain: -0.2 }))
    ).toContain(
      "EXP per hour is not back within 30 days, the total is not ahead within 30 days: about −20% EXP"
    );
  });

  it("says when the plan is never behind, or changes nothing", () => {
    expect(text(shown({ rateBack: 0, totalAhead: 0 }))).toContain(
      "and never behind"
    );
    expect(text(shown({ rateBack: 0, totalAhead: null, gain: 0 }))).toContain(
      "about the same as the layout as it is"
    );
  });

  it("names what it counts as 0 and leaves out", () => {
    const words = text(shown({ proven: false }));
    expect(words).toContain("1 bonus counts as 0: Jelly 7");
    expect(words).toContain(
      "no Observation is found and no Grid square bought"
    );
    expect(words).toContain("Not proven best");
  });

  it("draws nothing where nothing is earned", () => {
    const html = shown({
      days: [
        { planned: 0, leftAlone: 0 },
        { planned: 0, leftAlone: 0 },
      ],
      gain: null,
    });
    expect(html).not.toContain("data-curve");
    expect(text(html)).toContain("Nothing earns Research EXP");
  });
});

describe("one forecast a daily plan", () => {
  const HOUR = 3_600_000;
  const plan = (savedAt: number | null, owned = "a"): DailyPlan => ({
    savedAt,
    owned,
  });
  const counted = () => {
    const asked: ForecastInput[] = [];
    const keeper = createForecastKeeper((input) => {
      asked.push(input);
      return Promise.resolve(FORECAST);
    });
    return { asked, work: (of: DailyPlan) => keeper.work(of, () => INPUT) };
  };

  it("is kept for the Saves of the next 24 hours, also while on its way", async () => {
    const { asked, work } = counted();
    const [first, second] = await Promise.all([
      work(plan(0)),
      work(plan(HOUR)),
    ]);
    expect(second).toBe(first);
    expect(await work(plan(23 * HOUR))).toBe(first);
    expect(asked).toHaveLength(1);
    await work(plan(24 * HOUR));
    expect(asked).toHaveLength(2);
  });

  it("is made anew for something new to plan with, or an older Save", async () => {
    const { asked, work } = counted();
    await work(plan(HOUR));
    await work(plan(HOUR, "b"));
    expect(asked).toHaveLength(2);
    await work(plan(0, "b"));
    expect(asked).toHaveLength(3);
  });

  it("is not available where no worker answers", async () => {
    const keeper = createForecastKeeper(() =>
      Promise.reject(new WorkerUnavailableError("none"))
    );
    const { settled } = await keeper.work(plan(0), () => INPUT);
    expect(settled).toEqual({ kind: "unavailable" });
    expect(keeper.held()?.settled).toBe(settled);
  });

  it("stands while the plan is carried out, not after a new level or find", () => {
    const of = (change: (glance: typeof GLANCE) => void) => {
      const glance = structuredClone(GLANCE);
      change(glance);
      return dailyPlanOf(glance)!.owned;
    };
    const now = of(() => {});
    expect(
      of(({ saved }) => {
        saved!.account.lenses = saved!.account.lenses.map((lens) => ({
          ...lens,
          observation: 0,
        }));
        saved!.account.observations[3]!.insightExp += 1;
      })
    ).toBe(now);
    expect(of(({ saved }) => (saved!.account.level += 1))).not.toBe(now);
    expect(
      of(({ saved }) => {
        saved!.account.observations[26]!.found = true;
      })
    ).not.toBe(now);
  });
});

describe("the forecast's own thread", () => {
  const forecaster = createForecaster();
  afterAll(() => forecaster.dispose());

  it("gives the same forecast as in place, and works out nothing here", async () => {
    // Three Observations and three Lenses, so each day's plan is cheap.
    const small = {
      ...INPUT,
      account: {
        ...KNOWN,
        observations: KNOWN.observations.map((observation, o) => ({
          ...observation,
          found: o < 3,
        })),
        lenses: (
          ["magnifyingGlass", "opticalMonocle", "kaleidoscope"] as const
        ).map((kind) => ({ kind, observation: 0 })),
      },
    };
    const here = forecastResearch(small);
    const spy = spyOn(forecastModule, "forecastResearch");
    try {
      expect(await forecaster.ask(small)).toEqual(here);
      renderToStaticMarkup(
        createElement(ResearchPage, { rawJson: SAVE, ...MAIN })
      );
      shown();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses where no worker can start, and works out nothing here", async () => {
    const { Worker } = globalThis;
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const spy = spyOn(forecastModule, "forecastResearch");
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      await expect(createForecaster().ask(INPUT)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.Worker = Worker;
      spy.mockRestore();
      warn.mockRestore();
    }
  });
});

it("a Research session is Research Auto's Queue item, not a one-use mode's", () => {
  const item = (itemId: string, scriptId: string, mode: string) =>
    ({ itemId, scriptId, args: [mode] }) as unknown as QueueItem;
  const queue = [
    item("a", "world7.sushi-station.sushi-station", "auto"),
    item("b", "world7.research.research", "lenses"),
  ];
  expect(researchSessionOf(queue)).toBeNull();
  expect(
    researchSessionOf([...queue, item("c", "world7.research.research", "auto")])
  ).toBe("c");
});
