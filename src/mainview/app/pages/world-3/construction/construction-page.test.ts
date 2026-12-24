// The Construction page rendered from the Sample Save (#512), and its reading
// of the Save off the page's thread (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as parserModule from "@/parsers/construction-save";
import * as rulesModule from "@/shared/construction/rules";
import { GEM_SHOP, type SavedCog } from "@/shared/construction/testing/sample";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { ConstructionPage, ConstructionView } from "./construction-page";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import type { RowKey } from "./rows";

/** The Sample Save's text, with keys of `data` replaced. */
const saveText = (data: Record<string, unknown> = {}): string =>
  JSON.stringify({ ...sampleSave, data: { ...sampleSave.data, ...data } });

/** Only these Cogs, by their place. */
const cogs = (own: Record<number, SavedCog>) => ({
  CogO: JSON.stringify(
    Array.from({ length: 252 }, (_, place) => own[place]?.name ?? "Blank")
  ),
  CogM: JSON.stringify(own),
});

/** Only these Cog slots locked, by what is filled. */
const locked = (filled: Record<number, unknown>, flags = [-1, -1, -1, -1]) => ({
  FlagU: JSON.stringify(
    Array.from({ length: 252 }, (_, slot) => filled[slot] ?? -11)
  ),
  FlagP: JSON.stringify(flags),
});

const NO_SIDE_COLUMNS = {
  Research: JSON.stringify([Array.from({ length: 240 }, () => 0)]),
};

/** World 2's town with its portal still shut, for every character. */
const NO_WAY_IN = Object.fromEntries(
  Object.keys(sampleSave.data)
    .filter((key) => key.startsWith("KLA_"))
    .map((key) => [
      key,
      JSON.stringify(Array.from({ length: 60 }, () => [1, 0, 0])),
    ])
);

const render = (
  data: Record<string, unknown> = {},
  opened?: RowKey | null,
  pointed?: number
): string => {
  const glance = readGlance(saveText(data));
  return renderToStaticMarkup(
    createElement(ConstructionView, {
      state:
        glance === null
          ? { kind: "no-construction" }
          : { kind: "ready", glance, newer: false },
      opened,
      pointed,
    })
  );
};

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1")
    .trim();

/** What the page says of the place pointed at. */
const words = (data: Record<string, unknown>, place: number): string =>
  text(
    /<p[^>]*data-words[^>]*>(.*?)<\/p>/.exec(render(data, "board", place))![1]!
  );

const tags = (html: string, attribute: string): string[] =>
  html.match(new RegExp(`<\\w+[^>]*\\b${attribute}="[^>]*>`, "g")) ?? [];

const lit = (html: string): number[] =>
  tags(html, "data-lit").map((tag) =>
    Number(/data-place="(\d+)"/.exec(tag)![1])
  );

describe("the head", () => {
  // The rates at which the game filled Buildings and Flags: 1.03775e18 and
  // 1.585659e16; the EXP is the sum the game wrote for its characters.
  it("shows the three rates as the Save has them", () => {
    const page = text(render(GEM_SHOP));
    expect(page).toContain("build rate, per hour 1038Q");
    expect(page).toContain("Construction EXP, per hour 7957Q");
    expect(page).toContain("Flaggy rate, per hour 16Q");
    expect(page).not.toContain("at least");
  });

  it("calls the Flaggy rate a least one while the gem shop is unknown", () => {
    const page = text(render());
    expect(page).toContain(
      "Flaggy rate, per hour at least 3965T the gem shop's part is unknown"
    );
    expect(page).toContain("build rate, per hour 1038Q");
  });

  it("calls every rate a least one while a Cog on the board is unreadable", () => {
    const page = text(
      render({ ...GEM_SHOP, ...cogs({ 1: { name: "Cog0A00", a: "x" } }) })
    );
    expect(page.match(/at least 0 some Cogs cannot be read/g)).toHaveLength(3);
  });

  it("does not doubt a rate for a Cog on a Spare place", () => {
    expect(
      text(
        render({ ...GEM_SHOP, ...cogs({ 120: { name: "Cog0A00", a: "x" } }) })
      )
    ).not.toContain("at least");
  });
});

describe("the rows", () => {
  const rows = (html: string) =>
    [...html.matchAll(/data-row="(\w+)"><button aria-expanded="(\w+)"/g)].map(
      ([, row, open]) => [row, open]
    );

  it("are the Flags and the Cog board, one open at a time", () => {
    expect(rows(render())).toEqual([
      ["flags", "false"],
      ["board", "true"],
    ]);
    expect(rows(render({}, "flags"))).toEqual([
      ["flags", "true"],
      ["board", "false"],
    ]);
    expect(render({}, "flags")).not.toContain("data-place");
    expect(render()).not.toContain("data-slot");
  });

  it("say what lies on the board", () => {
    expect(text(render({}, null))).toContain(
      "96 Cogs lie on the Cog board, 2 characters among them 18 Small cogs in the Side columns"
    );
  });
});

describe("the Cog board", () => {
  it("has its 96 places, both Side columns and the Flags", () => {
    const html = render();
    expect(tags(html, "data-place")).toHaveLength(96 + 24);
    expect(tags(html, "data-flag")).toHaveLength(4);
    expect(tags(html, "data-lock")).toHaveLength(5);
  });

  it("lights up the places a Cog boosts and counts the characters there", () => {
    const html = render({}, "board", 44);
    expect(lit(html)).toEqual([20, 31, 32, 33, 42, 43, 45, 46, 55, 56, 57, 68]);
    expect(words({}, 44)).toBe(
      "Yang Cog. (row 4, column 9) Raises the build rate by 167% and the Construction EXP by 207% for the 12 places within 2 steps. It reaches 1 character."
    );
  });

  it("says when a boost reaches no character", () => {
    expect(
      words(
        cogs({
          0: { name: "CogCry2A00co", f: 86, h: "column" },
          12: { name: "Cog0A00", a: 5 },
        }),
        0
      )
    ).toContain("It reaches no character, so its boost does nothing here.");
  });

  it("does not call a boost on other Cogs' own rates nothing", () => {
    const own = {
      0: { name: "Cog1A00ad", e: 10, h: "adjacent" },
      1: { name: "Cog0A00", a: 5 },
      12: { name: "Cog0A00", d: 5 },
    };
    expect(words(cogs(own), 0)).toContain(
      "It reaches no character, only the rates of 1 other Cog."
    );
  });

  it("says whether a boost on Flags reaches one", () => {
    const own = cogs({ 5: { name: "Cog3A00le", j: 30, h: "left" } });
    expect(
      words({ ...own, ...locked({ 4: 0 }, [4, -1, -1, -1]) }, 5)
    ).toContain(
      "Raises the fill of Flags by 30% for the 6 places left of it. 1 Flag stands there."
    );
    expect(words({ ...own, ...locked({ 4: 0 }) }, 5)).toContain(
      "No Flag stands there, so that boost does nothing here."
    );
  });

  it("says what a character gives and is boosted by", () => {
    const own = cogs({
      0: { name: "Player_Hero1", a: 1000, b: 300, c: 10 },
      1: { name: "Cog3A00le", f: 100, h: "left" },
      20: { name: "Cog3A00", d: 50 },
    });
    expect(words(own, 0)).toBe(
      "Hero1, a character. (row 1, column 1) By itself it gives 1K build rate, 10 Flaggy rate and 100 Construction EXP an hour. The Cogs around it add 100% Construction EXP."
    );
    expect(words(own, 20)).toBe(
      "Ulti Cog. (row 2, column 9) Boosts no other Cog. Adds 50% to the Construction EXP of every character."
    );
  });

  it("knows an Excogia from pieces that lie apart", () => {
    expect(words({}, 73)).toContain("Excogia");
    expect(words({}, 73)).toContain("It reaches 2 characters.");
    expect(lit(render({}, "board", 73))).toHaveLength(92);
    const apart = cogs({ 0: { name: "CogZA00" }, 2: { name: "CogZA01" } });
    expect(words(apart, 0)).toContain(
      "Yin Cog. (row 1, column 1) Boosts nothing"
    );
  });

  it("says what a Small cog adds", () => {
    // Tier 10 for the Flaggy rate: 11,480% (the doc's table).
    expect(words({}, 236)).toBe(
      "Small cog, tier 10. (left Side column, place 9) Raises the Flaggy rate of all characters by 11,480%, added up with the other Small cogs of its kind. Its place in the Side columns does not matter."
    );
  });

  it("says that a Cog's numbers cannot be read", () => {
    const own = cogs({ 0: { name: "Cog3A00", h: "spiral", e: 50 } });
    expect(words(own, 0)).toContain("Some of its numbers cannot be read");
    expect(words(own, 0)).not.toContain("Boosts no other Cog");
  });

  it("gives the reason in place of the Side columns while they are locked", () => {
    const html = render(NO_SIDE_COLUMNS);
    expect(tags(html, "data-place")).toHaveLength(96);
    expect(text(html)).toContain("The Side columns are locked: they open with");
  });
});

describe("the Flags", () => {
  it("open to every locked place with price, share filled and time", () => {
    const html = render(GEM_SHOP, "flags");
    expect(tags(html, "data-slot")).toHaveLength(5);
    const page = text(html);
    expect(page).toContain("5 Cog slots are locked 4 Flags stand");
    // 16 months and 583 years, from the research of #469
    expect(page).toContain(
      "right Side column, place 8 ⚑ Flag 262QQ 30.6% about 16 months"
    );
    expect(page).toMatch(/right Side column, place 12 \S+ 0% about 58\d years/);
  });

  it("give only the longest time while the Flaggy rate is a least one", () => {
    const page = text(render({}, "flags"));
    expect(page).toContain("30.6% at most 5 years");
    expect(page).not.toContain("about 5 years");
  });

  it("round no time down to nothing", () => {
    expect(
      text(render({ ...GEM_SHOP, ...locked({ 28: 0 }) }, "flags"))
    ).toContain("25 0% under a minute");
  });

  it("mark a full one, also while the row is closed", () => {
    const full = locked({ 5: 40_000, 13: 10 }, [5, 13, -1, -1]);
    const html = render({ ...GEM_SHOP, ...full }, "flags");
    expect(tags(html, "data-full")).toHaveLength(1);
    expect(text(html)).toContain(
      "row 1, column 6 ⚑ Flag 31.3K full once the Cog tab is open"
    );
    expect(text(render(full, null))).toContain(
      "1 Flag is full: open the Cog tab"
    );
    expect(tags(render(full), "data-lock").join()).toContain(
      'data-lock="full"'
    );
  });

  it("have no time with a Flaggy rate of 0, and none known with a least one of 0", () => {
    const none = { ...cogs({}), ...locked({ 5: 0 }) };
    expect(text(render({ ...GEM_SHOP, ...none }, "flags"))).toContain(
      "never: the Flaggy rate is 0"
    );
    const page = text(render(none, "flags"));
    expect(page).toContain("0% unknown");
    expect(page).not.toContain("never: ");
  });

  it("have nothing left to fill with every Cog slot open", () => {
    const html = render(locked({}), "flags");
    expect(text(html)).toContain(
      "Every Cog slot is open, so Flags have nothing left to fill."
    );
    expect(html).not.toContain('<th class="font-normal">price');
  });

  it("wait for the Side columns when only those are left", () => {
    const page = text(
      render({ ...locked({ 96: 0 }), ...NO_SIDE_COLUMNS }, "flags")
    );
    expect(page).toContain("Every Cog slot of the Cog board is open");
    expect(page).toContain("5M 0% Side columns locked");
  });

  it("name the places whose lock cannot be read", () => {
    const page = text(render(locked({ 5: "x" }), "flags"));
    expect(page).toContain("1 Cog slot cannot be read");
    expect(page).not.toContain("Every Cog slot is open");
  });
});

describe("an account without Construction", () => {
  it("sees why instead of empty parts", () => {
    const html = render({ ...cogs({}), ...NO_WAY_IN });
    expect(text(html)).toContain("Construction is locked.");
    expect(html).not.toContain("data-row");
    expect(html).not.toContain("data-rate");
  });

  it("still sees its Cogs when only the character played last has no way in", () => {
    const html = render(NO_WAY_IN);
    expect(html).toContain("data-row");
    expect(text(html)).toContain("has not opened the way to World 3");
  });

  it("reads so when the Save holds none", () => {
    expect(text(render({ CogO: "" }))).toContain(
      "this Save holds no Construction"
    );
    expect(
      text(
        renderToStaticMarkup(createElement(ConstructionPage, { rawJson: "" }))
      )
    ).toContain("no Save yet");
  });
});

it("a closed fold explains every kind of Cog", () => {
  const html = render();
  expect(html).toMatch(/<details class/);
  const fold = text(html.slice(html.indexOf("<details")));
  for (const kind of [
    "Player cog",
    "Nooby",
    "Decent",
    "Superb",
    "Ulti",
    "Jewel",
    "Yang",
    "Yin",
    "Excogia",
    "Small cog",
  ]) {
    expect(fold).toContain(kind);
  }
});

describe("the Save is read off the page's thread", () => {
  const reader = createGlanceReader();
  afterAll(() => reader.dispose());
  let spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) {
      spy.mockRestore();
    }
    spies = [];
  });
  const watch = () => {
    const parse = spyOn(parserModule, "parseConstructionSave");
    const lay = spyOn(rulesModule, "layCogs");
    spies.push(parse, lay);
    return { parse, lay };
  };

  it("paints at once, and neither parses nor counts in the render", () => {
    const save = saveText();
    const { parse, lay } = watch();
    const json = spyOn(JSON, "parse");
    spies.push(json);
    const html = renderToStaticMarkup(
      createElement(ConstructionPage, { rawJson: save })
    );
    expect(html).toContain("reading Construction from the Save");
    expect(json).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
    expect(lay).not.toHaveBeenCalled();
  });

  it("counts nothing in the render of a glance either", () => {
    const glance = readGlance(saveText())!;
    const { lay } = watch();
    renderToStaticMarkup(
      createElement(ConstructionView, {
        state: { kind: "ready", glance, newer: false },
        pointed: 44,
      })
    );
    expect(lay).not.toHaveBeenCalled();
  });

  it("answers from the worker as in place, with nothing done here", async () => {
    const save = saveText();
    const here = readGlance(save);
    await reader.ask(save); // the worker is up
    const { parse } = watch();
    expect(await reader.ask(save)).toEqual(here);
    expect(parse).not.toHaveBeenCalled();
  });

  it("reads it in place, after the paint, where no worker can start", async () => {
    const save = saveText();
    const expected = readGlance(save);
    const { Worker } = globalThis;
    spies.push(spyOn(console, "warn").mockImplementation(() => {}));
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      const inPlace = createGlanceReader();
      const { parse } = watch();
      const answer = inPlace.ask(save);
      expect(parse).not.toHaveBeenCalled();
      expect(await answer).toEqual(expected);
      expect(parse).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.Worker = Worker;
    }
  });

  it("refuses a Save that is not JSON", async () => {
    await expect(reader.ask("{")).rejects.toThrow();
  });
});
