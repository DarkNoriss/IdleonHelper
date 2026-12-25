// The Minehead page with the plan (#565): rendered from the Sample Save with
// and without one, and the plan made off the page's thread (ADR 0014), without
// a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BuyPlan } from "@/shared/minehead/buy-plan";
import * as planningModule from "@/shared/minehead/planning";
import type { ChanceToWin } from "@/shared/minehead/play-rule";
import { UPGRADE } from "@/shared/minehead/tables";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type {
  MineheadBuy,
  MineheadMeasured,
  MineheadState,
  MineheadTriesSeen,
} from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { type MineheadGlance, readGlance } from "./glance";
import { MineheadPage, MineheadView } from "./minehead-page";
import { type MineheadPlan, planningFor } from "./plan-keeper";
import { createMineheadPlanner } from "./plan-off-thread";
import { withSeen } from "./seen";
import { planAskOf, shownPlan } from "./use-plan";

type Data = Record<string, unknown>;

/** `Ninja` with Emporium 45 bought, which the Sample Save does not tell. */
const EMPORIUM_45 = {
  Ninja: JSON.stringify([
    ...Array.from({ length: 102 }, () => 0),
    [...Array.from({ length: 9 }, () => 0), "abS"],
  ]),
};
/** The Sample Save's text, with keys of `data` replaced. */
const saveText = (data: Data = EMPORIUM_45): string =>
  JSON.stringify({ ...sampleSave, data: { ...sampleSave.data, ...data } });
const glanceOf = (data?: Data): MineheadGlance => readGlance(saveText(data))!;
const GLANCE = glanceOf();

const chance = (won: number): ChanceToWin => ({
  chance: won,
  rule: {
    attackAfter: 10,
    spendBlock: true,
    goldenFirst: true,
    button: "always",
  },
  hpTaken: { mean: 0.5, spread: 0.1 },
  games: 10_000,
});

const BUYS: BuyPlan = {
  buys: [
    {
      upgrade: UPGRADE.gridExpansion,
      level: 6,
      cost: 83_000,
      why: { kind: "strength", gain: 0.52 },
    },
    {
      upgrade: UPGRADE.bigHitCombos,
      level: 14,
      cost: 12_000,
      why: { kind: "strength", gain: 0.04 },
    },
    {
      upgrade: UPGRADE.gridExpansion,
      level: 7,
      cost: 623_000,
      why: { kind: "strength", gain: 0.3 },
    },
    {
      upgrade: UPGRADE.baseDamage1,
      level: 97,
      cost: 500,
      why: { kind: "meanwhile", gain: 0.004, savingFor: UPGRADE.bettahNumbahs },
    },
  ],
  savingFor: {
    upgrade: UPGRADE.bettahNumbahs,
    level: 73,
    cost: 104_092,
    gain: 0.02,
    short: 52_046,
    hours: null,
  },
  strength: { before: 287, after: 2155 },
  left: 52_046,
};

const PLAN: Omit<MineheadPlan, "ask"> = {
  buys: { kind: "ready", answer: BUYS },
  chance: { kind: "notMeasured" },
  later: {
    kind: "ready",
    answer: [
      {
        upgrade: UPGRADE.bettahNumbahs,
        level: 73,
        cost: 104_092,
        why: { kind: "strength", gain: 0.02 },
        hours: null,
      },
    ],
  },
  hand: { kind: "notMeasured" },
  doublers: {
    kind: "ready",
    answer: {
      places: [
        { upgrade: UPGRADE.bigHitCombos, gain: 0.822, by: "strength" },
        { upgrade: UPGRADE.megaDamage1, gain: 0.81, by: "strength" },
      ],
      currencyRanked: false,
    },
  },
};
const MEASURED: Partial<MineheadPlan> = {
  chance: {
    kind: "ready",
    answer: { now: chance(0.03), after: chance(0.5), oneFewer: chance(0.8) },
  },
  hand: {
    kind: "ready",
    answer: {
      hpLeft: [1, 0.5],
      rows: [
        {
          lives: 2,
          cells: [
            { attackAfter: 12, goldenFirst: true },
            { attackAfter: 7, goldenFirst: false },
          ],
        },
        {
          lives: 1,
          cells: [
            { attackAfter: 10, goldenFirst: false },
            { attackAfter: 4, goldenFirst: false },
          ],
        },
      ],
      block: true,
      button: "always",
    },
  },
};

/** Read in the game with the Save's upgrades, unless told otherwise. */
const measuredWith = (
  more: Partial<MineheadMeasured> = {}
): MineheadMeasured => ({
  seenAt: Date.now() - 2 * 3_600_000 - 1000,
  character: 0,
  baseDamage: 5870,
  currencyPerHour: null,
  serverHp: null,
  serverCost: null,
  account: GLANCE.currency.account,
  ...more,
});

const render = (
  parts: Partial<MineheadPlan> | null = {},
  {
    glance = GLANCE,
    perHour = null as number | null,
    older = false,
    baseDamage = null as number | null,
    playButton = undefined as ReactNode,
  } = {}
): string => {
  const ask = planAskOf(glance, perHour, baseDamage);
  return renderToStaticMarkup(
    createElement(MineheadView, {
      state: { kind: "ready", glance, newer: false, perHour },
      measured: baseDamage === null ? null : measuredWith({ baseDamage }),
      playButton,
      shown: ask && {
        plan: parts === null ? planningFor(ask) : { ask, ...PLAN, ...parts },
        older,
      },
    })
  );
};

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();

/** The words of the first element marked `name`, up to its own end tag. */
const part = (html: string, name: string): string => {
  const found = new RegExp(`<(\\w+)[^>]*data-${name}[^>]*>(.*?)</\\1>`).exec(
    html
  );
  if (!found) {
    throw new Error(`the page has no ${name}`);
  }
  return text(found[2]!);
};
const BUY = 'job="buy"';
const PLAY = 'job="play"';
const CHANCE = 'tile="chance"';
const FALLS = 'tile="falls"';

describe("before the plan is there", () => {
  it("says so in the buys, and shows the rest", () => {
    const html = render(null);
    expect(part(html, BUY)).toContain("What to buy: planning…");
    expect(part(html, "doublers")).toContain("planning…");
    expect(text(html)).toContain("Maizehead");
    expect(text(html)).toContain("3 Depth Charges");
    expect(html.match(/data-upgrade=/g)).toHaveLength(29);
  });

  it("is what the page shows on its own", () => {
    const html = renderToStaticMarkup(
      createElement(MineheadView, {
        state: { kind: "ready", glance: GLANCE, newer: false, perHour: null },
      })
    );
    expect(html).toBe(render(null));
  });
});

describe("the buy row", () => {
  it("says what to buy first and why, and what the list gives", () => {
    const row = part(render(), BUY);
    expect(row).toContain("Buy 4 levels of 3 upgrades");
    expect(row).toContain("First Grid Expansion 6 for 83K");
    expect(row).toContain("+52% Strength, the most for its cost");
    expect(row).toContain("x7.51 Strength");
    expect(row).toContain("for 719K, modelled");
  });

  it("opens to the list, one line an upgrade in the order of buying", () => {
    const html = render();
    expect(part(html, `buy="${UPGRADE.gridExpansion}"`)).toBe(
      "Grid Expansion 5 → 7 706K +52% Strength"
    );
    expect(part(html, `buy="${UPGRADE.baseDamage1}"`)).toContain(
      "cheap enough to buy while saving up for Bettah Numbahs"
    );
    expect([...html.matchAll(/data-buy="(\d+)"/g)].map(([, id]) => id)).toEqual(
      [UPGRADE.gridExpansion, UPGRADE.bigHitCombos, UPGRADE.baseDamage1].map(
        String
      )
    );
  });

  it("names what it saves up for and how much is missing, without a time while the rate is not known", () => {
    const row = part(render(), BUY);
    expect(row).toContain(
      "saving up for Bettah Numbahs 73, 52,046 Mine Currency short · it costs 105K"
    );
    expect(row).toContain("How long is not known");
    expect(row).toContain(
      "left out until your Mine Currency per hour is known"
    );
    expect(row).not.toMatch(/about \d+ (hour|day)/);
  });

  it("says about how long that takes once two Saves gave the rate", () => {
    const answer = { ...BUYS, savingFor: { ...BUYS.savingFor!, hours: 16.7 } };
    const later = [
      {
        upgrade: UPGRADE.megaDamage1,
        level: 90,
        cost: 9,
        why: { kind: "strength", gain: 0.1 },
        hours: 100,
      },
    ] as const;
    const html = render(
      {
        buys: { kind: "ready", answer },
        later: { kind: "ready", answer: [...later] },
      },
      { perHour: 3119 }
    );
    expect(part(html, BUY)).toContain(
      "52,046 Mine Currency short, about 17 hours with the game open"
    );
    expect(part(html, BUY)).not.toContain("How long is not known");
    expect(part(html, `later-buy="${UPGRADE.megaDamage1}"`)).toBe(
      "in about 4 days Mega Damage I 90 9"
    );
    expect(part(html, 'tile="currency"')).toContain("about 3.12K an hour");
  });

  it("says so when there is nothing to buy yet", () => {
    const answer = { ...BUYS, buys: [], strength: { before: 1, after: 1 } };
    const row = part(render({ buys: { kind: "ready", answer } }), BUY);
    expect(row).toContain("Nothing to buy now Saving up for Bettah Numbahs 73");
    expect(row).not.toContain("x1.00");
  });

  it("says when nothing comes after", () => {
    const html = render({ later: { kind: "ready", answer: [] } });
    expect(part(html, BUY)).toContain("nothing in sight");
  });

  it("lists what comes after", () => {
    expect(part(render(), `later-buy="${UPGRADE.bettahNumbahs}"`)).toBe(
      "Bettah Numbahs 73 105K"
    );
  });
});

describe("the button of the buys", () => {
  const given: (readonly MineheadBuy[] | null)[] = [];
  const action = (
    shown: Partial<ReturnType<typeof shownPlan>> = {},
    { isStopped = false, parts = {} as Partial<MineheadPlan> } = {}
  ): string => {
    given.length = 0;
    const ask = planAskOf(GLANCE, null, null)!;
    const html = renderToStaticMarkup(
      createElement(MineheadView, {
        state: { kind: "ready", glance: GLANCE, newer: false, perHour: null },
        shown: { plan: { ask, ...PLAN, ...parts }, older: false, ...shown },
        buy: {
          isStopped,
          button: (list) => {
            given.push(list);
            return "[buy]";
          },
        },
      })
    );
    return part(html, "buy-action");
  };

  it("takes exactly the list that is shown, and says that it is for good", () => {
    expect(action()).toContain("A buy cannot be undone");
    expect(given).toEqual([
      BUYS.buys.map(({ upgrade, level, cost }) => ({ upgrade, level, cost })),
    ]);
  });

  it.each([
    ["the plan is of an older Save", { older: true }, {}],
    ["it is still planning", {}, { parts: { buys: { kind: "planning" } } }],
    [
      "there is nothing to buy",
      {},
      { parts: { buys: { kind: "ready", answer: { ...BUYS, buys: [] } } } },
    ],
  ] as const)("offers nothing while %s", (_, shown, options) => {
    expect(action(shown, options as never)).toBe("[buy]");
    expect(given).toEqual([null]);
  });

  it("offers nothing while buying is stopped, and says why", () => {
    expect(action({}, { isStopped: true })).toContain("did not fit its rules");
    expect(given).toEqual([null]);
  });
});

describe("what needs the base damage", () => {
  it("says that it is not measured yet", () => {
    const html = render();
    const words = "not measured yet";
    for (const name of [CHANCE, FALLS, PLAY, "one-fewer"]) {
      expect(part(html, name)).toContain(words);
      expect(part(html, name)).not.toContain("%");
    }
    expect(html).not.toContain("data-hand");
    expect(part(html, BUY)).not.toContain(words);
  });

  it("shows the chance and about when the Opponent falls once it is", () => {
    const html = render(MEASURED, { baseDamage: 5870 });
    expect(part(html, CHANCE)).toContain("3% → 50%");
    // 1 - 0.5^3 in the three daily tries
    expect(part(html, CHANCE)).toContain("88% to beat it today");
    expect(part(html, FALLS)).toContain("within 1 day");
    expect(part(html, "one-fewer")).toContain("from 50% to 80%");
    expect(part(html, "one-fewer")).toContain("modelled");
    expect(text(html)).not.toContain("not measured yet");
  });

  it("counts the days with a small chance", () => {
    const answer = { now: chance(0.01), after: chance(0.01), oneFewer: null };
    const html = render(
      { ...MEASURED, chance: { kind: "ready", answer } },
      { baseDamage: 5870 }
    );
    // 0.99^(3 * 23) is 0.4998
    expect(part(html, FALLS)).toContain("within 23 days");
    expect(part(html, CHANCE)).toContain("1%");
    expect(part(html, CHANCE)).not.toContain("→");
    expect(part(html, "one-fewer")).toContain("one Depth Charge only");
  });

  it("opens the play row to the table for playing by hand", () => {
    const html = render(MEASURED, { baseDamage: 5870 });
    const row = part(html, PLAY);
    expect(row).toContain("Play 3 daily tries against Maizehead");
    expect(row).toContain("HP left all 50%");
    expect(part(html, 'lives="2"')).toBe("2 lives 12 * 7");
    expect(part(html, 'lives="1"')).toBe("last life 10 4");
    expect(row).toContain("* reveal the Golden Tiles first");
    expect(row).toContain("While a Block is left");
    expect(row).toContain("button that shows a Depth Charge");
  });
});

describe("the Minehead Doublers", () => {
  it("are ranked by Strength, marked as modelled", () => {
    const row = part(render(), "doublers");
    expect(row).toContain("1 Big Hit Combos +82% Strength");
    expect(row).toContain("2 Mega Damage I +81% Strength");
    expect(row).toContain("This ranking is modelled");
    expect(row).toContain("not ranked");
  });

  it("have the number to place, or that the Save does not tell", () => {
    expect(part(render(), "doublers")).toContain("have to place is unknown");
    const left = (doublersLeft: number) =>
      part(render({}, { glance: { ...GLANCE, doublersLeft } }), "doublers");
    expect(left(0)).toContain("You have none to place");
    expect(left(3)).toContain("You have 3 to place");
  });
});

describe("a plan that cannot be made", () => {
  it("says that the number of Depth Charges is unknown, and guesses nothing", () => {
    const glance = glanceOf({});
    const html = render({}, { glance });
    expect(text(html)).toContain(
      "The Save does not say the number of Depth Charges: it does not tell whether you have Jade Emporium bonus 45"
    );
    expect(html).not.toContain('data-job="buy"');
    expect(html).not.toContain("data-hand");
    // The tries can be played all the same: the numbers are read in the game
    expect(part(html, PLAY)).toContain("not planned from this Save");
    expect(part(html, CHANCE)).toContain("not measured yet");
    expect(part(html, "doublers")).toContain("not known without a plan");
    expect(text(html)).not.toContain("planning…");
  });

  it("names everything else that the Save lacks", () => {
    const { planning } = glanceOf({ ...EMPORIUM_45, Sushi: "", Tower: "" });
    expect(planning).toEqual({
      kind: "missing",
      what: [
        "how many kinds of Sushi you found, which lower costs",
        "the level of the Summereading Shrine",
      ],
    });
  });

  it("says when the part that plans did not start", () => {
    const kind = "unavailable" as const;
    const html = render({
      buys: { kind },
      later: { kind },
      doublers: { kind },
    });
    expect(part(html, BUY)).toContain("did not start");
    expect(part(html, "doublers")).toContain("did not start");
  });

  it("is not asked for with all beaten or Minehead not open", () => {
    const lists = JSON.parse(sampleSave.data.Research) as unknown[][];
    const changed = (list: number, index: number, value: number) => ({
      ...EMPORIUM_45,
      Research: JSON.stringify(
        lists.with(list, lists[list]!.with(index, value))
      ),
    });
    for (const data of [changed(7, 4, 32), changed(0, 129, 0)]) {
      const glance = glanceOf(data);
      expect(planAskOf(glance, null, null)).toBeNull();
      expect(render({}, { glance })).not.toContain("data-job");
    }
  });
});

describe("a newer Save", () => {
  const ask = planAskOf(GLANCE, null, null)!;
  const made: MineheadPlan = { ask, ...PLAN };

  it("with other Mine Currency marks the plan as of an older Save", () => {
    const richer = { ...ask, input: { ...ask.input, mineCurrency: 7e6 } };
    expect(shownPlan(made, richer)).toEqual({ plan: made, older: true });
    expect(shownPlan(made, ask)).toEqual({ plan: made, older: false });
    expect(text(render({}, { older: true }))).toContain(
      "This plan is of an older Save"
    );
    expect(text(render())).not.toContain("older Save");
  });

  it("with an upgrade bought does not show the old plan", () => {
    const { account } = ask.input;
    const upgradeLevels = account.upgradeLevels.with(UPGRADE.gridExpansion, 6);
    const bought = {
      ...ask,
      input: { ...ask.input, account: { ...account, upgradeLevels } },
    };
    expect(shownPlan(made, bought)).toEqual({
      plan: planningFor(bought),
      older: false,
    });
  });
});

describe("what a Script saw in the game", () => {
  const seen = (
    measured: MineheadMeasured | null,
    triesSeen: MineheadTriesSeen | null = null
  ) =>
    text(
      renderToStaticMarkup(
        createElement(MineheadView, {
          state: { kind: "ready", glance: GLANCE, newer: false, perHour: null },
          measured,
          triesSeen,
        })
      )
    );

  it("has the HP with the server value of the screen", () => {
    const { glance } = withSeen(GLANCE, null, {
      measured: measuredWith({ serverHp: 1.02 }),
    });
    expect(glance.next).toMatchObject({ hpAssumed: false });
    const { next, planning } = glance;
    expect(planning).toMatchObject({ hp: (next as { hp: number }).hp });
    const shown = seen(measuredWith({ serverHp: 1.02 }));
    expect(shown).not.toContain("counted with an assumed server value");
    expect(shown).toContain("base damage read in the game 2h ago");
  });

  it("plans with the cost server value of the screen", () => {
    const input = (serverCost: number | null) =>
      withSeen(GLANCE, null, { measured: measuredWith({ serverCost }) }).glance
        .planning;
    expect(input(1.35)).toMatchObject({ input: { costServerValue: 1.35 } });
    expect(input(null)).toEqual(GLANCE.planning);
  });

  it("counts the measured numbers for the upgrades of the Save", () => {
    const { account } = GLANCE.currency;
    const fewer = {
      ...account,
      upgradeLevels: account.upgradeLevels.with(UPGRADE.baseDamage1, 1),
    };
    const measured = measuredWith({ currencyPerHour: 100, account: fewer });
    const now = withSeen(GLANCE, 7, { measured });
    expect(now.baseDamage).toBeGreaterThan(5870);
    expect(now.perHour).toBe(100);
    expect(now.rateFrom).toBe("game");
    expect(withSeen(GLANCE, 7, {})).toMatchObject({
      glance: GLANCE,
      baseDamage: null,
      perHour: 7,
      rateFrom: "saves",
    });
    expect(seen(measured)).toContain(
      "an hour with the game open, as the game showed it"
    );
  });

  it("has the daily tries as they were seen", () => {
    const shown = seen(null, { left: 1, seenAt: Date.now(), saveClock: 1 });
    expect(shown).toContain("1 of 3 seen in the game just now");
    expect(shown).toContain("Play 1 daily try against Maizehead");
  });
});

describe("what is due", () => {
  const LINE = "due-now";
  const view = (
    fromGame: Partial<MineheadState> = {},
    {
      glance = GLANCE,
      shown = {} as Partial<ReturnType<typeof shownPlan>>,
    } = {}
  ) => {
    const ask = planAskOf(glance, null, null);
    return renderToStaticMarkup(
      createElement(MineheadView, {
        state: { kind: "ready", glance, newer: false, perHour: null },
        shown: ask && { plan: { ask, ...PLAN }, older: false, ...shown },
        ...fromGame,
      })
    );
  };
  const noTries = { left: 0, seenAt: Date.now(), saveClock: 1 };

  it("stands in one line, and with its reason in each row", () => {
    const html = view();
    expect(part(html, LINE)).toBe(
      "Due now: buy 4 levels, then play 3 daily tries"
    );
    expect(part(html, PLAY)).toContain("due: 3 daily tries left");
    expect(part(html, BUY)).toContain(
      "due: the Mine Currency pays for 4 levels"
    );
  });

  it("follows the tries that were seen in the game", () => {
    const html = view({ triesSeen: noTries });
    expect(part(html, LINE)).toStartWith("Nothing is due now: no daily try");
    expect(part(html, BUY)).toContain("the buy waits for the next daily tries");
  });

  it("names an unfinished game first", () => {
    const unfinished = {
      hp: null,
      lives: null,
      turn: null,
      seenAt: 1,
      byApp: false,
    };
    expect(part(view({ unfinished, triesSeen: noTries }), LINE)).toBe(
      "Due now: finish the unfinished game"
    );
  });

  it("waits for the plan while it is planned anew", () => {
    const html = view({}, { shown: { older: true } });
    expect(part(html, LINE)).toBe("Due now: play 3 daily tries");
    expect(part(html, BUY)).toContain("not known: it waits for the plan");
  });

  it("says why something does not happen", () => {
    const unread = { runs: { HP: 3 }, at: Date.now(), reset: null };
    expect(part(view({ unread }), PLAY)).toContain(
      "HP could not be read in the game in 3 Runs in a row. Play today's tries by hand"
    );
    expect(part(view({ buyingStoppedAt: 1 }), BUY)).toContain(
      "not due: buying is stopped"
    );
    const glance: MineheadGlance = {
      ...GLANCE,
      due: { ...GLANCE.due, staysPut: "teleport-bane" },
    };
    expect(part(view({}, { glance }), LINE)).toContain(
      "kills it when it teleports"
    );
    const beaten = {
      ...GLANCE,
      next: "all-beaten" as const,
      planning: { kind: "none" as const },
      due: { ...GLANCE.due, allBeaten: true },
    };
    expect(part(view({}, { glance: beaten }), LINE)).toBe(
      "Nothing is due now: all 32 Opponents are beaten"
    );
  });

  it("says why nothing is bought also when no plan is possible", () => {
    const glance = glanceOf({});
    expect(part(view({}, { glance }), "buy-due")).toContain("there is no plan");
    expect(part(view({ buyingStoppedAt: 1 }, { glance }), "buy-due")).toContain(
      "buying is stopped"
    );
    expect(view()).not.toContain("data-buy-due");
  });

  it("does not speak of Minehead Auto, which there is not yet", () => {
    for (const triesSeen of [null, noTries]) {
      expect(text(view({ triesSeen }))).not.toMatch(/Minehead Auto|comes back/);
    }
  });
});

it("has the play button in its row, also without a plan", () => {
  const playButton = createElement("button", { type: "button" }, "play it");
  expect(part(render(MEASURED, { playButton }), PLAY)).toContain("play it");
  const noPlan = render(null, { playButton, glance: glanceOf({}) });
  expect(noPlan).not.toContain('data-job="buy"');
  expect(part(noPlan, PLAY)).toContain("play it");
  expect(part(noPlan, PLAY)).toContain("Play 3 daily tries");
});

it("has no other button and no switch with a plan either", () => {
  expect(render(MEASURED, { baseDamage: 5870 })).not.toMatch(
    /<(button|input|select)|role="switch"/
  );
});

describe("the plan is made off the page's thread", () => {
  const planner = createMineheadPlanner();
  afterAll(() => planner.dispose());
  let spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) {
      spy.mockRestore();
    }
    spies = [];
  });
  const watch = () => {
    const spy = spyOn(planningModule, "answerMinehead");
    spies.push(spy);
    return spy;
  };
  /** Little enough to plan in a moment. */
  const input = {
    ...planAskOf(GLANCE, 1, null)!.input,
    mineCurrency: 20_000,
  };
  const job = { job: "buys", input } as const;

  it("gives the same plan as in place, and plans nothing here or in a render", async () => {
    const here = planningModule.answerMinehead(job);
    expect(here!.buys.length).toBeGreaterThan(0);
    const spy = watch();
    const answer = planner.ask(job);
    renderToStaticMarkup(createElement(MineheadPage, { rawJson: saveText() }));
    render(null);
    render();
    expect(await answer).toEqual(here);
    expect(spy).not.toHaveBeenCalled();
  });

  it("is refused where no worker can start, and nothing is planned here", async () => {
    const { Worker } = globalThis;
    spies.push(spyOn(console, "warn").mockImplementation(() => {}));
    const spy = watch();
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      await expect(createMineheadPlanner().ask(job)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.Worker = Worker;
    }
  });
});
