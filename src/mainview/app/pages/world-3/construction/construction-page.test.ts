// The Construction page rendered from the Sample Save (#512, #513), and its reading
// of the Save off the page's thread (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as parserModule from "@/parsers/construction-save";
import * as rulesModule from "@/shared/construction/rules";
import { GEM_SHOP, type SavedCog } from "@/shared/construction/testing/sample";
import type { ListedCog } from "@/shared/construction/trash-list";
import type { BoardLaying, JewelCogsSeen } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import type { LayoutView } from "../../world-7/research/layout-switch";
import { type AutoView, NO_AUTO } from "./auto-view";
import { ConstructionPage, ConstructionView } from "./construction-page";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import type { RowKey } from "./rows";
import type { BoardPlanState } from "./use-board-plan";

/** When the app got the Save, and what the time is. */
const NOW = 1_800_000_000_000;

/** The Sample Save's text, with keys of `data` replaced. */
const saveText = (data: Record<string, unknown> = {}): string =>
  JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, ...data },
    lastUpdated: NOW,
  });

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

/** A plan that changes nothing, as the board is good as it is. */
const goodAsIs = (data: Record<string, unknown>): BoardPlanState => {
  const { today, locks } = readGlance(saveText(data))!;
  return {
    kind: "ready",
    plan: {
      weights: today.rates,
      measured: null,
      layout: today.layout,
      after: today,
      used: [],
      drags: [],
      staying: [],
      gain: 0,
      now: today.rates,
      planned: today.rates,
      hours: new Map(locks.map(({ slot, hours }) => [slot, hours!])),
    },
  };
};
const PAGE = { goal: "auto", onGoal: () => {}, now: NOW } as const;
const PLANNING: BoardPlanState = { kind: "planning" };

const render = (
  data: Record<string, unknown> = {},
  opened?: RowKey | null,
  pointed?: number,
  plan: BoardPlanState = PLANNING,
  viewed?: LayoutView
): string => {
  const glance = readGlance(saveText(data));
  return renderToStaticMarkup(
    createElement(ConstructionView, {
      state:
        glance === null
          ? { kind: "no-construction" }
          : { kind: "ready", glance, rawJson: "", newer: false },
      ...PAGE,
      plan,
      opened,
      viewed,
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

/** The three rates of the head. */
const head = (data: Record<string, unknown> = {}): string => {
  const html = render(data);
  return text(html.slice(0, html.indexOf("data-row")).split("<h2")[0]!);
};

const list = (length: number, values: Record<number, unknown>) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

/** Every Building at one level but these, all paid unless named. */
const tower = ({
  levels = {},
  unpaid = [],
  slots = [],
  progress = {},
  makers = [0, 0, 0, 0],
  others = 1,
}: {
  levels?: Record<number, unknown>;
  unpaid?: number[];
  slots?: number[];
  progress?: Record<number, number>;
  makers?: unknown[];
  others?: number;
}) => {
  const all = Array.from({ length: 27 }, (_, i) => levels[i] ?? others);
  return {
    Tower: JSON.stringify([
      ...all,
      ...all.map((level, i) =>
        unpaid.includes(i) ? Number(level) + 1 : level
      ),
      ...Array.from({ length: 8 }, (_, i) => slots[i] ?? -1),
      ...makers,
      ...list(27, progress),
    ]),
  };
};

/** The salts the account had (#464), all in the storage chest. */
const SALTS = {
  ChestOrder: JSON.stringify([1, 2, 3, 4, 5, 6].map((i) => `Refinery${i}`)),
  ChestQuantity: JSON.stringify([77, 10_088_508, 0, 21, 1_542_656, 441_079]),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      [`InventoryOrder_${i}`, '["Blank"]'],
      [`ItemQTY_${i}`, "[0]"],
    ]).flat()
  ),
};
/** All 8 Build slots, with the World 3 merit. */
const EIGHT_SLOTS = {
  GemItemsPurchased: JSON.stringify(list(200, { 117: 4, 118: 6 })),
};
const optLacc = (values: Record<number, unknown>) => ({
  OptLacc: JSON.stringify(list(600, { 311: "n", ...values })),
});

const part = (html: string, attribute: string, value: string | number) => {
  const from = html.indexOf(`${attribute}="${value}"`);
  if (from === -1) {
    return null;
  }
  const rest = html.slice(from + attribute.length + String(value).length + 3);
  const end = /<\/tr>|<\/li>|data-build-slot=|<table/.exec(rest);
  return text(`<i ${rest.slice(0, end?.index)}`.replace(/<[^>]*$/, ""));
};

describe("the head", () => {
  // The rates at which the game filled Buildings and Flags: 1.03775e18 and
  // 1.585659e16; the EXP is the sum the game wrote for its characters.
  it("shows the three rates as the Save has them", () => {
    const page = head(GEM_SHOP);
    expect(page).toContain("build rate, per hour 1038Q");
    expect(page).toContain("Construction EXP, per hour 7957Q");
    expect(page).toContain("Flaggy rate, per hour 16Q");
    expect(page).not.toContain("at least");
  });

  it("calls the Flaggy rate a least one while the gem shop is unknown", () => {
    const page = head();
    expect(page).toContain(
      "Flaggy rate, per hour at least 3965T the gem shop's part is unknown"
    );
    expect(page).toContain("build rate, per hour 1038Q");
  });

  it("calls every rate a least one while a Cog on the board is unreadable", () => {
    const page = head({
      ...GEM_SHOP,
      ...cogs({ 1: { name: "Cog0A00", a: "x" } }),
    });
    expect(page.match(/at least 0 some Cogs cannot be read/g)).toHaveLength(3);
  });

  it("does not doubt a rate for a Cog on a Spare place", () => {
    expect(
      head({ ...GEM_SHOP, ...cogs({ 120: { name: "Cog0A00", a: "x" } }) })
    ).not.toContain("at least");
  });
});

describe("the rows", () => {
  const rows = (html: string) =>
    [...html.matchAll(/data-row="(\w+)"><button aria-expanded="(\w+)"/g)].map(
      ([, row, open]) => [row, open]
    );

  it("are the five jobs in the order they are played, one open at a time", () => {
    expect(rows(render())).toEqual([
      ["buildings", "false"],
      ["flags", "false"],
      ["trash", "false"],
      ["board", "true"],
      ["collect", "false"],
    ]);
    expect(
      rows(render({}, "trash")).filter(([, open]) => open === "true")
    ).toEqual([["trash", "true"]]);
    expect(render({}, "flags")).not.toContain("data-place");
    expect(render()).not.toContain("data-slot");
  });

  it("say what lies on the board", () => {
    expect(text(render({}, null))).toContain(
      "96 Cogs lie on the Cog board, 2 characters among them planning… · 18 Small cogs in the Side columns"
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

describe("the Buildings", () => {
  const account = render(
    { ...SALTS, ...EIGHT_SLOTS, ...optLacc({}) },
    "buildings"
  );

  it("have the 8 Build slots with the Trimmed ones marked", () => {
    expect(tags(account, "data-build-slot")).toHaveLength(8);
    expect(part(account, "data-build-slot", 0)).toStartWith(
      "1 Trimmed Boulder Roller full"
    );
    // 73 hours by the research of #464.
    expect(part(account, "data-build-slot", 1)).toContain(
      "2 Trimmed Voidinator time to full: about 3 days"
    );
    expect(part(account, "data-build-slot", 3)).toContain("4 Trimmed");
  });

  it("do not state how many are Trimmed as a fact", () => {
    expect(part(account, "data-build-slot", 4)).toContain(
      "5 unknown whether Trimmed empty"
    );
    expect(text(account)).toContain("Trimmed slots: at least 4");
    expect(text(account)).toContain(
      "The Save proves 4 Trimmed slots; there may be more"
    );
  });

  it("mark Full Buildings and Unpaid levels, with what each waits for", () => {
    const states = tags(account, "data-building").map((tag) => [
      Number(/data-building="(\d+)"/.exec(tag)![1]),
      /data-state="(\w+)"/.exec(tag)![1],
    ]);
    const those = (state: string) =>
      states
        .flatMap(([building, is]) => (is === state ? [building as number] : []))
        .sort((a, b) => a - b);
    expect(those("full")).toEqual([11, 12, 16]);
    expect(those("unpaid")).toEqual([9, 10, 13, 14, 15, 19]);
    expect(those("open")).toEqual([17]);
    expect(part(account, "data-building", 15)).toBe(
      "Kraken Cosplayer 171 of 280 built Unpaid level: its salts (too few are there) 373 of salt 4"
    );
    expect(part(account, "data-building", 11)).toContain(
      "172 of 280 full Full Building: to be finished in the game, then its salts (they are there) 214 of salt 2"
    );
    expect(part(account, "data-building", 17)).toContain(
      "build rate; time to full: about 3 days"
    );
    expect(text(account)).toContain(
      "17 Buildings are at the highest level and not in this list"
    );
  });

  it("are named while the row is closed", () => {
    expect(text(render({}, null))).toContain(
      "3 Full Buildings and 6 Unpaid levels"
    );
  });

  it("wait for a Build slot or for the Building before them", () => {
    const html = render(
      { ...SALTS, ...EIGHT_SLOTS, ...tower({ levels: { 1: 0, 2: 0 } }) },
      "buildings"
    );
    expect(part(html, "data-building", 1)).toContain("a Build slot; time in");
    expect(part(html, "data-building", 2)).toContain(
      "the first level of Talent Book Library"
    );
  });

  it("leave the 8th Build slot to the Yellow Jellyfish", () => {
    const menagerie = JSON.stringify([
      list(30, {}),
      list(30, {}),
      list(30, { 12: 1 }),
      list(30, {}),
    ]);
    const html = render(
      { ...SALTS, ...EIGHT_SLOTS, Menagerie: menagerie },
      "buildings"
    );
    expect(part(html, "data-build-slot", 7)).toContain(
      "best empty, for the Yellow Jellyfish"
    );
  });

  it("show what the Save cannot give as unknown", () => {
    const html = render({}, "buildings");
    expect(part(html, "data-build-slot", 7)).toContain(
      "unknown whether you have it"
    );
    expect(part(html, "data-build-slot", 0)).toContain(
      "unknown what can go in"
    );
    expect(part(html, "data-building", 15)).toContain(
      "its salts (unknown whether they are there)"
    );
    const unread = text(
      render(tower({ levels: { 3: "x" }, others: 5 }), "buildings")
    );
    expect(unread).toContain(
      "does not give the level of 1 Building, not in this list: Salt Lick"
    );
    const none = render({ Tower: "" }, "buildings");
    expect(text(none)).toContain("The Buildings cannot be read");
    expect(part(none, "data-build-slot", 0)).toContain("unknown");
    expect(tags(none, "data-building")).toHaveLength(0);
  });
});

/** The words beside the button of a row, with every row closed. */
const pressed = (
  row: "flags" | "collect",
  data: Record<string, unknown>,
  jewelCogsSeen: JewelCogsSeen | null = null
): string => {
  const html = renderToStaticMarkup(
    createElement(ConstructionView, {
      state: {
        kind: "ready",
        glance: readGlance(saveText(data))!,
        newer: false,
        rawJson: "",
      },
      ...PAGE,
      plan: PLANNING,
      opened: null,
      buttons: { [row]: "THE BUTTON" },
      jewelCogsSeen,
    })
  );
  const from = html.indexOf(`data-action="${row}"`);
  return text(`<i ${html.slice(from, html.indexOf("</section>", from))}`);
};

describe("the collect button", () => {
  const taken = (n: number) => ({
    OptLacc: Array.from({ length: 701 }, (_, i) =>
      i === 414 ? n : i === 311 ? "n" : 0
    ),
  });

  it("says how many places it fills, and that it is for good", () => {
    expect(pressed("collect", taken(2))).toContain(
      "THE BUTTON Fills up to 8 Spare places and leaves 8 free. Takes the day's Jewel Cogs first, then others from the best maker down. A collected Cog cannot be put back."
    );
  });

  it("follows what the mode saw of the Jewel Cogs", () => {
    expect(
      pressed("collect", taken(2), { left: 0, seenAt: NOW + 60_000 })
    ).toContain("Takes Cogs from the best maker down");
  });

  it("says why it would do nothing", () => {
    expect(pressed("collect", {})).toContain("Does nothing: the Save does not");
  });
});

describe("the Cog board button", () => {
  const SAVED = NOW;
  const press = (
    plan: BoardPlanState,
    laying: BoardLaying | null = null,
    auto?: AutoView
  ): string => {
    const html = renderToStaticMarkup(
      createElement(ConstructionView, {
        state: {
          kind: "ready",
          glance: readGlance(saveText())!,
          newer: false,
          rawJson: "",
        },
        ...PAGE,
        plan,
        opened: null,
        buttons: {
          board: (goal, flagsStay) =>
            `LAY FOR ${goal}${flagsStay ? " WITH THE FLAGS LEFT" : ""}`,
        },
        laying,
        auto,
      })
    );
    const from = html.indexOf('data-action="board"');
    return text(`<i ${html.slice(from, html.indexOf("</section>", from))}`);
  };

  it("lays the board for the goal that is set", () => {
    expect(press(PLANNING)).toContain("LAY FOR auto Lays the best Cog board");
    // As the page plans it: the weights of Auto can hang on it.
    const flagsOff = {
      ...NO_AUTO,
      switches: { ...NO_AUTO.switches, flags: false },
    };
    expect(press(PLANNING, null, flagsOff)).toContain(
      "LAY FOR auto WITH THE FLAGS LEFT"
    );
  });

  it("says when it would move nothing", () => {
    expect(press(goodAsIs({}))).toContain("Moves nothing");
  });

  it("does not count the drags again that the Save does not show yet", () => {
    expect(
      press(PLANNING, { at: SAVED + 60_000, drags: 41, off: [] })
    ).toContain("The Script made 41 drags, which this Save does not show yet");
    expect(
      press(PLANNING, { at: SAVED - 60_000, drags: 41, off: [] })
    ).not.toContain("41");
  });

  it("gives both numbers when a total is off", () => {
    const off = [{ total: "buildRate", screen: 412, rules: 400 } as const];
    expect(press(PLANNING, { at: SAVED, drags: 0, off })).toContain(
      "No Cog was moved, as the game shows other totals than expected: build rate 412, expected 400."
    );
  });
});

describe("the trash button", () => {
  it("gets exactly the list, and says that a trashed Cog is gone", () => {
    const given: ListedCog[][] = [];
    const html = renderToStaticMarkup(
      createElement(ConstructionView, {
        state: {
          kind: "ready",
          glance: readGlance(saveText())!,
          newer: false,
          rawJson: "",
        },
        ...PAGE,
        plan: goodAsIs({}),
        opened: "trash",
        buttons: {
          trash: (_, list) => {
            given.push(list);
            return "TRASH";
          },
        },
      })
    );
    const shown = tags(html, "data-surplus").map((tag) =>
      Number(/data-surplus="(\d+)"/.exec(tag)![1])
    );
    expect(shown.length).toBeGreaterThan(0);
    expect(given.at(-1)!.map(({ place }) => place)).toEqual(shown);
    expect(text(html)).toContain(
      `TRASH Trashes the ${shown.length} Cogs of the list below, and no other. A trashed Cog is gone for good.`
    );
    expect(JSON.stringify(given)).not.toContain("Hero");
  });
});

describe("the Flags button", () => {
  const press = (data: Record<string, unknown>) => pressed("flags", data);

  it("says which Cog slot opens, and which Flag goes where", () => {
    // By price: 5, 4 and 7, 3, 1, 0
    const said = press(
      locked({ 5: 40_000, 4: 0, 7: 0, 3: 0, 1: 0, 0: 0 }, [5, 4, 7, 0])
    );
    expect(said).toContain(
      "THE BUTTON Opens the Cog tab, on which the game opens row 1, column 6. Takes a Flag off row 1, column 1. What it has filled stays. Places a Flag on row 1, column 4; row 1, column 2. Costs nothing."
    );
  });

  it("says when no Flag moves, or none has anything to do", () => {
    expect(press({})).toContain("Moves no Flag");
    expect(press(locked({}))).toContain(
      "Nothing to do: Every Cog slot is open"
    );
  });
});

describe("the Buildings button", () => {
  const press = (data: Record<string, unknown>, opened: RowKey | null) => {
    const given: unknown[] = [];
    const html = renderToStaticMarkup(
      createElement(ConstructionView, {
        state: {
          kind: "ready",
          glance: readGlance(saveText(data))!,
          newer: false,
          rawJson: "",
        },
        ...PAGE,
        plan: PLANNING,
        opened,
        buttons: {
          buildings: (levels) => {
            given.push(levels);
            return "THE BUTTON";
          },
        },
      })
    );
    const from = html.indexOf('data-action="buildings"');
    const said = text(
      `<i ${html.slice(from, html.indexOf("</section>", from))}`
    );
    return { given, said };
  };
  /** Boulder Roller is Full, the others are Unpaid; salt 1 is short. */
  const busy = {
    ...SALTS,
    ...tower({
      levels: { 5: 60, 9: 142, 11: 172, 12: 185, 16: 185 },
      unpaid: [9, 12, 16],
      progress: { 11: 1e30 },
      slots: [11],
      others: 5000,
    }),
  };

  it("says what it pays by kind and number, also while the row is closed", () => {
    const { given, said } = press(busy, null);
    expect(said).toContain(
      "THE BUTTON Pays 617 of salt 2 and 576 of salt 5, gone for good:"
    );
    expect(said).toContain(
      "Boulder Roller to level 173 (214 of salt 2), Frozone Malone to level 186 (403 of salt 2) and Poisonic Elder to level 186 (576 of salt 5)."
    );
    expect(said).not.toContain("Pulse Mage");
    expect(given).toEqual([
      [
        { building: 11, level: 173 },
        { building: 12, level: 186 },
        { building: 16, level: 186 },
      ],
    ]);
  });

  it("names all levels of a Building that fills within a minute", () => {
    const { given, said } = press(
      {
        ...SALTS,
        ...tower({ levels: { 5: 60, 25: 207 }, unpaid: [25], others: 5000 }),
      },
      null
    );
    expect(given).toEqual([[{ building: 25, level: 210 }]]);
    expect(said).toMatch(
      /Undead Shrine to level 210 \(3 levels, 2,\d{3} of salt 5\)/
    );
  });

  it("stays usable with nothing to pay, and says so", () => {
    const { given, said } = press(
      {
        ...SALTS,
        ...tower({ levels: { 5: 60, 9: 142 }, unpaid: [9], others: 5000 }),
      },
      "buildings"
    );
    expect(said).toContain("THE BUTTON Pays nothing");
    expect(given).toEqual([[]]);
  });
});

describe("the trash", () => {
  const same = { name: "Cog3A00", d: 100 };
  const board = Object.fromEntries(
    Array.from({ length: 96 }, (_, place) => [place, same])
  );

  it("opens to every Surplus Cog with its place and what it gives", () => {
    const data = cogs({
      ...board,
      108: same,
      109: { name: "Cog3A00", d: 200 },
      124: { name: "CogCry0A0", d: 50 },
    });
    const html = render(data, "trash", undefined, goodAsIs(data));
    expect(tags(html, "data-surplus")).toHaveLength(2);
    expect(part(html, "data-surplus", 108)).toBe(
      "page 1, place 1 Ulti Cog Adds 100% to the Construction EXP of every character."
    );
    expect(part(html, "data-surplus", 124)).toContain(
      "page 2, place 2 Topaz, a Jewel Cog"
    );
    const page = text(html);
    expect(page).toContain("2 Surplus Cogs 3 Cogs lie on Spare places");
    expect(page).toContain("A trashed Cog is gone for good.");
    expect(page).toContain("a Cog that the plan uses is not in it");
  });

  it("says so when the list is empty", () => {
    const data = cogs({ 108: same });
    const html = render(data, "trash", undefined, goodAsIs(data));
    expect(tags(html, "data-surplus")).toHaveLength(0);
    expect(text(html)).toContain("No Surplus Cogs 1 Cog lies on Spare places");
    expect(text(html)).toContain("The list is empty");
  });

  it("names the Cogs that cannot be read and so are not in it", () => {
    const html = render(cogs({ 108: { name: "Cog3A00", d: "x" } }), "trash");
    expect(text(html)).toContain("1 of them cannot be read");
  });
});

describe("the new Cogs", () => {
  // 30 x 2^3 = 240 and 10,000 x 5^5 = 31,250,000 (the doc's prices).
  const makers = { makers: [240, 0, 1499, 31_250_000] };

  it("show what waits, the Jewel Cogs left and the room", () => {
    const page = text(
      render({ ...tower(makers), ...optLacc({ 414: 2 }) }, "collect")
    );
    expect(page).toContain("10 Cogs wait at the makers");
    expect(page).toContain("Nooby Cogs waiting 4");
    expect(page).toContain("Decent Cogs waiting 0");
    expect(page).toContain("Ulti Cogs waiting 6");
    expect(page).toContain("Jewel Cogs left today 3, of 5 a day");
    expect(page).toMatch(/Spare places free \d+, of 120/);
    expect(page).toContain(
      "Spare places to keep free 8: two days of Small cogs, 2 a day, plus 4"
    );
  });

  it("say when too few Ulti Cogs wait for a Jewel Cog", () => {
    const few = tower({ makers: [0, 0, 0, 31_249_999] });
    expect(text(render({ ...few, ...optLacc({}) }, "collect"))).toContain(
      "5, of 5 a day, too few Ulti Cogs wait: they come from 6 on"
    );
  });

  it("show what the Save cannot give as unknown, never as 0", () => {
    const page = text(
      render(tower({ makers: ["x", "x", "x", "x"] }), "collect")
    );
    expect(page).toContain("Cogs waiting: unknown");
    expect(page).toContain("Ulti Cogs waiting unknown");
    expect(page).toContain("Jewel Cogs left today unknown, of 5 a day");
    expect(page).toContain("Spare places to keep free unknown");
  });
});

describe("what is left to you", () => {
  const left = (data: Record<string, unknown>, key: string) =>
    part(render(data, null), "data-left", key);

  it("names the missing salts with how many are needed and there", () => {
    expect(left(SALTS, "salts")).toContain(
      "salt 1: 742 needed, 77 there; salt 3: 726 needed, 0 there; salt 4: 373 needed, 21 there."
    );
    expect(left({}, "salts")).toContain(
      "salt 1: 742 needed, unknown how many are there"
    );
    expect(left({ ...SALTS, ...tower({}) }, "salts")).toBeNull();
  });

  it("names a waiting pick of the Yellow Jellyfish", () => {
    const jellyfish = (progress: unknown, unlocked = 1) => ({
      Menagerie: JSON.stringify([
        list(30, { 15: progress }),
        list(30, {}),
        list(30, { 12: unlocked }),
        list(30, {}),
      ]),
    });
    expect(left(jellyfish(200_000), "jellyfish")).toContain(
      ": a pick waits in the Menagerie."
    );
    expect(left(jellyfish("x"), "jellyfish")).toContain("unknown whether");
    expect(left(jellyfish(50_000), "jellyfish")).toBeNull();
    expect(left(jellyfish(200_000, 0), "jellyfish")).toBeNull();
  });

  it("names what would add a Trimmed slot, a Build slot or a Spare place", () => {
    const young = {
      ...cogs({}),
      ...optLacc({ 311: "_" }),
      GemItemsPurchased: JSON.stringify(list(200, { 117: 1 })),
      BribeStatus: JSON.stringify(list(41, {})),
    };
    expect(left(young, "trimmed")).toMatch(
      /^One more Trimmed slot \(at least 3 now\)\s*: each of these adds one: Golden Square of the Event Shop; Minehead bonus 18/
    );
    expect(left(young, "build")).toContain(
      "One more Build slot (5 of 8 now): the gem shop (1 bought)"
    );
    expect(left(young, "spare")).toContain("4 for the bribe");
    expect(left(EIGHT_SLOTS, "build")).toBeNull();
    expect(left({}, "spare")).toBeNull();
    expect(left({}, "build")).toContain("how many you bought is unknown");
  });

  it("is not there when nothing is", () => {
    const glance = readGlance(
      saveText({ ...EIGHT_SLOTS, ...optLacc({}), ...tower({}) })
    )!;
    glance.jobs.leftToYou.more.trimmedSlots = null;
    const html = renderToStaticMarkup(
      createElement(ConstructionView, {
        state: { kind: "ready", glance, rawJson: "", newer: false },
        ...PAGE,
        plan: PLANNING,
      })
    );
    expect(html).not.toContain("data-left");
    expect(html).not.toContain("Left to you");
  });
});

describe("what is due", () => {
  /** Every Building levels or waits, no Flag or Jewel Cog is left to do. */
  const quiet = {
    ...SALTS,
    ...tower({ others: 5000 }),
    ...cogs({ 40: { name: "Cog0A00", a: 100, c: 100 } }),
    ...locked({}),
    ...optLacc({ 414: 5 }),
  };
  const due = (html: string) =>
    Object.fromEntries(
      [
        ...html.matchAll(
          /data-row="(\w+)".*?data-due="([\w ]+)">(.*?)<\/button>/g
        ),
      ].map(([, row, state, why]) => [row, [state, text(why!).split(" : ")[1]]])
    );
  const count = (html: string) =>
    text(/data-due-count="">(.*?)<\/div>/.exec(html)![1]!);

  it("is counted in the head, and each row says why", () => {
    const html = render(
      { ...SALTS, ...EIGHT_SLOTS, ...optLacc({ 414: 2 }) },
      null
    );
    expect(count(html)).toBe("2 of 5 jobs are due · 2 wait for the plan");
    expect(due(html)).toEqual({
      buildings: [
        "due",
        expect.stringContaining(
          "Boulder Roller, Poisonic Elder, Frozone Malone are full"
        ),
      ],
      flags: ["not due", "the Flags still fill"],
      trash: ["not known", "it waits for the plan"],
      board: ["not known", "it waits for the plan"],
      collect: ["due", expect.stringContaining("3 Jewel Cogs left today")],
    });
  });

  it("gives the reason also when nothing is due", () => {
    const html = render(quiet, null, undefined, goodAsIs(quiet));
    expect(count(html)).toBe("No job is due");
    expect(due(html)).toEqual({
      buildings: ["not due", expect.stringContaining("highest level")],
      flags: ["not due", "every Cog slot is open"],
      trash: ["not due", "there is no Surplus Cog"],
      board: ["not due", expect.stringContaining("no plan found gains 1%")],
      collect: [
        "not due",
        "no Jewel Cog is left today; no Cog waits at the makers",
      ],
    });
  });

  it("says of how many jobs it is not known", () => {
    const html = render(
      { ...quiet, ...tower({ others: "x", makers: ["x", "x", "x", "x"] }) },
      null,
      undefined,
      goodAsIs(quiet)
    );
    expect(count(html)).toBe("No job is due · of 2 it is not known");
    expect(due(html).buildings).toEqual([
      "not known",
      expect.stringContaining("27 Buildings cannot be read"),
    ]);
  });
});

describe("what comes later", () => {
  const later = (html: string) =>
    [...html.matchAll(/data-later="(\w+)">(.*?)<\/li>/g)].map(
      ([, kind, words]) => [kind, text(words!)]
    );
  const DATA = {
    ...GEM_SHOP,
    TimeAway: JSON.stringify({
      GlobalTime: NOW / 1000 - 9000,
      ShopRestock: 7200,
    }),
  };

  it("is a short list, soonest first, by the clock of the app", () => {
    expect(later(render(DATA, null, undefined, goodAsIs(DATA)))).toEqual([
      ["reset", "in about 2 hours: the daily reset"],
      [
        "building",
        "in about 3 days: Voidinator is full, by today's build rate",
      ],
      [
        "cogSlot",
        "in about 16 months: the next Cog slot opens (right Side column, place 8), by today's Flaggy rate",
      ],
    ]);
  });

  it("leaves out what hangs on the plan until it is there", () => {
    const html = render(DATA, null);
    expect(later(html).map(([kind]) => kind)).toEqual(["reset", "building"]);
    expect(text(html)).toContain("The next Cog slot waits for the plan");
    expect(text(render(locked({}), null))).not.toContain("waits for the plan:");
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
        renderToStaticMarkup(
          createElement(ConstructionPage, { rawJson: "", ...PAGE })
        )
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
      createElement(ConstructionPage, { rawJson: save, ...PAGE })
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
        state: { kind: "ready", glance, rawJson: "", newer: false },
        ...PAGE,
        plan: PLANNING,
        pointed: 44,
      })
    );
    expect(lay).not.toHaveBeenCalled();
  });

  it("answers from the worker as in place, with nothing done here", async () => {
    const save = saveText();
    const here = readGlance(save);
    await reader.ask({ rawJson: save, trimmedSeen: null }); // the worker is up
    const { parse } = watch();
    expect(await reader.ask({ rawJson: save, trimmedSeen: null })).toEqual(
      here
    );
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
      const answer = inPlace.ask({ rawJson: save, trimmedSeen: null });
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

describe("the Trimmed slots the screen showed", () => {
  /** The words of the Buildings row, and what it wants in each Build slot. */
  const glanceWith = (seen: number | null) =>
    readGlance(saveText(), seen)!.jobs.buildings;

  it("count where the Save proves fewer", () => {
    expect(glanceWith(null).trimmedSlots).toEqual({ atLeast: 3, exact: false });
    expect(glanceWith(6).trimmedSlots).toEqual({ atLeast: 6, exact: true });
    expect(glanceWith(6).slots.map(({ trimmed }) => trimmed)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it("do not take away what the Save proves", () => {
    expect(glanceWith(1).trimmedSlots.atLeast).toBe(3);
  });

  it("are the same for what is due", () => {
    const { due } = readGlance(saveText(), 6)!;
    expect(due.buildings.levelling.map(({ counts }) => counts)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });
});
