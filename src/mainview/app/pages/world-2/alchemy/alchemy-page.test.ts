// The Alchemy page, rendered from the Sample Save and from made-up accounts,
// without a clock (ADR 0043): alchemy-page.perf.test.ts times it.
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseAlchemy } from "@/parsers/alchemy";
import { BUBBLES } from "@/shared/alchemy/bubbles";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "@/shared/alchemy/settings";
import { SIGILS } from "@/shared/alchemy/sigils";
import { account, at, known, liquid } from "@/shared/alchemy/testing/account";
import { VIALS } from "@/shared/alchemy/vials";
import { hasOldBubblePicks } from "@/store/ui-prefs";
import type { AlchemyData } from "@/types/alchemy";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { AlchemyPage, AlchemyView, type RowKey } from "./alchemy-page";
import * as glanceModule from "./day-glance";
import { createDayReader } from "./day-off-thread";
import { OrderTable, shownOf } from "./order-table";
import { addable } from "./prisma";
import type { DayState } from "./use-day";
import { VialTable } from "./vials";

/** In the order Alchemy Auto plays them. */
const ROWS: readonly RowKey[] = [
  "posts",
  "coins",
  "prisma",
  "particles",
  "cauldrons",
  "liquids",
  "vials",
  "normal",
  "attempts",
];

const flat = (name: string): number =>
  BUBBLES.find((bubble) => bubble.name === name)!.flatIndex;

/** By cauldron; `level` by the Bubble's place in it. */
const found = (count: number, level: (place: number) => number): number[][] =>
  Array.from({ length: 4 }, (_, cauldron) =>
    Array.from({ length: 35 }, (_, place) =>
      place < count &&
      BUBBLES.some(({ flatIndex }) => flatIndex === cauldron * 35 + place)
        ? level(place)
        : 0
    )
  );

const pool = (amount: number) =>
  Array.from({ length: 4 }, () => liquid({ amount }));

const stacks = (amount: number) =>
  Object.fromEntries(
    BUBBLES.flatMap(({ material }) =>
      material ? [[material.item, amount]] : []
    )
  );

const YOUNG = account({
  bubbleLevels: found(4, (place) => 30 - 4 * place),
  liquids: [liquid({ amount: 40 }), "locked", "locked", "locked"],
});
const MIDDLE = account({
  bubbleLevels: found(12, () => 60),
  liquids: pool(3000),
  storage: stacks(1e9),
  prismaFragments: 4,
});
const LATE = account({
  bubbleLevels: found(35, (place) => 900 - 9 * place),
  boron: 20,
  particleUpgradesLeft: 40,
  particles: 5e6,
  extraLevels: known(130),
  liquids: pool(9000),
  storage: stacks(3e9),
  prismaFragments: 23,
  prismaticBubbleFlatIndices: new Set([flat("Laaarrrryyyy")]),
});
const SHORT: AlchemyData = { ...LATE, particles: 0 };
const SAMPLE = parseAlchemy(sampleSave)!;

const ready = (
  alchemy: AlchemyData,
  settings = ALCHEMY_DEFAULTS
): Extract<DayState, { kind: "ready" }> => ({
  kind: "ready",
  day: glanceModule.readDay({ alchemy, settings }),
  older: false,
});

const markup = (
  alchemy: AlchemyData,
  {
    opened,
    more = {},
    state,
    savedAt,
  }: {
    opened?: RowKey | null;
    more?: Partial<AlchemySettings>;
    state?: DayState;
    savedAt?: number;
  } = {}
): string => {
  const settings = { ...ALCHEMY_DEFAULTS, ...more };
  return renderToStaticMarkup(
    createElement(AlchemyView, {
      alchemy,
      settings,
      onSettings: () => {},
      state: state ?? ready(alchemy, settings),
      opened,
      savedAt,
    })
  );
};

/** What is read on it, one space between its parts, without the choices. */
const textOf = (html: string): string =>
  html
    .replaceAll(/<option[^>]*>[^<]*<\/option>/g, "")
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll(/\s+/g, " ");

const text = (...args: Parameters<typeof markup>): string =>
  textOf(markup(...args));

const rowOf = (html: string, key: RowKey): string =>
  html.split("data-row=").find((part) => part.startsWith(`"${key}"`))!;

const reader = createDayReader();
afterAll(() => reader.dispose());

let spy: { mockRestore: () => void } | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

describe("the page before the plan is there", () => {
  it("paints the Save and says planning, and the render plans nothing", () => {
    const plan = spyOn(glanceModule, "readDay");
    spy = plan;
    const shown = textOf(
      renderToStaticMarkup(
        createElement(AlchemyPage, {
          alchemy: LATE,
          settings: ALCHEMY_DEFAULTS,
          onSettings: () => {},
        })
      )
    );
    expect(plan).not.toHaveBeenCalled();
    expect(shown).toContain("Particle upgrades left today 40");
    expect(shown).toContain("40 left today planning…");
    expect(shown).toContain("Bubble order: planning…");
    expect(shown).toContain("Bubble goals");
    expect(shown).toContain("Normal upgrades planning…");
  });

  it("gets from the worker what is planned in place", async () => {
    const job = { alchemy: LATE, settings: ALCHEMY_DEFAULTS };
    const here = glanceModule.readDay(job);
    await reader.ask(job); // the worker is up
    const plan = spyOn(glanceModule, "readDay");
    spy = plan;
    expect(await reader.ask(job)).toEqual(here);
    expect(plan).not.toHaveBeenCalled();
  });

  it("says when it could not be planned, and still shows the Save", () => {
    const shown = text(LATE, { state: { kind: "failed" } });
    expect(shown).toContain("could not be planned from this Save");
    expect(shown).toContain("40 left today they could not be planned");
  });

  it("says that a new plan is on its way", () => {
    const state = ready(LATE);
    expect(text(LATE, { state })).not.toContain("planning…");
    expect(text(LATE, { state: { ...state, older: true } })).toContain(
      "planning…"
    );
  });

  it("asks for a Save without one", () => {
    expect(
      renderToStaticMarkup(
        createElement(AlchemyPage, {
          alchemy: null,
          settings: ALCHEMY_DEFAULTS,
          onSettings: () => {},
        })
      )
    ).toContain("no Save yet");
  });
});

describe("the head and the rows", () => {
  it("shows what is left today, the high Bubbles and the Save's age", () => {
    const shown = text(LATE, { savedAt: Date.now() - 3_600_000 });
    expect(shown).toContain("Particle upgrades left today 40");
    expect(shown).toMatch(/highest value \d+ of \d+ found/);
    expect(shown).toMatch(/as of the Save, \S*1\s?h/);
    expect(text(LATE)).toContain("as of the Save, age unknown");
  });

  it("opens Particle upgrades at first, and no other row", () => {
    const html = markup(LATE);
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(rowOf(html, "particles")).toContain('aria-expanded="true"');
    expect(
      [...html.matchAll(/data-row="(\w+)"/g)].map(([, key]) => key)
    ).toEqual([...ROWS]);
  });
});

describe("Particle upgrades", () => {
  it("shows which Bubbles, what each gains, and what they take", () => {
    const html = markup(LATE);
    const shown = textOf(html);
    expect(shown).toMatch(/40 left today, \d+ of them for \d+ Bubbles?/);
    expect(shown).toMatch(/takes \S+ particles, \S+ of liquid \d/);
    expect(html).toContain('data-part="today"');
    expect(shown).toMatch(/\d+ → (about )?\d+ x1\.\d+ \S+ particles/);
  });

  it("is one line with the reason while they are not open yet", () => {
    const html = markup(YOUNG);
    expect(textOf(html)).toContain(
      "not open yet: they come with the atom Boron"
    );
    expect(html).not.toContain('data-part="today"');
  });

  it("says what stays unused and why when short of particles", () => {
    expect(text(SHORT)).toContain("40 stay unused: too few particles");
  });

  it("does not take an unknown count for none", () => {
    const shown = text({ ...LATE, particleUpgradesLeft: null });
    expect(shown).toContain("left today unknown");
    expect(shown).toContain("does not say how many are left today");
    expect(text({ ...LATE, particleUpgradesLeft: 0 })).toContain(
      "none left today"
    );
  });
});

describe("the Bubble goals", () => {
  const goals = [
    { flatIndex: flat("Diamond Chef"), level: 5000 },
    { flatIndex: flat("Warriors Rule"), level: 10 },
    { flatIndex: flat("Royal Riches"), level: 300 },
  ];

  it("shows each goal, how it stands, and the buttons to change the list", () => {
    const html = markup(MIDDLE, { more: { goals } });
    const shown = textOf(html);
    expect(shown).toContain("Warriors Rule reached, at 60");
    expect(shown).toContain("Royal Riches not found yet, so it waits");
    expect(html).toContain('aria-label="goal of Diamond Chef"');
    expect(html).toContain('aria-label="move Warriors Rule up"');
    expect(html).toContain('aria-label="move Warriors Rule down"');
    expect(html).toContain('aria-label="take Warriors Rule off the list"');
  });

  it("puts an open goal first in the order", () => {
    const { day } = ready(LATE, { ...ALCHEMY_DEFAULTS, goals });
    expect(day.order[0]).toMatchObject({
      name: "Diamond Chef",
      why: { kind: "goal" },
    });
    expect(text(LATE, { more: { goals } })).toContain(
      "Diamond Chef goal 5,000"
    );
  });
});

describe("the Bubble order", () => {
  const { day } = ready(LATE);
  const table = (
    initial?: { all: boolean; name: string },
    skipped: number[] = []
  ) =>
    textOf(
      renderToStaticMarkup(
        createElement(OrderTable, {
          day: ready(LATE, { ...ALCHEMY_DEFAULTS, skippedBubbles: skipped })
            .day,
          skipped,
          onSkip: () => {},
          initial,
        })
      )
    );

  it("shows the first 12, and all with the ones left out on a click", () => {
    expect(shownOf(day, { all: false, name: "" }).rows).toHaveLength(12);
    expect(shownOf(day, { all: false, name: "" }).out).toEqual([]);
    const { rows, out } = shownOf(day, { all: true, name: "" });
    expect(rows).toHaveLength(day.order.length);
    expect(out).toHaveLength(day.leftOut.length);
    expect(table()).toContain(
      `show all ${day.order.length + day.leftOut.length}`
    );
    expect(table({ all: true, name: "" })).toContain("show the first 12");
  });

  it("finds a Bubble by a part of its name, at its place in the order", () => {
    const at = day.order.findIndex(({ name }) => name === "Deep Depth");
    const { rows } = shownOf(day, { all: false, name: " deep DEP" });
    expect(rows).toMatchObject([{ name: "Deep Depth", place: at + 1 }]);
    expect(table({ all: false, name: "no such" })).toContain(
      "no Bubble of that name"
    );
  });

  it("says how the next upgrade is paid", () => {
    expect(table()).toContain("a Particle upgrade:");
    expect(text(YOUNG)).toMatch(/\d+ Spore Cap, \d+ of liquid 1/);
  });

  it("keeps a skipped Bubble in sight, with a way back", () => {
    const shown = table({ all: false, name: "Deep Depth" }, [
      flat("Deep Depth"),
    ]);
    expect(shown).toContain("left out: skipped by you");
    expect(shown).toContain("take back");
  });
});

describe("Normal upgrades", () => {
  it("shows what would be bought, and the two settings", () => {
    const html = markup(MIDDLE, {
      opened: "normal",
      more: { stopAt: 80, mostOfHeld: 25 },
    });
    const shown = textOf(html);
    expect(shown).toMatch(/Normal upgrades \d+ upgrades? for \d+ Bubbles?/);
    expect(shown).toMatch(/\d+ Bargain Tags? for \S+ each of liquids 2 and 3/);
    expect(html).toContain('data-part="bought"');
    const input = (label: string) =>
      html.match(/<input[^>]*>/g)!.find((one) => one.includes(label));
    expect(input("percent of the highest value")).toContain('value="80"');
    expect(input("percent of the material held")).toContain('value="25"');
  });

  it("is one line with the reason without liquid 3", () => {
    expect(textOf(rowOf(markup(YOUNG), "normal"))).toContain(
      "liquid 3 is not open yet"
    );
  });

  it("counts why no more is bought", () => {
    const shown = text(LATE, { opened: "normal" });
    expect(shown).toContain("Why no more is bought");
    expect(shown).toMatch(/\d+ Bubbles?: close enough to the highest value/);
  });
});

describe("Prisma bubbles", () => {
  it("shows what can be made, what it takes, and that it is for good", () => {
    const html = markup(LATE, { opened: "prisma" });
    const shown = textOf(html);
    expect(shown).toContain(
      "2 Prisma bubbles can be made: Diamond Chef, Codfrey Rulz Ok"
    );
    expect(shown).toContain("takes 20 of 23 fragments");
    expect(shown).toContain("a Prisma bubble cannot be undone");
    expect(shown).toContain("1 of 25 done");
    expect(shown).toMatch(/1 Laaarrrryyyy \d+ done/);
    expect(shown).toMatch(/2 Diamond Chef \d+ can be made/);
    expect(shown).toMatch(/4 Severapurple \d+ next, at 3 of 10 fragments/);
    expect(shown).toMatch(/5 Multorange \d+ waits/);
    expect(html).toContain('aria-label="move Diamond Chef up"');
  });

  it("passes over a Bubble that is not found, and names the next", () => {
    const prismaOrder = [flat("Diamond Chef"), flat("Warriors Rule")];
    const shown = text(MIDDLE, { opened: "prisma", more: { prismaOrder } });
    expect(shown).toContain("next is Warriors Rule, at 4 of 10 fragments");
    expect(shown).toContain("1 Diamond Chef 0 passed over: not found yet");
  });

  it("offers no active, listed or done Bubble to add", () => {
    const royal = flat("Royal Riches");
    const alchemy = { ...LATE, prismaticBubbleFlatIndices: new Set([royal]) };
    const offered = new Set(
      addable(alchemy, ALCHEMY_DEFAULTS.prismaOrder).map(
        ({ flatIndex }) => flatIndex
      )
    );
    const active = BUBBLES.filter((bubble) => bubble.active);
    expect(active.length).toBeGreaterThan(0);
    expect(offered.size).toBeGreaterThan(0);
    const never = [
      royal,
      ...ALCHEMY_DEFAULTS.prismaOrder,
      ...active.map(({ flatIndex }) => flatIndex),
    ];
    expect(never.filter((one) => offered.has(one))).toEqual([]);
    expect(text(alchemy, { opened: "prisma" })).toContain(
      "Prisma bubbles not on the list: Royal Riches"
    );
  });

  it("says unknown, not none, for what the Save lacks", () => {
    const shown = text(
      { ...LATE, prismaFragments: null },
      { opened: "prisma" }
    );
    expect(shown).toContain("the Save does not say the fragments");
    expect(shown).toMatch(/2 Diamond Chef \d+ unknown/);
  });

  it("shows the multiplier as at least that while a source is unknown", () => {
    const { prismaMultiplier } = LATE;
    const missing = ["a source"] as unknown as typeof prismaMultiplier.missing;
    expect(
      text(
        { ...LATE, prismaMultiplier: { ...prismaMultiplier, missing } },
        { opened: "prisma" }
      )
    ).toContain("at least x2.00");
    expect(text(LATE, { opened: "prisma" })).toContain("now by x2.00");
  });

  it("is one line when the list is empty", () => {
    expect(text(LATE, { more: { prismaOrder: [] } })).toContain(
      "the Prisma order is empty"
    );
  });
});

const PLANNING: DayState = { kind: "planning" };
const row = (key: RowKey, ...args: Parameters<typeof markup>): string =>
  textOf(rowOf(markup(args[0], { opened: key, ...args[1] }), key));

describe("Sigils and posts", () => {
  const CHARGING = account({
    // Big Muscle needs 100 for its second tier, Pumped Kicks 150.
    sigils: SIGILS.map((_, place) => ({
      tier: place < 2 ? 0 : 4,
      charge: 40,
      opened: [true, true, true, true, true],
    })),
    workers: [
      { character: 0, level: 30, post: { at: "sigil", sigil: 0 } },
      { character: 1, level: 20, post: { at: "sigil", sigil: 0 } },
      { character: 2, level: 10, post: { at: "liquid", liquid: 1 } },
    ],
    // Nothing is left to brew.
    cauldrons: account().cauldrons.map((one) => ({ ...one, bubblesFound: 34 })),
  });

  it("shows charge, characters and the time of each Sigil", () => {
    const shown = row("posts", CHARGING);
    // 60 are missing, at 1 an hour for each of two.
    expect(shown).toContain(
      "Big Muscle 0, Unlocked 40 of 100 2 within 1d:06h:00m"
    );
    expect(shown).toContain("Pumped Kicks 0, Unlocked 40 of 150 0 nobody");
    expect(shown).toMatch(/Cool Coin 4, Eclectic 40 0 at the highest/);
    expect(text(CHARGING)).toContain("Next Sigil tier within 1d:06h:00m");
  });

  it("shows where each character works and would go", () => {
    const shown = row("posts", CHARGING);
    expect(shown).toContain("1 character would move");
    expect(shown).toContain("1 30 Big Muscle stays");
    expect(shown).toContain("3 10 liquid 2 Big Muscle");
  });

  it("sends as many to a cauldron as the player sets", () => {
    const brewing = { ...CHARGING, cauldrons: account().cauldrons };
    const to = (perCauldron: number) =>
      ready(brewing, { ...ALCHEMY_DEFAULTS, perCauldron }).day.posts.moves.map(
        (move) => move.to
      );
    expect(to(2)).toContainEqual({ at: "cauldron", cauldron: 1 });
    expect(to(0)).toEqual([{ at: "sigil", sigil: 0 }]);
  });

  it("says when a full Sigil waits, before the plan is there too", () => {
    const full = {
      ...CHARGING,
      sigils: CHARGING.sigils.with(0, { ...CHARGING.sigils[0]!, charge: 100 }),
    };
    for (const state of [undefined, PLANNING]) {
      expect(row("posts", full, { state })).toContain("1 full Sigil, raised");
      expect(text(full, { state })).toContain("Next Sigil tier waits now");
    }
  });

  it("takes no unknown for a time, and no unproved lab bonus for on", () => {
    const unread = {
      ...CHARGING,
      sigilsCharge: null,
      sigils: CHARGING.sigils.map((one) => ({ ...one, charge: null })),
    };
    expect(text(unread)).toContain("if lab bonus 12 is on unknown");
    // One whose post is not known may be on any of them.
    const workers = CHARGING.workers.with(2, {
      ...CHARGING.workers[2]!,
      post: null,
    });
    expect(row("posts", { ...CHARGING, workers })).toContain(
      "Pumped Kicks 0, Unlocked 40 of 150 unknown unknown"
    );
    expect(text({ ...CHARGING, sigilsCharge: null })).toContain(
      "check that lab bonus 12"
    );
    expect(text(CHARGING)).not.toContain("check that lab bonus 12");
  });
});

describe("Pay 2 Win", () => {
  const { payToWin } = account();
  const alchemy = account({
    coins: 1e6,
    payToWin: {
      ...payToWin,
      vials: { ...payToWin.vials, rng: { level: 0, highest: 45 } },
    },
  });

  it("buys within the share of the coins the player sets", () => {
    // 5,000 for the first level, x1.25 for each after it.
    expect(row("coins", alchemy)).toMatch(/\d+ levels for \S+ coins/);
    const shown = row("coins", alchemy, { more: { coinShare: 1 } });
    expect(shown).toContain("1 level for 5K coins");
    expect(shown).toContain("of 1M held, at most 1% a day");
    expect(shown).toContain("Vial RNG 0 → 1 5K");
  });

  it("is one line with the reason when nothing is bought", () => {
    expect(row("coins", account())).toContain("every level is at its highest");
    expect(row("coins", { ...alchemy, coins: 100 })).toContain(
      "the next level costs 5K coins, more than 10%"
    );
    expect(row("coins", { ...alchemy, coins: null })).toContain(
      "does not say the coins"
    );
  });
});

describe("Cauldrons", () => {
  const cauldrons = account().cauldrons.map((one, i) =>
    i === 0
      ? { ...one, bubblesFound: 1, progress: 1 }
      : { ...one, bubblesFound: 34 }
  );

  it("shows what the next bar of each goes into", () => {
    const shown = row("cauldrons", account({ cauldrons }));
    expect(shown).toContain("1 cauldron with a full bar Power: a new Bubble");
    expect(shown).toContain("Power 1 of 34 170 170 170 170 6 a new Bubble");
    expect(shown).toContain("nothing: it is done");
  });

  it("says when all are done, and when one is not known", () => {
    const done = cauldrons.with(0, { ...cauldrons[1]! });
    expect(row("cauldrons", account({ cauldrons: done }))).toContain(
      "every Bubble is found, and every Boost is at 170"
    );
    const unread = done.with(0, { ...done[0]!, bubblesFound: null });
    expect(row("cauldrons", account({ cauldrons: unread }))).toContain(
      "does not say enough"
    );
  });
});

describe("Liquids", () => {
  it("shows the fill and the levels that are paid already", () => {
    const shown = row(
      "liquids",
      account({
        liquids: [
          liquid({
            amount: 50,
            rate: { atLeast: 10, missing: [] },
            capLevel: at(0, 1e4),
          }),
          liquid({ amount: 100 }),
          null,
          "locked",
        ],
      })
    );
    expect(shown).toContain(
      "stored progress pays for 33 levels takes at most 4 liquid in all"
    );
    expect(shown).toMatch(/1 50 100 10 about 0d:05h:00m 0 0 \d+ levels of Cap/);
    expect(shown).toContain("2 100 100 0 may be full");
    expect(shown).toContain("3 unknown");
    expect(shown).toContain("4 not open yet");
  });

  it("is one line with both reasons when there is nothing to do", () => {
    const { overflowLevel: _, ...rest } = account();
    expect(row("liquids", { ...rest, overflowLevel: 6 })).toContain(
      "no stored progress to turn into levels · the Equinox upgrade takes"
    );
  });

  it("has a switch for what would run over, which starts off", () => {
    const { overflowLevel: _, ...rest } = account();
    const some = { ...rest, overflowLevel: 0 };
    expect(row("liquids", some)).toContain("that is switched off");
    const box = (more: Partial<AlchemySettings> = {}) =>
      markup(some, { opened: "liquids", more })
        .match(/<input[^>]*type="checkbox"[^>]*>/g)!
        .map((one) => one.includes("checked"));
    expect(box()).toEqual([false]);
    expect(box({ poursOverflow: true })).toEqual([true]);
  });
});

describe("Vial levels", () => {
  const place = (name: string) => VIALS.findIndex((vial) => vial.name === name);
  const [corona, splinters, soup] = [
    place("Copper Corona"),
    place("Sippy Splinters"),
    place("Mushroom Soup"),
  ];
  // Level 1 takes 100 of the item and 3 of the liquid, level 2 1,000 and 6.
  const alchemy = account({
    vialLevels: VIALS.map(({ vial }) =>
      [corona, splinters, soup].includes(vial) ? 2 : 13
    ),
    liquids: pool(100),
    storage: { Copper: 1500, OakTree: 900, Grasslands1: 100 },
  });
  const rows = (more: Partial<AlchemySettings> = {}) =>
    ready(alchemy, { ...ALCHEMY_DEFAULTS, ...more }).day.vials.rows;

  it("puts the closest first, with what is held and what it takes", () => {
    expect(rows().map(({ vial }) => vial)).toEqual([corona, splinters, soup]);
    const shown = row("vials", alchemy);
    expect(shown).toContain("1 level for 1 Vial Copper Corona 2 → 3");
    expect(shown).toContain(
      "Sippy Splinters 2 900 1K Oak Logs, 6 of liquid 1 90.0% too little"
    );
    expect(text(alchemy)).toContain("Vials at 13 84 of 87");
  });

  it("names what the closest lack, after today's levels", () => {
    // 500 Copper are left, and the level after it takes 2,500.
    expect(text(alchemy)).toContain(
      "gather for the closest Vials: 2K Copper Ore for Copper Corona, 100 Oak Logs for Sippy Splinters, 900 Spore Cap for Mushroom Soup"
    );
  });

  it("buys nothing for a skipped Vial, which stands last with a way back", () => {
    const skippedVials = [corona];
    expect(rows({ skippedVials }).at(-1)).toMatchObject({
      vial: corona,
      to: 2,
      stops: "skipped",
    });
    const shown = row("vials", alchemy, { more: { skippedVials } });
    expect(shown).toContain("none to buy; closest is Sippy Splinters");
    expect(shown).toContain("take back");
  });

  it("leaves the amount to keep, for normal upgrades too", () => {
    const keep = { Copper: 501 };
    expect(rows({ keep }).find(({ vial }) => vial === corona)).toMatchObject({
      to: 2,
      stops: "tooLittleMaterial",
      lacks: 1,
    });
    expect(row("vials", alchemy, { more: { keep } })).toContain("Copper Ore");

    const takes = (kept: Record<string, number>) =>
      ready(MIDDLE, { ...ALCHEMY_DEFAULTS, keep: kept }).day.normal.raised.map(
        ({ material }) => material?.item
      );
    const item = takes({}).find((one) => one !== undefined)!;
    expect(takes({ [item]: 1e9 })).not.toContain(item);
  });

  it("does not take an unread stack for an empty one", () => {
    const storage = { ...alchemy.storage, Copper: null };
    const [last] = ready({ ...alchemy, storage }).day.vials.rows.toReversed();
    expect(last).toMatchObject({ vial: corona, held: null, share: null });
    expect(ready({ ...alchemy, storage: {} }).day.vials.rows[0]).toMatchObject({
      held: 0,
      share: 0,
    });
  });

  it("shows the first 12, and all on a click", () => {
    const many = ready({ ...alchemy, vialLevels: VIALS.map(() => 5) }).day
      .vials;
    const shown = (showAll: boolean) =>
      renderToStaticMarkup(
        createElement(VialTable, {
          rows: many.rows,
          skipped: [],
          onSkip: () => {},
          showAll,
        })
      ).match(/aria-label="skip/g);
    expect(shown(false)).toHaveLength(12);
    expect(shown(true)).toHaveLength(VIALS.length);
  });
});

describe("Vial attempts", () => {
  const vialLevels = VIALS.map(({ vial }) => (vial < 3 ? 0 : 13));
  const alchemy = account({
    vialLevels,
    vialAttemptsLeft: 5,
    storage: { Copper: 4, OakTree: 2e7 },
    uncountedStacks: ["OakTree"],
  });

  it("shows what is left, what to drop and what is missing", () => {
    const shown = row("attempts", alchemy);
    expect(shown).toContain("5 attempts left today, for Copper Corona");
    expect(shown).toContain("Copper Corona Copper Ore 4 100%");
    expect(shown).toMatch(/Sippy Splinters Oak Logs , held, but open/);
    expect(shown).toContain("Mushroom Soup Spore Cap 81%");
    expect(text(alchemy)).toContain("counts the stack of Oak Logs");
  });

  it("is one line with the reason else", () => {
    expect(row("attempts", { ...alchemy, vialAttemptsLeft: 0 })).toContain(
      "none left today"
    );
    expect(row("attempts", { ...alchemy, vialAttemptsLeft: null })).toContain(
      "does not say how many"
    );
    expect(row("attempts", { ...alchemy, storage: {} })).toContain(
      "5 attempts left today, but the storage holds no item"
    );
    expect(row("attempts", account())).toContain("every Vial is found");
  });
});

describe("Left to you", () => {
  const quiet = account({ boron: 5 });
  const part = 'data-part="left-to-you"';

  it("is there only when something applies", () => {
    expect(markup(quiet)).not.toContain(part);
    expect(markup({ ...quiet, sigilSkips: null })).not.toContain(part);
  });

  it("names the Sigil skips and Boron, before the plan is there too", () => {
    const shown = text(
      { ...quiet, sigilSkips: 2, boron: 0 },
      { state: PLANNING }
    );
    expect(shown).toContain("2 Sigil skips held");
    expect(shown).toContain("get the atom Boron");
  });
});

describe("the Sample Save", () => {
  it("renders with every row open in turn", () => {
    const state = ready(SAMPLE);
    for (const opened of ROWS) {
      const shown = text(SAMPLE, { opened, state });
      expect(shown).toMatch(/highest value \d+ of \d+ found/);
      expect(shown).not.toMatch(/undefined|NaN|\[object/);
    }
  });
});

describe("what the Script brings to the page", () => {
  const withGame = (more: Partial<Parameters<typeof AlchemyView>[0]>): string =>
    textOf(
      renderToStaticMarkup(
        createElement(AlchemyView, {
          alchemy: LATE,
          settings: ALCHEMY_DEFAULTS,
          onSettings: () => {},
          state: ready(LATE),
          opened: null,
          ...more,
        })
      )
    );

  it("has a row's button in that row, and nowhere else", () => {
    const rows = [
      "particles",
      "normal",
      "liquids",
      "prisma",
      "vials",
      "cauldrons",
      "coins",
      "posts",
    ] as const;
    const html = renderToStaticMarkup(
      createElement(AlchemyView, {
        alchemy: LATE,
        settings: ALCHEMY_DEFAULTS,
        onSettings: () => {},
        state: ready(LATE),
        opened: null,
        buttons: Object.fromEntries(
          rows.map((row) => [row, `Only ${row}, once`])
        ),
      })
    );
    for (const row of rows) {
      const inRow = html.split(`data-row="${row}"`)[1]!.split("data-row=")[0]!;
      expect(inRow).toContain(`Only ${row}, once`);
      expect(html.split(`Only ${row}, once`)).toHaveLength(2);
    }
  });

  it("says that the goals replace the picks, only to who had some", () => {
    const said = "The Bubble goals take their place";
    expect(withGame({ onPicksGone: () => {} })).toContain(said);
    expect(withGame({})).not.toContain(said);
    const picks = (power: unknown) => ({
      selections: { power, quicc: [], highIq: [], kazam: null },
    });
    expect(hasOldBubblePicks(picks(["ui/power/roid_ragin"]))).toBe(true);
    // As the oldest versions kept it.
    expect(hasOldBubblePicks(picks("ui/power/roid_ragin"))).toBe(true);
    expect(hasOldBubblePicks(picks([]))).toBe(false);
    expect(hasOldBubblePicks(undefined)).toBe(false);
  });

  it("warns of a price that was not the one worked out", () => {
    const off = {
      bubble: flat("Laaarrrryyyy"),
      shown: "2K particles and 19 liquid",
      worked: "1K particles and 19 liquid",
      at: 1,
    };
    const shown = withGame({ pricesOff: [off] });
    expect(shown).toContain("nothing was bought there today");
    expect(shown).toContain(off.shown);
    expect(shown).toContain(off.worked);
    expect(withGame({})).not.toContain("nothing was bought there");
  });
});
