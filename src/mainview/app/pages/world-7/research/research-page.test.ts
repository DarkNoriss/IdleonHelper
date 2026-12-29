// The Research page rendered from the Sample Save (#405), and its reading of
// the Save off the page's thread (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as parserModule from "@/parsers/research";
import * as buyModule from "@/shared/research/buy-plan";
import { assumedMultiplier } from "@/shared/research/lens-plan";
import {
  type BuyAnswer,
  type PlanAnswer,
  planJob,
} from "@/shared/research/plan";
import { lensSum } from "@/shared/research/rules";
import { OBSERVATIONS, SQUARES } from "@/shared/research/tables";
import * as planModule from "@/shared/research/week-plan";
import type { ResearchTripState } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { BUY_LABEL } from "./buy-action";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import type { JobKey } from "./jobs";
import type { LayoutView } from "./layout-switch";
import { LENSES_LABEL } from "./lenses-action";
import { NO_RATE, type RateWatch } from "./measured-rate";
import { createResearchPlanner } from "./plan-off-thread";
import { ResearchPage, ResearchView } from "./research-page";
import { type ScreenRate, screenRate } from "./screen-rate";
import { TRIP_LABEL, TripAction } from "./trip-action";
import { tripNow } from "./trip-now";
import type { LensPlanState } from "./use-lens-plan";

/** The Sample Save's text, with keys of `data` or the envelope replaced. */
const saveText = (
  data: Record<string, unknown> = {},
  envelope: Record<string, unknown> = {}
): string =>
  JSON.stringify({
    ...sampleSave,
    ...envelope,
    data: { ...sampleSave.data, ...data },
  });

/** The Sample Save's `Research` with `change` made to it. */
const research = (change: (key: number[][]) => void) => {
  const key = JSON.parse(sampleSave.data.Research) as number[][];
  change(key);
  return { Research: JSON.stringify(key) };
};

/** One character at another Research level. */
const oneAtLevel = (level: number, character: number) => {
  const key = `Lv0_${character}` as "Lv0_2";
  const levels = [...sampleSave.data[key]];
  levels[20] = level;
  return { [key]: levels };
};
/** All of them. */
const atLevel = (level: number) =>
  Object.assign(
    {},
    ...Array.from({ length: 11 }, (_, c) => oneAtLevel(level, c))
  ) as Record<string, number[]>;

/** What the page gets from the main process: nothing seen yet. */
const MAIN = {
  seen: null,
  tripButton: createElement("button", null, TRIP_LABEL),
  buyButton: createElement("button", null, BUY_LABEL),
  lensesButton: createElement("button", null, LENSES_LABEL),
  shapesButton: null,
  read: null,
  screen: null,
};

const render = (
  rawJson = saveText(),
  opened?: JobKey,
  {
    plan = { kind: "planning" },
    rate = NO_RATE,
    screen = null,
    viewed,
    isKept = false,
  }: {
    plan?: LensPlanState;
    rate?: RateWatch;
    screen?: ScreenRate | null;
    viewed?: LayoutView;
    isKept?: boolean;
  } = {}
): string => {
  const glance = readGlance(rawJson);
  return renderToStaticMarkup(
    createElement(ResearchView, {
      state:
        glance === null
          ? { kind: "no-research" }
          : { kind: "ready", glance, newer: false, isKept, rate },
      plan,
      opened,
      ...MAIN,
      viewed,
      screen,
    })
  );
};

const text = (html: string): string =>
  html
    .replace(/<title>.*?<\/title>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("the four rows", () => {
  const rows = (html: string) =>
    [...html.matchAll(/data-job="(\w+)"><button aria-expanded="(\w+)"/g)].map(
      ([, job, open]) => [job, open]
    );

  it("stand in the order trip, buys, Lenses, shapes, with Lenses open", () => {
    expect(rows(render())).toEqual([
      ["observations", "false"],
      ["buy", "false"],
      ["lenses", "true"],
      ["shapes", "false"],
    ]);
  });

  it("are the page's only buttons, with the trip's, the buys', the Lenses' and the open board's three layouts", () => {
    expect(render().match(/<button/g)).toHaveLength(4 + 3 + 3);
    expect(render(saveText(), "buy").match(/<button/g)).toHaveLength(4 + 3 + 3);
    expect(render(saveText(), "shapes").match(/<button/g)).toHaveLength(
      4 + 3 + 3
    );
    expect(render()).not.toContain("<input");
  });
});

describe("what the Save says", () => {
  it("the active character's level and the way to the next", () => {
    // 651,920,653 of 6,903,389,724 EXP.
    expect(text(render())).toContain("Research level 68, 9% to the next");
  });

  /** The Sample Save, written `seconds` ago by the game's clock. */
  const writtenAgo = (seconds: number) =>
    saveText({
      TimeAway: { GlobalTime: Date.now() / 1000 - seconds, ShopRestock: 8886 },
    });

  it("the rolls left and the time to the reset, by the game's clock", () => {
    const page = text(render(writtenAgo(3600)));
    expect(page).toContain("8 Observation rolls left · new rolls in about 1 h");
    expect(page).toContain("as of the Save, written 1h ago");
    expect(text(render(writtenAgo(86_400)))).toContain(
      "the daily reset may have passed"
    );
    const noClock = saveText({ TimeAway: { ShopRestock: 8886 } });
    expect(text(render(noClock))).toContain(
      "new rolls about 2 h 29 min after this Save"
    );
  });

  // The envelope's lastUpdated is when the app got the Save (ADR 0011): an old
  // Save fetched now is still old.
  it("an old Save as old, however new the app's copy is", () => {
    const { data } = JSON.parse(writtenAgo(86_400));
    const page = text(render(saveText(data, { lastUpdated: Date.now() })));
    expect(page).toContain("written 1d ago");
  });

  it("the missing Observations with their roll, map and place", () => {
    const page = text(render(saveText(), "observations"));
    expect(page).toContain(
      "3 open Observations missing: Unblinking Eye, Coralcave Coral, Monster Decoy"
    );
    expect(page).toContain(
      "Coralcave Coral roll 100 or more Coralcave Outskirts, World 7 on the World 7 map at 450, 122"
    );
    expect(page).toContain(
      "Monster Decoy roll 101 or more Deep End of the Koipond, World 7"
    );
  });

  it("the way to a map without a point on the world map", () => {
    const save = saveText(research((key) => (key[2]![13] = 0)));
    expect(text(render(save, "observations"))).toContain(
      "Mummy Memorial, World 2 not on the world map: by the portal from Sands of Time"
    );
  });

  it("every open Observation with its Insight and Lenses", () => {
    const html = render();
    expect(html.match(/data-observation="/g)).toHaveLength(29);
    expect(html).toContain("Ominous Signage: Insight 16,");
    expect(html).toContain("Unblinking Eye: not found, needs a roll of 100");
    expect(text(html)).toContain(
      "14 Lenses: 6 Magnifying Glasses, 4 Kaleidoscopes, 4 Optical Monocles"
    );
    // One chip a Lens, and three in the legend.
    expect(html.match(/rounded-full border/g)).toHaveLength(14 + 3);
  });

  it("a Lens beside every Observation", () => {
    const save = saveText(research((key) => (key[5]![2] = -1)));
    expect(text(render(save))).toContain(
      "1 Lens lies beside every Observation and earns nothing"
    );
  });

  it("Lenses that wait for the Research screen to be opened", () => {
    expect(text(render())).not.toContain("more wait");
    // No slot has a kind yet; the level and the grid give at least 10.
    const page = text(render(saveText(research((key) => (key[7]![7] = 0)))));
    expect(page).toContain("No Lens in the Save");
    expect(page).toContain("10 more wait for the Research screen");
  });

  it("an Observation not found as such, also when it is not open", () => {
    const html = render(
      saveText({ ...research((key) => (key[2]![20] = 0)), ...atLevel(20) })
    );
    expect(html).toContain(
      "Stalagtite: not found; not open at this Research level"
    );
  });

  it("the Research grid with its levels and Grid shapes", () => {
    const html = render(saveText(), "shapes");
    expect(html.match(/data-square="/g)).toHaveLength(SQUARES.size);
    expect(html).toContain("L8 Optical Monocle: level 4 of 4");
    expect(html).toMatch(/data-shape="0" data-square="31"/);
    expect(text(html)).toContain("Purple Diamond +25%");
    expect(html).not.toContain("data-takes-point");
  });

  it("the Grid squares that take another level", () => {
    const html = render(saveText(), "buy");
    // Square 48 is at 0 of 4 beside bought ones; 210 has no bought neighbour
    // but a level of its own; 110 is at its highest level.
    expect(html).toMatch(/data-square="48" data-takes-point/);
    expect(html).not.toMatch(/data-square="110" data-takes-point/);
    expect(text(html)).toContain("I10 Materials Science 0/4");
  });
});

describe("the Observation trip", () => {
  const NOW = 1_800_000_000_000;
  /** Received a minute before NOW; the game's own clock is hours behind. */
  const glance = readGlance(saveText({}, { lastUpdated: NOW - 60_000 }))!;
  const seen: ResearchTripState = {
    rolls: null,
    notSeen: [],
    found: [],
  };

  it("has a button that says a roll cannot be taken back", () => {
    const page = text(render());
    expect(page).toContain("use all rolls: a roll cannot be taken back");
    expect(page).toContain("takes the active character off its map");
  });

  it("says why there is none", () => {
    const save = saveText(research((key) => (key[7]![2] = 0)));
    expect(text(render(save))).toContain("nothing to do now: no roll left");
  });

  it("says nothing of today by a Save kept from before", () => {
    const save = saveText(research((key) => (key[7]![2] = 0)));
    const page = text(render(save, undefined, { isKept: true }));
    expect(page).toContain("by the game's clock, and kept from before");
    expect(page).toContain(
      "Observation rolls left today: not known until a new Save comes"
    );
    expect(page).not.toContain("no roll left");
    expect(page).not.toContain("new rolls");
    expect(text(render(save))).not.toContain("kept from before");
  });

  it("names what is left out and why", () => {
    const save = saveText(research((key) => (key[2]![13] = 0)));
    expect(text(render(save, "observations"))).toContain(
      "left out: yours to find"
    );
    const kills = JSON.parse(sampleSave.data.KLA_2) as number[][];
    kills[310]![0] = 5;
    const closed = saveText({ KLA_2: JSON.stringify(kills) });
    expect(text(render(closed, "observations"))).toContain(
      "left out: the active character has not opened the way to it"
    );
  });

  it("takes the rolls the last trip saw until a Save is newer", () => {
    const rolls = { left: 0, seenAt: NOW - 1000, until: NOW + 1000 };
    const { rollsLeft, noTrip } = tripNow(glance, { ...seen, rolls }, NOW);
    expect([rollsLeft, noTrip]).toEqual([0, "no-rolls"]);
    const before = { ...rolls, seenAt: NOW - 600_000 };
    const newer = tripNow(glance, { ...seen, rolls: before }, NOW);
    expect(newer.rollsLeft).toBe(8);
    const reset = { ...rolls, until: NOW - 1 };
    expect(tripNow(glance, { ...seen, rolls: reset }, NOW).rollsLeft).toBe(8);
  });

  it("names the map whose sparkles were not seen, until the reset", () => {
    const notSeen = [{ character: 2, observation: 26, until: NOW + 1000 }];
    const trip = tripNow(glance, { ...seen, notSeen }, NOW);
    const html = renderToStaticMarkup(
      createElement(TripAction, { trip, button: null })
    );
    expect(text(html)).toContain(
      "a trip today got no roll on Coralcave Outskirts"
    );
    const after = tripNow(glance, { ...seen, notSeen }, NOW + 2000);
    expect(after.missing.every(({ notOnTrip }) => notOnTrip === null)).toBe(
      true
    );
  });

  it("drops one that was found since", () => {
    const { missing } = tripNow(glance, { ...seen, found: [27] }, NOW);
    expect(missing.map(({ observation }) => observation)).toEqual([26, 28]);
  });
});

describe("what shows only when it applies", () => {
  it("nothing on a character that is behind: the level is the account's", () => {
    const page = text(render(saveText(oneAtLevel(70, 5))));
    expect(page).toContain("Research level 70");
    expect(page).not.toContain("higher Research level");
  });

  it("Research level 0, with nothing open", () => {
    expect(text(render())).not.toContain("Research level 0");
    const page = text(render(saveText(atLevel(0))));
    expect(page).toContain("The Research level is 0");
    expect(page).toContain("No Observation is known to be open");
  });

  it("turning not used, from level 90", () => {
    expect(text(render(saveText(atLevel(89))))).not.toContain("turning");
    expect(text(render(saveText(atLevel(90))))).toContain(
      "The app leaves turning out"
    );
  });

  it("a value counted as 0, by name", () => {
    const page = text(render());
    expect(page).toContain("18 bonuses counted as 0");
    expect(page).toContain("Event 33, Minehead 2,");
    expect(page).toContain("Research Points left: not known");
    const glance = readGlance(saveText())!;
    const known = renderToStaticMarkup(
      createElement(ResearchView, {
        state: {
          kind: "ready",
          glance: { ...glance, countedAsZero: [], pointsLeft: 11 },
          newer: false,
          isKept: false,
          rate: NO_RATE,
        },
        ...MAIN,
        plan: { kind: "planning" },
      })
    );
    expect(text(known)).not.toContain("counted as 0");
    expect(text(known)).toContain("11 Research Points left");
  });

  it("companions as 0 only without a companion list", () => {
    const unlisted = text(render(saveText({}, { companion: null })));
    expect(unlisted).toContain("21 bonuses counted as 0");
    expect(unlisted).toContain("Companion 153, ");
    // The Sample Save's list is empty: none is owned.
    expect(text(render())).not.toContain("Companion 153");
  });

  it("Quest115 items in the chest", () => {
    expect(text(render())).not.toContain("Quest115");
    const chest = { ChestOrder: ["Quest115"], ChestQuantity: [4] };
    expect(text(render(saveText(chest)))).toContain(
      "4 items in the chest (Quest115)"
    );
    expect(text(render(saveText({ ChestOrder: undefined })))).toContain(
      "The chest is not in the Save"
    );
  });
});

const inputOf = (rawJson = saveText()) => {
  const { saved, shapePlaces } = readGlance(rawJson)!;
  const { account } = saved!;
  return {
    account,
    multiplier: assumedMultiplier(account, null),
    shapes: shapePlaces,
  };
};
const ANSWER = planJob(inputOf());
const planned = (edit: Partial<PlanAnswer> = {}): LensPlanState => ({
  kind: "ready",
  answer: { ...ANSWER, ...edit },
});

describe("the Lens plan", () => {
  const views = (html: string) =>
    [
      ...html.matchAll(
        /<button aria-pressed="(\w+)"[^>]*data-view="(\w+)"( disabled="")?/g
      ),
    ].map(([, pressed, view, disabled]) => [
      view,
      pressed === "true",
      disabled === undefined,
    ]);
  const chips = (html: string, change: string) =>
    html.match(new RegExp(`data-lens="${change}"`, "g"))?.length ?? 0;

  it("is pending at first: the board shows today, and nothing else can be picked", () => {
    const html = render();
    expect(views(html)).toEqual([
      ["today", true, true],
      ["changes", false, false],
      ["after", false, false],
    ]);
    expect(text(html)).toContain("planning…");
    expect(chips(html, "leaves") + chips(html, "arrives")).toBe(0);
  });

  it("starts on the changes: what stays, leaves and arrives", () => {
    const html = render(saveText(), "lenses", { plan: planned() });
    expect(views(html)).toEqual([
      ["today", false, true],
      ["changes", true, true],
      ["after", false, true],
    ]);
    const { moves } = ANSWER.lenses;
    expect(moves).toBeGreaterThan(0);
    expect(chips(html, "arrives")).toBe(moves);
    expect(chips(html, "leaves")).toBe(moves);
    // The legend has one of each kind.
    expect(chips(html, "stays")).toBe(14 - moves + 3);
  });

  it("shows either layout alone", () => {
    const on = (viewed: LayoutView, name: string) =>
      render(saveText(), "lenses", { plan: planned(), viewed })
        .split("data-observation=")
        .find((tile) => tile.includes(`title="${name}:`))!
        .match(/title="Optical Monocle"/g)?.length ?? 0;
    const monocles = (
      lenses: readonly { kind: unknown; observation: number | null }[]
    ) =>
      OBSERVATIONS.map(
        (_, o) =>
          lenses.filter(
            ({ kind, observation }) =>
              kind === "opticalMonocle" && observation === o
          ).length
      );
    const [today, after] = [
      monocles(inputOf().account.lenses),
      monocles(ANSWER.lenses.lenses),
    ];
    const [from, to] = [-1, 1].map((change) =>
      today.findIndex((n, o) => Math.sign(after[o]! - n) === change)
    );
    for (const o of [from!, to!]) {
      const { name } = OBSERVATIONS[o]!;
      expect(on("today", name)).toBe(today[o]!);
      expect(on("after", name)).toBe(after[o]!);
    }
  });

  it("gives its gains at once and over 7 days, and why", () => {
    const page = text(
      render(saveText(), "lenses", {
        plan: planned({
          lenses: {
            ...ANSWER.lenses,
            atOnce: -0.01,
            in7Days: 0.048,
            missing: ["jelly7"],
          },
        }),
      })
    );
    expect(page).toContain(`Move ${ANSWER.lenses.moves} of 14 Lenses`);
    expect(page).toContain(
      "at once −1% EXP (estimate) · over 7 days +4.8% EXP (estimate), if left alone"
    );
    expect(page).toContain(
      "the layout that earns the most over the next 7 days"
    );
    expect(page).toContain("1 bonus counts as 0: Jelly 7");
    expect(page).toContain("lower at first on purpose");
  });

  it("marks today's gain as an estimate too while a bonus it needs is missing", () => {
    const page = text(render(saveText(), "lenses", { plan: planned() }));
    expect(ANSWER.lenses.missing).toContain("emporium46");
    expect(page).toMatch(/at once \+[\d.]+% EXP \(estimate\)/);
  });

  it("says that every Lens stays when nothing is worth a move", () => {
    const stay = {
      ...ANSWER.lenses,
      lenses: inputOf().account.lenses,
      moves: 0,
    };
    const page = text(
      render(saveText(), "lenses", {
        plan: planned({ lenses: { ...stay, lenses: [...stay.lenses] } }),
      })
    );
    expect(page).toContain("Every Lens stays");
  });
});

describe("the buys", () => {
  /** The Sample Save's row open, with this many points to spend. */
  const withPoints = (
    points: number,
    { viewed, ...edit }: Partial<BuyAnswer> & { viewed?: LayoutView } = {}
  ): string => {
    const buys = buyModule.planBuys({
      ...inputOf(),
      additiveMeasured: false,
      points,
    });
    return render(saveText(), "buy", {
      viewed,
      plan: planned({ buys: { points, ...buys, ...edit } }),
    });
  };
  const lines = (html: string) =>
    [...html.matchAll(/<li[^>]*data-buy=.*?<\/li>/g)].map(([line]) =>
      text(line).trim()
    );
  const numbers = (html: string) =>
    [
      ...html.matchAll(
        /data-square="(\d+)"(?:(?!data-square=).)*?data-numbers="([^"]+)"/g
      ),
    ].map(([, square, places]) => [Number(square), places]);

  it("wait for the plan: the grid shows today, and what takes a level", () => {
    const html = render(saveText(), "buy");
    expect(text(html)).toContain("planning…");
    expect(html).toMatch(/data-view="changes" disabled=""/);
    expect(numbers(html)).toEqual([]);
  });

  it("are listed in order, each with its reason and its gain or no EXP", () => {
    const html = withPoints(11);
    expect(text(html)).toContain(
      "Buy 11 levels: I10 to 1, L9 to 2, J6 to 4, J3 to 4, I3 to 2, I5 to 1"
    );
    expect(lines(html)).toEqual([
      "1 I10 Materials Science 0 → 1 opens something, or its bonus grows every day · no EXP",
      "2 L9 Powered Down Research 1 → 2 more Research while the game is closed · no EXP",
      "3–5 J6 Mr Minehead Linguistics 1 → 4 World 7 minigame that pays back into Research · no EXP",
      "6–8 J3 Sushi Station Linguistics 1 → 4 World 7 minigame that pays back into Research · no EXP",
      "9–10 I3 Shakin' It 0 → 2 World 7 minigame that pays back into Research · no EXP",
      "11 I5 More of that Minehead Money Pls 0 → 1 World 7 minigame that pays back into Research · no EXP",
    ]);
  });

  it("are what the button would buy by this Save, and planned again by the Script", () => {
    const page = text(withPoints(4));
    expect(page).toContain("a point cannot be taken back");
    expect(page).toContain(
      "by this Save it would buy the 4 levels of this row in their order. The Script plans the list again, from the Research Points on screen"
    );
  });

  it("say so while they are planned, or with no point", () => {
    expect(text(render(saveText(), "buy"))).toContain(
      "The Script plans the list itself"
    );
    expect(text(withPoints(0))).toContain("nothing to buy by this Save");
  });

  it("give each reason a line of its own", () => {
    const buy = { square: 129, wayTo: null, gain: null };
    const html = withPoints(2, {
      buys: [
        { ...buy, level: 1, why: "opensMinehead" },
        { ...buy, level: 2, why: "minigame" },
      ],
    });
    expect(lines(html)).toHaveLength(2);
    expect(numbers(html)).toEqual([[129, "1, 2"]]);
  });

  it("are numbered on the grid, and done on the grid after them", () => {
    expect(numbers(withPoints(11))).toEqual([
      [48, "1"],
      [71, "2"],
      [129, "3–5"],
      [148, "11"],
      [188, "9–10"],
      [189, "6–8"],
    ]);
    const after = withPoints(11, { viewed: "after" });
    expect(numbers(after)).toEqual([]);
    expect(after).toContain("J6 Mr Minehead Linguistics: level 4 of 4");
    expect(withPoints(11, { viewed: "today" })).toContain(
      "J6 Mr Minehead Linguistics: level 1 of 4"
    );
  });

  it("are only the next ones while the points are not known", () => {
    const page = text(render(saveText(), "buy", { plan: planned() }));
    expect(ANSWER.buys.points).toBeNull();
    expect(page).toContain("Next 10 levels: I10 to 1,");
    expect(page).toContain("How many Research Points are left is not known");
  });

  it("give an EXP square's gain, the way to it, and that it is an estimate", () => {
    const saved = saveText(
      research((key) => {
        for (const square of [31, 51]) {
          key[0]![square] = 0;
        }
      })
    );
    const html = render(saved, "buy", {
      plan: { kind: "ready", answer: planJob(inputOf(saved)) },
    });
    expect(
      lines(html).some((line) => /EXP square · .*% EXP a point/.test(line))
    ).toBe(true);
    expect(text(html)).toContain("the order is an estimate");
    expect(text(html)).toMatch(/\d+ bonuses count as 0: .*Emporium 46/);
    // With every EXP square at its maximum no gain orders anything.
    expect(text(withPoints(11))).not.toContain("an estimate");
  });

  it("name what is passed over with its condition, and what the order does not know", () => {
    const page = text(
      withPoints(11, {
        passedOver: [
          { square: 128, condition: "loreBoss7", known: true },
          { square: 105, condition: "boat400", known: false },
        ],
        unknown: [30],
      })
    );
    expect(page).toContain(
      "I6 Eclectic Sigils is passed over: it does nothing without Lore Boss 7 beaten in Spelunking."
    );
    expect(page).toContain(
      "a Sailing boat at level 400, and the Save does not say whether you have it."
    );
    expect(page).toContain("K11 (a name this app does not know) is not in the");
  });

  it("say why points stay unspent, or that there are none", () => {
    const idle = [
      { square: 128, condition: "loreBoss7", known: true },
    ] as const;
    const page = text(withPoints(5, { buys: [], passedOver: [...idle] }));
    expect(page).toContain("Nothing to buy: what is left does nothing yet");
    expect(page).toContain("5 Research Points stay unspent");
    expect(text(withPoints(0))).toContain("No Research Point to spend");
  });
});

describe("EXP per hour", () => {
  it("is not measured before two Saves fit", () => {
    expect(text(render())).toContain("EXP per hour: not measured yet");
  });

  it("is shown with how and when it was measured", () => {
    const rate: RateWatch = {
      ...NO_RATE,
      measured: {
        perHour: 13_305_367,
        multiplier: 779.668,
        at: Date.now() - 120_000,
        seconds: 240,
      },
    };
    const page = (watch: RateWatch) =>
      text(render(saveText(), undefined, { rate: watch }));
    expect(page(rate)).toContain(
      "EXP per hour: 13,305,367, from two Saves 4 min apart, the later written 2m ago"
    );
    expect(page(rate)).not.toContain("changed since");
    expect(page({ ...rate, changedSince: true })).toContain("changed since");
  });
});

describe("planning off the page's thread", () => {
  const planner = createResearchPlanner();
  afterAll(() => planner.dispose());

  it("plans nothing in the render", () => {
    const plan = spyOn(planModule, "planWeekLenses");
    const buy = spyOn(buyModule, "planBuys");
    try {
      render(saveText(), "lenses", { plan: planned() });
      render(saveText(), "buy", { plan: planned() });
      renderToStaticMarkup(
        createElement(ResearchPage, { rawJson: saveText(), ...MAIN })
      );
      expect(plan).not.toHaveBeenCalled();
      expect(buy).not.toHaveBeenCalled();
    } finally {
      plan.mockRestore();
      buy.mockRestore();
    }
  });

  it("gives the same plan as in place, and plans nothing here", async () => {
    // Three Observations and three Lenses, so each of its plans is cheap.
    const { account, ...rest } = inputOf();
    const small = {
      ...rest,
      account: {
        ...account,
        observations: account.observations.map((observation, o) => ({
          ...observation,
          found: o < 3,
        })),
        lenses: (
          ["magnifyingGlass", "opticalMonocle", "kaleidoscope"] as const
        ).map((kind) => ({ kind, observation: null })),
      },
    };
    const here = planJob(small);
    expect(here.lenses.moves).toBe(3);
    await planner.ask(small); // the worker is up
    const plan = spyOn(planModule, "planWeekLenses");
    const buy = spyOn(buyModule, "planBuys");
    try {
      expect(await planner.ask(small)).toEqual(here);
      expect(plan).not.toHaveBeenCalled();
      expect(buy).not.toHaveBeenCalled();
    } finally {
      plan.mockRestore();
      buy.mockRestore();
    }
  });
});

describe("without anything to show", () => {
  const page = (rawJson: string) =>
    text(
      renderToStaticMarkup(createElement(ResearchPage, { rawJson, ...MAIN }))
    );

  it("says that there is no Save", () => {
    expect(page("")).toContain("no Save yet");
  });

  it("says that a Save holds no Research", () => {
    expect(text(render(saveText({ Research: "" })))).toContain(
      "this Save holds no Research"
    );
  });
});

describe("reading the Save off the page's thread", () => {
  const reader = createGlanceReader();
  afterAll(() => reader.dispose());
  let spy: ReturnType<typeof spyOn> | undefined;
  afterEach(() => {
    spy?.mockRestore();
    spy = undefined;
  });

  it("paints at once and reads nothing in the render", () => {
    const save = saveText();
    spy = spyOn(parserModule, "parseResearch");
    const parse = spyOn(JSON, "parse");
    try {
      const html = renderToStaticMarkup(
        createElement(ResearchPage, { rawJson: save, ...MAIN })
      );
      expect(html).toContain("reading Research from the Save");
      expect(parse).not.toHaveBeenCalled();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it("gives the same glance as in place, and parses nothing here", async () => {
    const save = saveText();
    const here = readGlance(save);
    await reader.ask(save); // the worker is up
    spy = spyOn(parserModule, "parseResearch");
    expect(await reader.ask(save)).toEqual(here);
    expect(spy).not.toHaveBeenCalled();
  });

  it("reads it in place where no worker can start", async () => {
    const save = saveText();
    const expected = readGlance(save);
    const { Worker } = globalThis;
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      const inPlace = createGlanceReader();
      spy = spyOn(parserModule, "parseResearch");
      const answer = inPlace.ask(save);
      expect(spy).not.toHaveBeenCalled(); // the page paints first
      expect(await answer).toEqual(expected);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.Worker = Worker;
      warn.mockRestore();
    }
  });

  it("refuses a Save that is not JSON", async () => {
    await expect(reader.ask("{")).rejects.toThrow();
  });
});

describe("the lenses mode's button", () => {
  it("says what it places", () => {
    const row = text(render()).replace(/\s+/g, " ");
    expect(row).toContain(LENSES_LABEL);
    expect(row).toContain("the Lenses that earn the most over the next 7 days");
  });

  it("says when it would do nothing", () => {
    const stays = planned({ lenses: { ...ANSWER.lenses, moves: 0 } });
    const page = (plan: LensPlanState) =>
      text(render(saveText(), "lenses", { plan }));
    expect(page(stays)).toContain("every Lens is in its place");
    expect(page(planned())).not.toContain("every Lens is in its place");
  });
});

describe("the rate read on the Research screen", () => {
  const { saved } = readGlance(saveText())!;
  const read = {
    character: 2,
    perHour: 13_305_367,
    multiplier: 13_305_367 / lensSum(saved!.account).value,
    at: Date.now(),
  };

  it("is what the page shows from then on", () => {
    const page = text(
      render(saveText(), undefined, { screen: screenRate(read, saved) })
    );
    expect(page).toContain(
      "EXP per hour: 13,305,367, read on the Research screen"
    );
    expect(page).not.toContain("not measured yet");
  });

  it("is not another character's", () => {
    expect(screenRate({ ...read, character: 3 }, saved)).toBeNull();
    expect(screenRate(null, saved)).toBeNull();
  });

  it("follows a later Save with other Lenses", () => {
    const later = {
      ...saved!,
      clock: read.at / 1000 + 60,
      account: { ...saved!.account, lenses: saved!.account.lenses.slice(1) },
    };
    const now = screenRate(read, later)!.now!;
    expect(now).toBeLessThan(read.perHour);
    expect(screenRate(read, { ...later, account: saved!.account })!.now).toBe(
      null
    );
  });
});
