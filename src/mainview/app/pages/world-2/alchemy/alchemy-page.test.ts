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
import { account, known, liquid } from "@/shared/alchemy/testing/account";
import type { AlchemyData } from "@/types/alchemy";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { AlchemyPage, AlchemyView, type RowKey } from "./alchemy-page";
import * as glanceModule from "./day-glance";
import { createDayReader } from "./day-off-thread";
import { OrderTable, shownOf } from "./order-table";
import { addable } from "./prisma";
import type { DayState } from "./use-day";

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
    const order = ["prisma", "particles", "normal"].map((key) =>
      html.indexOf(`data-row="${key}"`)
    );
    expect(order).toEqual(order.toSorted((a, b) => a - b));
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

describe("the Sample Save", () => {
  it("renders with every row open in turn", () => {
    const state = ready(SAMPLE);
    for (const opened of ["prisma", "particles", "normal"] as const) {
      const shown = text(SAMPLE, { opened, state });
      expect(shown).toMatch(/highest value \d+ of \d+ found/);
      expect(shown).not.toMatch(/undefined|NaN|\[object/);
    }
  });
});
