// What the Dashboard alerts read of a Save (#791), and what they say of it.
import { describe, expect, spyOn, test } from "bun:test";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { DashboardAlert } from "../dashboard-alerts";
import { researchAlerts, researchNotes } from "./alerts";
import * as buyModule from "./buy-plan";
import {
  createResearchLook,
  type ResearchLook,
  type ResearchLookRequest,
  researchLook,
} from "./look";
import * as weekModule from "./week-plan";

const NOW = 1_800_000_000_000;
type Research = number[][];

/** Few Observations found, so that a plan is quick; the rolled ones are left
 *  as the Sample Save has them. */
const saveText = (
  change: (research: Research) => void = () => {},
  data: Record<string, unknown> = {}
): string => {
  const research = JSON.parse(sampleSave.data.Research) as Research;
  change(research);
  return JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, Research: JSON.stringify(research), ...data },
  });
};
const look = (
  text: string,
  seen: Partial<ResearchLookRequest["seen"]> = {},
  now = NOW
) =>
  researchLook({
    job: "look",
    text,
    receivedAt: NOW - 1000,
    now,
    seen: { hidden: null, trip: null, ...seen },
  });
const alertsOf = (...args: Parameters<typeof look>) =>
  researchAlerts(look(...args), {
    isShown: () => true,
    layoutStands: false,
  });
/** No Lens in the Save: no layout to plan. */
const noLens = (research: Research) => {
  research[7]![7] = 0;
};
const hidden = (points: number) => ({ hidden: { character: 2, points } });
const at = (research: Research, spare: number) => {
  // Levels given back, so that the formula has points left by itself.
  for (let i = 0, left = spare; left > 0; i++) {
    const less = i === 110 ? 0 : Math.min(left, research[0]![i]!);
    research[0]![i]! -= less;
    left -= less;
  }
};

describe("Research Points", () => {
  test("are none while the Save does not say how many are left", () => {
    expect(look(saveText(noLens)).points).toBeNull();
  });

  test("are counted once the screen showed those the Save hides", () => {
    const [alert] = alertsOf(saveText(noLens), hidden(21));
    expect(alert).toEqual({
      id: "research.points",
      title: "Research Points to spend",
      text: expect.stringMatching(
        /^11 Research Points left, and a Grid square can take one\. Start "buy the Grid squares/
      ),
      page: "world7/research",
      runs: [{ scriptId: "world7.research.research", args: ["buy"] }],
    });
    expect(alertsOf(saveText(noLens), hidden(0))).not.toContainEqual(
      expect.objectContaining({ id: "research.points" })
    );
  });

  test("of another character say nothing", () => {
    const other = { hidden: { character: 3, points: 11 } };
    expect(look(saveText(noLens), other).points).toBeNull();
  });

  test("are the least there are while a bonus is missing", () => {
    const { points } = look(
      saveText((research) => {
        noLens(research);
        at(research, 40);
      })
    );
    expect(points).toMatchObject({ isLeast: true });
    expect(points!.count).toBeGreaterThan(0);
  });

  test("raise nothing when no square takes one", () => {
    const full = saveText((research) => {
      noLens(research);
      research[0] = research[0]!.map(() => 20);
    });
    expect(look(full, hidden(5000)).points).toBeNull();
  });
});

describe("Observations", () => {
  const { observations } = look(saveText(noLens));

  test("name the rolls and what can be reached", () => {
    expect(observations).toEqual({ rolls: 8, reachable: [26, 27, 28] });
    expect(
      alertsOf(saveText(noLens)).find(({ id }) => id.endsWith("observations"))
    ).toMatchObject({
      title: "Observation rolls left",
      text: expect.stringContaining(
        "8 rolls left today, and the way is open to Coralcave Coral, Unblinking Eye, Monster Decoy"
      ),
      runs: [{ scriptId: "world7.research.research", args: ["observations"] }],
    });
  });

  test("raise nothing without a roll, or a way the Save knows", () => {
    const spent = saveText((research) => {
      noLens(research);
      research[7]![2] = 0;
    });
    expect(look(spent).observations).toBeNull();
    expect(
      look(saveText(noLens, { KLA_2: undefined })).observations
    ).toBeNull();
  });

  test("leave out sparkles not seen today, until the reset", () => {
    const notSeen = [26, 27, 28].map((observation) => ({
      character: 2,
      observation,
      until: NOW + 1000,
    }));
    const trip = { rolls: null, found: [], notSeen };
    expect(look(saveText(noLens), { trip }).observations).toBeNull();
    const some = { ...trip, notSeen: notSeen.slice(1) };
    expect(look(saveText(noLens), { trip: some }).observations).toEqual({
      rolls: 8,
      reachable: [26],
    });
    expect(look(saveText(noLens), { trip }, NOW + 2000).observations).toEqual(
      observations
    );
  });
});

test("sparkles that a trip of another character did not see are not left out", () => {
  const notSeen = [{ character: 5, observation: 26, until: NOW + 1000 }];
  const trip = { rolls: null, found: [27], notSeen };
  // A find is the account's, whoever made it.
  expect(look(saveText(noLens), { trip }).observations).toEqual({
    rolls: 8,
    reachable: [26, 28],
  });
});

test("the Research level is the highest of any character's", () => {
  const save = (active: number, other: number) => {
    const of = (level: number): number[] => {
      const levels = [...sampleSave.data.Lv0_2];
      levels[20] = level;
      return levels;
    };
    return saveText(noLens, { Lv0_2: of(active), Lv0_5: of(other) });
  };
  const seen = hidden(21);
  // Points and the open Observations follow the level.
  expect(look(save(60, 68), seen)).toEqual(look(save(68, 60), seen));
  expect(look(save(60, 70), seen).points!.count).toBeGreaterThan(
    look(save(60, 68), seen).points!.count
  );
});

describe("a character that cannot teleport", () => {
  const seen = (data: Record<string, unknown>) => {
    const { points, layout, observations } = look(
      saveText((research) => {
        research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
      }, data),
      hidden(21)
    );
    return {
      points: points !== null,
      layout: layout !== null,
      observations: observations !== null,
    };
  };
  const bane = { InventoryOrder_2: JSON.stringify(["Quest105"]) };

  test("has nothing to do: its Runs would end before any work", () => {
    expect(seen({ CurrentMap_2: 1 })).toEqual({
      points: true,
      layout: true,
      observations: true,
    });
    expect(seen({ ...bane, CurrentMap_2: 1 })).toEqual({
      points: false,
      layout: false,
      observations: false,
    });
  });

  test("but in the World 7 town, where the desk is, it can work", () => {
    expect(seen({ ...bane, CurrentMap_2: 300 })).toMatchObject({
      points: true,
      layout: true,
    });
  });
});

test("a Lens outside the Lens panel is a note with no Run, and not in the gain", () => {
  const few = (research: Research) => {
    research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
  };
  const slot = 4;
  const at = (x: number) =>
    look(
      saveText((research) => {
        few(research);
        research[5]!.splice(4 * slot, 3, x, 200, -1);
      })
    );
  const outside = at(300);
  expect(outside.outOfReach).toEqual([
    { kind: expect.any(String), x: 318, y: 250 },
  ]);
  const [note, ...others] = researchNotes(outside);
  expect(others).toEqual([]);
  expect(note).toEqual({
    id: "research.lens-outside",
    text: expect.stringMatching(
      /^A .+ at 318, 250 lies outside the Lens panel, where no Script can take it\. Move it by hand/
    ),
    page: "world7/research",
  });
  const inside = at(800);
  expect(inside.outOfReach).toEqual([]);
  expect(researchNotes(inside)).toEqual([]);
  expect(outside.layout!.gain!).toBeLessThan(inside.layout!.gain!);
});

describe("a Loose Lens", () => {
  /** The best layout of a few Observations, but for one Lens. */
  const few = (research: Research) => {
    research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
  };
  const loose = (research: Research) => {
    few(research);
    research[5]!.splice(4 * 5, 3, 800, 290, -1);
  };

  test("is told with its kind, when a Run can place it", () => {
    expect(look(saveText(few)).loose).toEqual([]);
    const { loose: kinds } = look(saveText(loose));
    expect(kinds).toHaveLength(1);
  });

  test("raises nothing for a character that cannot get to the desk", () => {
    const bane = { InventoryOrder_2: JSON.stringify(["Quest105"]) };
    expect(look(saveText(loose, { ...bane, CurrentMap_2: 1 })).loose).toEqual(
      []
    );
  });

  test("raises nothing when it lies where no Script can take it", () => {
    const outside = saveText((research) => {
      few(research);
      research[5]!.splice(4 * 5, 3, 300, 200, -1);
    });
    expect(look(outside).loose).toEqual([]);
  });

  test("raises the layout alert whatever it gains, and its Run places it", () => {
    const said = (
      layout: ResearchLook["layout"],
      layoutStands: boolean
    ): DashboardAlert[] =>
      researchAlerts(
        {
          character: 2,
          points: null,
          observations: null,
          layout,
          outOfReach: [],
          loose: ["opticalMonocle"],
        },
        { isShown: () => true, layoutStands }
      );
    const runs: DashboardAlert["runs"] = [
      { scriptId: "world7.research.research", args: ["lenses"] },
    ];
    for (const layout of [
      null,
      { gain: 0.009, order: ["lenses"] as const },
      { gain: 0.009, order: ["shapes", "lenses"] as const },
    ]) {
      const alerts = said(layout, false);
      expect(alerts).toEqual([
        expect.objectContaining({ id: "research.layout", runs }),
      ]);
      expect(alerts[0]!.text).toContain("Optical Monocle");
    }
    // The way to a better layout places it too, but not the Grid shapes alone.
    expect(
      said({ gain: 0.05, order: ["shapes", "lenses"] }, true)[0]!.runs
    ).toHaveLength(2);
    expect(said({ gain: 0.05, order: ["shapes"] }, true)[0]!.runs).toEqual(
      runs
    );
  });
});

describe("a Save with nothing to say", () => {
  test("raises nothing", () => {
    expect(alertsOf(JSON.stringify({ data: {} }))).toEqual([]);
    const levels = Object.fromEntries(
      Array.from({ length: 11 }, (_, c) => [`Lv0_${c}`, Array(25).fill(0)])
    );
    expect(alertsOf(saveText(noLens, levels))).toEqual([]);
  });

  test("nor one whose character has not opened World 7", () => {
    const kills = JSON.parse(sampleSave.data.KLA_2) as number[][];
    const closed = kills.map((map) => map.map(() => 5));
    expect(
      alertsOf(
        saveText(undefined, { KLA_2: JSON.stringify(closed) }),
        hidden(11)
      )
    ).toEqual([]);
  });
});

test("the layout names the parts that move, and what it gains", () => {
  const { layout } = look(
    saveText((research) => {
      research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
    })
  );
  expect(layout!.order).toContain("lenses");
  expect(layout!.gain).toBeGreaterThan(0.02);
});

describe("two Saves after each other", () => {
  /** What the planners read is the same in each, unless `change` says so. */
  const ask = (
    change: (research: Research) => void = () => {},
    data: Record<string, unknown> = {},
    seen: ResearchLookRequest["seen"] = { hidden: null, trip: null }
  ): ResearchLookRequest => ({
    job: "look",
    text: saveText((research) => {
      research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
      change(research);
    }, data),
    receivedAt: NOW - 1000,
    now: NOW,
    seen,
  });
  const plans = () => {
    const week = spyOn(weekModule, "planWeek");
    const buys = spyOn(buyModule, "planBuys");
    return {
      made: () => [week.mock.calls.length, buys.mock.calls.length],
      [Symbol.dispose]: () => {
        week.mockRestore();
        buys.mockRestore();
      },
    };
  };
  const points = { hidden: { character: 2, points: 21 }, trip: null };

  test("are planned once when the planners read the same", () => {
    using spies = plans();
    const lookOf = createResearchLook();
    const first = lookOf(ask(undefined, {}, points));
    expect(first.layout).not.toBeNull();
    expect(first.points).not.toBeNull();
    expect(spies.made()).toEqual([1, 1]);
    const again = lookOf(
      ask(undefined, { TimeAway: { GlobalTime: 1, ShopRestock: 2 } }, points)
    );
    expect(again).toEqual(first);
    expect(spies.made()).toEqual([1, 1]);
  });

  test("still say what else changed: the rolls, and the way", () => {
    using spies = plans();
    const lookOf = createResearchLook();
    expect(lookOf(ask()).observations!.rolls).toBe(8);
    const fewer = lookOf(ask((research) => (research[7]![2] = 3)));
    expect(fewer.observations!.rolls).toBe(3);
    const bane = { InventoryOrder_2: JSON.stringify(["Quest105"]) };
    const stuck = lookOf(ask(undefined, { ...bane, CurrentMap_2: 1 }));
    expect(stuck.layout).toBeNull();
    expect(lookOf(ask()).layout).not.toBeNull();
    expect(spies.made()[0]).toBe(1);
  });

  test.each([
    ["Insight", (research: Research) => (research[4]![3]! += 1)],
    ["a Lens", (research: Research) => (research[5]![2] = 3)],
    ["a Grid square", (research: Research) => (research[0]![48] = 1)],
    ["a Grid shape's place", (research: Research) => (research[6]![0]! += 1)],
  ])("are planned anew with other %s", (_, change) => {
    using spies = plans();
    const lookOf = createResearchLook();
    lookOf(ask());
    const after = lookOf(ask(change));
    expect(spies.made()[0]).toBe(2);
    expect(after).toEqual(createResearchLook()(ask(change)));
  });

  test("are planned anew with other Research Points seen on screen", () => {
    using spies = plans();
    const lookOf = createResearchLook();
    lookOf(ask());
    expect(lookOf(ask(undefined, {}, points)).points!.count).toBe(11);
    expect(spies.made()[0]).toBe(2);
  });

  test("try a plan that failed again", () => {
    using _ = spyOn(weekModule, "planWeek").mockImplementationOnce(() => {
      throw new Error("no plan");
    });
    const lookOf = createResearchLook();
    expect(() => lookOf(ask())).toThrow("no plan");
    expect(lookOf(ask()).layout).not.toBeNull();
  });
});

describe("a Save kept from before", () => {
  const kept = (change?: (research: Research) => void) =>
    researchLook({
      job: "look",
      text: saveText((research) => {
        noLens(research);
        change?.(research);
      }),
      receivedAt: NOW - 1000,
      isKept: true,
      now: NOW,
      seen: { hidden: { character: 2, points: 21 }, trip: null },
    });

  test("does not tell the rolls left today, and the rest it does", () => {
    const { observations, points } = kept();
    expect(observations).toBeNull();
    expect(points!.count).toBe(11);
  });
});
