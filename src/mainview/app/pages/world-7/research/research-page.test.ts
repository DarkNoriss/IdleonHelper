// The Research page rendered from the Sample Save (#405), and its reading of
// the Save off the page's thread (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as parserModule from "@/parsers/research";
import { SQUARES } from "@/shared/research/tables";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import type { JobKey } from "./jobs";
import { ResearchPage, ResearchView } from "./research-page";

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

/** `Lv0_<character>` at another Research level. */
const atLevel = (level: number, character = 2) => {
  const key = `Lv0_${character}` as "Lv0_2";
  const levels = [...sampleSave.data[key]];
  levels[20] = level;
  return { [key]: levels };
};

const render = (rawJson = saveText(), opened?: JobKey): string => {
  const glance = readGlance(rawJson);
  return renderToStaticMarkup(
    createElement(ResearchView, {
      state:
        glance === null
          ? { kind: "no-research" }
          : { kind: "ready", glance, newer: false },
      opened,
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

  it("are the page's only buttons: none does nothing", () => {
    expect(render().match(/<button/g)).toHaveLength(4);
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
      "3 open Observations missing: Coralcave Coral, Unblinking Eye, Monster Decoy"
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
      "Stalagtite: not found; not open to the active character"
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

describe("what shows only when it applies", () => {
  it("another character with a higher Research level", () => {
    expect(text(render())).not.toContain("has a higher Research level");
    expect(text(render(saveText(atLevel(70, 5))))).toContain(
      "Character 6 has a higher Research level: 70, the active one 68"
    );
  });

  it("Research level 0, with nothing open", () => {
    expect(text(render())).not.toContain("Research level 0");
    const page = text(render(saveText(atLevel(0))));
    expect(page).toContain("The active character is at Research level 0");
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
    expect(page).toContain("19 bonuses counted as 0");
    expect(page).toContain("Event 33, Minehead 2,");
    expect(page).toContain("Research Points left: not known");
    const glance = readGlance(saveText())!;
    const known = renderToStaticMarkup(
      createElement(ResearchView, {
        state: {
          kind: "ready",
          glance: { ...glance, countedAsZero: [], pointsLeft: 11 },
          newer: false,
        },
      })
    );
    expect(text(known)).not.toContain("counted as 0");
    expect(text(known)).toContain("11 Research Points left");
  });

  it("companions as 0 only without a companion list", () => {
    const unlisted = text(render(saveText({}, { companion: null })));
    expect(unlisted).toContain("22 bonuses counted as 0");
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

describe("without anything to show", () => {
  const page = (rawJson: string) =>
    text(renderToStaticMarkup(createElement(ResearchPage, { rawJson })));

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
        createElement(ResearchPage, { rawJson: save })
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
