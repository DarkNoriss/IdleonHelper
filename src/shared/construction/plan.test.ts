import { describe, expect, it, spyOn } from "bun:test";
import type { ConstructionSave } from "@/types/construction-save";
import { cogSlotPrice, flagSlots } from "./cog-slots";
import {
  type CogBoardGoal,
  goalScore,
  goalWeights,
  MEASURED_FOR,
} from "./goal";
import { type CogPlan, planCogs, type PlanOptions } from "./plan";
import {
  constructionCogs,
  EMPTY,
  layCogs,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";
import * as seats from "./seats";
import { surplusCogs } from "./surplus";
import { playOnPaper } from "./testing/paper-game";
import {
  classes,
  GEM_SHOP,
  type SavedCog,
  sampleConstruction,
  withCogs,
} from "./testing/sample";

const SAVE = sampleConstruction(GEM_SHOP);
const ACCOUNT = constructionCogs(SAVE);
const GOALS: CogBoardGoal[] = ["auto", "flags", "build", "exp"];
/** Far fewer than for a real plan, to keep the gate fast. */
const STEPS = 100_000;

const plans = new Map<string, CogPlan>();
/** Each plan of the Sample Save is made once for all tests. */
const planned = (goal: CogBoardGoal): CogPlan => {
  const plan = plans.get(goal) ?? planCogs(SAVE, goal, { steps: STEPS });
  plans.set(goal, plan);
  return plan;
};

const alone = (rate: keyof Rates): Rates => ({
  buildRate: 0,
  constructionExp: 0,
  flaggyRate: 0,
  [rate]: 1,
});

describe("the Sample Save's plan", () => {
  // Proven in research #468 by an exact assignment for each pair of places of
  // the two characters on the board.
  it.each([
    ["buildRate", 1.5432],
    ["constructionExp", 1.0551],
  ] as const)("comes within 1%% of the proven best %s", (rate, best) => {
    const plan = planCogs(SAVE, alone(rate), { scope: "board", steps: STEPS });
    const times = plan.planned[rate] / plan.now[rate];
    expect(times).toBeGreaterThan(best * 0.99);
    expect(times).toBeLessThan(best * 1.0001);
  });

  it.each(GOALS)("holds every Cog once, for %s", (goal) => {
    const sorted = (layout: readonly number[]) =>
      layout.filter((id) => id !== EMPTY).sort((a, b) => a - b);
    expect(sorted(planned(goal).layout)).toEqual(sorted(ACCOUNT.layout));
  });

  it.each(GOALS)("lays only what the game allows, for %s", (goal) => {
    const { layout } = planned(goal);
    const wrong = layout.flatMap((id, place) => {
      const kind = id === EMPTY ? "empty" : ACCOUNT.cogs[id]!.kind;
      const right =
        kind === "empty" ||
        (kind === "small"
          ? place >= SPARE_FROM
          : kind === "player"
            ? place < SPARE_FROM
            : place < 96 || (place >= SPARE_FROM && place < SIDE_FROM));
      return right ? [] : [`${kind} on ${place}`];
    });
    expect(wrong).toEqual([]);
  });

  it.each(GOALS)("is far better than the board as it lies, for %s", (goal) => {
    const { gain, layout, weights } = planned(goal);
    const score = goalScore(SAVE, weights);
    expect(gain).toBeCloseTo(
      Math.exp(score(layCogs(ACCOUNT, layout)) - score(layCogs(ACCOUNT))) - 1,
      9
    );
    expect(gain).toBeGreaterThan(0.1);
  });

  it("changes nothing when it is planned again on its own answer", () => {
    const { layout } = planned("auto");
    const again = planCogs(SAVE, "auto", { layout, steps: STEPS });
    expect(again).toMatchObject({ layout, drags: [], gain: 0 });
  });

  it("is the same for the same Save", () => {
    expect(planCogs(SAVE, "exp", { steps: STEPS })).toEqual(planned("exp"));
  });

  it.each(GOALS)("is what its drags lay on paper, for %s", (goal) => {
    const { drags, layout, staying } = planned(goal);
    expect(playOnPaper(ACCOUNT, ACCOUNT.layout, drags)).toEqual(layout);
    expect(staying).toEqual([]);
  });

  // 57 and 58 are taken to be the Royal Guardian and the Divine Knight (ADR 0066).
  it.each(GOALS)("has only the two builders on the board, for %s", (goal) => {
    const { layout } = planned(goal);
    const characters = (from: number, to: number) =>
      layout
        .slice(from, to)
        .filter((id) => ACCOUNT.cogs[id]?.kind === "player")
        .sort((a, b) => a - b);
    expect(characters(0, 96)).toEqual([57, 58]);
    expect(characters(105, 108)).toEqual([105, 106, 107]);
    expect(characters(96, 108)).toHaveLength(9);
  });

  it("uses no Surplus Cog", () => {
    const { layout, used } = planned("auto");
    for (const place of surplusCogs(SAVE, ACCOUNT)) {
      expect(layout[place]).toBe(ACCOUNT.layout[place]!);
      expect(used).not.toContain(ACCOUNT.layout[place]);
    }
  });

  it("keeps an Excogia square whole", () => {
    const { layout } = planned("auto");
    const corner = layout.indexOf(
      ACCOUNT.cogs.findIndex((cog) => cog?.name === "CogZA00")
    );
    expect(
      [0, 1, 12, 13].map((o) => ACCOUNT.cogs[layout[corner + o]!]?.name)
    ).toEqual(["CogZA00", "CogZA01", "CogZA02", "CogZA03"]);
  });

  it("has no Cog to take back that adds under 0.05% for its drag", () => {
    const { layout, drags, weights } = planned("auto");
    const score = goalScore(SAVE, weights);
    const full = score(layCogs(ACCOUNT, layout));
    // Small cogs: each that came in goes back for the one it replaced
    const swapped = layout.flatMap((id, place) =>
      place >= SIDE_FROM && id !== ACCOUNT.layout[place] ? [place] : []
    );
    expect(swapped.length).toBeGreaterThan(0);
    for (const place of swapped) {
      const board = layCogs(ACCOUNT, layout);
      const old = ACCOUNT.layout[place]!;
      board.swap(place, old === EMPTY ? layout[place]! : board.placeOf(old));
      expect(full - score(board)).toBeGreaterThanOrEqual(0.0005);
    }
    expect(drags.length).toBeLessThan(70);
  });
});

// ── Small accounts ──────────────────────────────────────────────────────────

const player = (n: number, numbers = {}) => ({
  name: `Player_Hero${n}`,
  a: 1000,
  b: 100,
  c: 10,
  ...numbers,
});

const plan = (
  save: ConstructionSave,
  goal: CogBoardGoal | Rates = "auto",
  options: PlanOptions = {}
) => planCogs(save, goal, { steps: 40_000, ...options });

/** Only these places of the board are open; Flags take the others. */
const onlyOpen = (
  save: ConstructionSave,
  open: number[]
): ConstructionSave => ({
  ...save,
  board: save.board.map((slot) => ({
    ...slot,
    open: open.includes(slot.place),
    filled: open.includes(slot.place) ? null : 0,
  })),
});

describe("the best board of a small account", () => {
  const cogs = {
    40: player(1),
    41: { name: "Cog3A00", a: 5 },
    42: { name: "Cog3A00", a: 6 },
    108: { name: "Cog3A00ri", e: 50, h: "right" },
    109: { name: "Cog3A00le", e: 40, h: "left" },
    110: { name: "Cog3A00up", e: 90, h: "up" },
  };

  it("is found among all there are, in the fewest drags", () => {
    // Right of the character `left` boosts it, left of it `right` does; from
    // these three places `up` reaches nobody. So the character goes to the
    // middle, between the two.
    const save = onlyOpen(withCogs(cogs), [40, 41, 42]);
    const { layout, drags, planned: rates } = plan(save, alone("buildRate"));
    expect(layout.slice(40, 43)).toEqual([108, 40, 109]);
    expect(rates.buildRate).toBeCloseTo(1900, 9);
    expect(drags).toHaveLength(3);
  });

  it("has no Cog on a locked place or one a Flag holds", () => {
    const save = onlyOpen(withCogs(cogs), [40, 41, 42]);
    const flags = flagSlots(save);
    expect(flags).toHaveLength(4);
    const { layout } = plan(save);
    expect(
      layout.slice(0, 96).flatMap((id, place) => (id === EMPTY ? [] : [place]))
    ).toEqual([40, 41, 42]);
  });

  it("stays as it lies for less than 1%", () => {
    const save = withCogs({
      40: player(1),
      108: { name: "Cog3A00ri", e: 0.9, h: "right" },
    });
    const { layout, gain, drags } = plan(save, alone("buildRate"));
    expect({ gain, drags }).toEqual({ gain: 0, drags: [] });
    expect(layout[108]).toBe(108);
  });
});

describe("Excogia", () => {
  it("joins four loose pieces", () => {
    const save = withCogs({
      40: player(1),
      5: { name: "CogZA00" },
      108: { name: "CogZA01" },
      70: { name: "CogZA02" },
      109: { name: "CogZA03" },
    });
    const {
      layout,
      planned: rates,
      now,
    } = plan(save, alone("constructionExp"));
    const corner = layout.indexOf(5);
    expect([0, 1, 12, 13].map((offset) => layout[corner + offset])).toEqual([
      5, 108, 70, 109,
    ]);
    expect(rates.constructionExp / now.constructionExp).toBeCloseTo(1.8, 9);
  });
});

const tower = (values: Record<number, number>) =>
  JSON.stringify(Array.from({ length: 100 }, (_, i) => values[i] ?? 0));

describe("characters at the makers, with no Divine Knight or Royal Guardian", () => {
  /** Characters of 1000 an hour: one on the board, one at the Decent maker,
   *  which has this much progress, and two at the Ulti maker. */
  const makers = (progress: number) =>
    withCogs(
      {
        40: player(1),
        99: player(2),
        105: player(3),
        106: player(4),
      },
      { Tower: tower({ 63: progress, 65: 0 }) }
    );
  it("keep one at the best maker and one where a Cog comes within a day", () => {
    const { layout } = plan(makers(0));
    expect(layout[99]).toBe(99);
    expect(layout.slice(105, 108).filter((id) => id !== EMPTY)).toHaveLength(1);
  });

  it("let the last one go where the next Cog is more than a day away", () => {
    // 10 wait; the 11th needs 200 x 3^10 = 11,809,800.
    const { layout } = plan(makers(200 * 3 ** 9));
    expect(layout[99]).toBe(EMPTY);
    expect(layout.slice(0, 96)).toContain(99);
  });

  it("stay when the Cog in their place has no Spare place to go to", () => {
    const { layout, staying } = plan({
      ...onlyOpen(makers(0), [40]),
      sparePlacesUsable: { atLeast: 0, exact: true },
    });
    expect(layout[105]).toBe(105);
    expect(layout[106]).toBe(106);
    expect(staying).toEqual([105, 106]);
  });

  it("stay when none is free to go through to an empty Cog slot", () => {
    const { layout, drags, staying } = plan({
      ...onlyOpen(makers(0), [40, 41]),
      sparePlacesUsable: { atLeast: 0, exact: true },
    });
    expect(layout[41]).toBe(EMPTY);
    expect({ drags, staying }).toEqual({ drags: [], staying: [105, 106] });
  });

  it("are not said to stay for that while a Spare place is free", () => {
    expect(plan(onlyOpen(makers(0), [40])).staying).toEqual([]);
  });
});

describe("a Divine Knight and a Hunter", () => {
  /** The Hunter builds less, and the Divine Knight is at the Ulti maker. */
  const swapped = withCogs(
    { 40: player(1, { a: 10 }), 105: player(2) },
    classes(12)
  );

  it("change places, though the board gets worse by it", () => {
    const { layout, drags } = plan(swapped);
    const place = layout.indexOf(105);
    expect(place).toBeGreaterThanOrEqual(0);
    expect(place).toBeLessThan(96);
    expect(layout.slice(96, 108)).toContain(40);
    const account = constructionCogs(swapped);
    expect(playOnPaper(account, account.layout, drags)).toEqual(layout);
  });

  it("stay changed when it is planned again", () => {
    const { layout } = plan(swapped);
    expect(plan(swapped, "auto", { layout })).toMatchObject({
      layout,
      drags: [],
      gain: 0,
    });
  });

  it("stay where the plan has them when one lay on the only Spare place", () => {
    const save = {
      ...onlyOpen(
        withCogs(
          {
            40: { name: "Cog3A00", a: 5 },
            105: player(1),
            108: player(2, { a: 10 }),
          },
          classes(12)
        ),
        [40]
      ),
      sparePlacesUsable: { atLeast: 1, exact: true },
    };
    const { layout, drags } = plan(save);
    expect(layout[40]).toBe(105);
    const account = constructionCogs(save);
    expect(playOnPaper(account, account.layout, drags)).toEqual(layout);
    expect(plan(save, "auto", { layout }).drags).toEqual([]);
  });

  it("leave a worse board behind when the Hunter was on it too", () => {
    const both = withCogs(
      { 40: player(1, { a: 900 }), 41: player(2) },
      classes(12)
    );
    const { layout, gain, now, planned: rates } = plan(both);
    expect(layout.slice(96, 108)).toContain(40);
    expect(gain).toBeLessThan(0);
    expect(rates.buildRate).toBeLessThan(now.buildRate);
  });

  it("are left alone by a plan of the board alone", () => {
    const { layout } = plan(swapped, "auto", { scope: "board" });
    expect(layout[105]).toBe(105);
  });
});

describe("the Side columns", () => {
  it("keep one Flaggy cog for a build goal, and none with all unlocked", () => {
    const flaggy = (layout: readonly number[]) =>
      layout
        .slice(SIDE_FROM)
        .filter((id) => ACCOUNT.cogs[id]?.small?.rate === "flaggyRate").length;
    expect(flaggy(planned("build").layout)).toBe(1);

    const open = { open: true, filled: null };
    const allOpen: ConstructionSave = {
      ...SAVE,
      board: SAVE.board.map((slot) => ({ ...slot, ...open })),
      sideColumns: SAVE.sideColumns.map((slot) => ({ ...slot, ...open })),
    };
    expect(flaggy(plan(allOpen, "build").layout)).toBe(0);
  });
});

it("weighs by the Cog board goal", () => {
  expect(planned("build").weights).toEqual(goalWeights(SAVE, "build"));
});

describe("Flags that the player moves", () => {
  it("count for the goal where they stand", () => {
    const slots = SAVE.board
      .filter(({ open }) => open === false)
      .slice(-4)
      .map(({ slot }) => slot);
    const save = { ...SAVE, flags: slots };
    const plan = planCogs(save, "flags", { steps: 2000, flagsStay: true });
    const score = goalScore(save, goalWeights(save, "flags"), slots);
    const gain = score(layCogs(ACCOUNT, plan.layout)) - score(layCogs(ACCOUNT));
    expect(plan.gain).toBeCloseTo(Math.exp(gain) - 1, 9);
    expect(slots).not.toEqual(flagSlots(save));
  });
});

// ── Auto ────────────────────────────────────────────────────────────────────

/** Only this Cog slot is locked, so far from full. */
const onlyLocked = (
  save: ConstructionSave,
  slot: number,
  left: number
): ConstructionSave => {
  const lock = <T extends ConstructionSave["board"][number]>(one: T): T => ({
    ...one,
    open: one.slot !== slot,
    filled: one.slot === slot ? cogSlotPrice(slot) - left : null,
  });
  return {
    ...save,
    board: save.board.map(lock),
    sideColumns: save.sideColumns.map(lock),
    flags: [slot],
  };
};

/** The Sample Save with so much of what is left to fill left at each slot. */
const withLeft = (share: number): ConstructionSave => {
  const fill = <T extends ConstructionSave["board"][number]>(one: T): T => {
    const price = cogSlotPrice(one.slot);
    return one.filled === null || one.filled >= price
      ? one
      : { ...one, filled: price - (price - one.filled) * share };
  };
  return {
    ...SAVE,
    board: SAVE.board.map(fill),
    sideColumns: SAVE.sideColumns.map(fill),
  };
};

/** How many plans were made meanwhile: each seats the characters once. */
const plansMade = <T>(work: () => T): { made: number; result: T } => {
  const spy = spyOn(seats, "seatCharacters");
  try {
    const result = work();
    return { made: spy.mock.calls.length, result };
  } finally {
    spy.mockRestore();
  }
};

const FAR = { flaggyRate: 0.05, constructionExp: 1, buildRate: 4 };

describe("Auto", () => {
  const cogs = {
    40: player(1),
    108: { name: "Cog3A00ri", e: 50, h: "right" },
  };
  const SLOT = 0;
  /** What a Flag gains in a day on the board planned for 1 : 1 : 4. */
  const aDay =
    24 *
    plan(onlyLocked(withCogs(cogs), SLOT, 1e6), MEASURED_FOR).planned
      .flaggyRate;
  const away = (days: number, more: Record<number, SavedCog> = {}) =>
    onlyLocked(withCogs({ ...cogs, ...more }), SLOT, days * aDay);

  it("makes one plan while the next Cog slot is near, and two while it is far", () => {
    const near = plansMade(() => plan(away(364)));
    expect(near.made).toBe(1);
    expect(near.result.weights).toEqual(MEASURED_FOR);
    expect(near.result.measured!.next!.slot).toBe(SLOT);
    expect(near.result.measured!.next!.days).toBeCloseTo(364, 6);

    const far = plansMade(() => plan(away(366)));
    expect(far.made).toBe(2);
    expect(far.result.weights).toEqual(FAR);
    expect(far.result.measured!.next!.days).toBeCloseTo(366, 6);
    // What was measured is on the other board, not on the one it lays.
    expect(far.result.measured!.flaggyRate * 24).toBeCloseTo(aDay, 6);
  });

  it("measures nothing with no Cog slot left for a Flag", () => {
    const { made, result } = plansMade(() =>
      plan(onlyLocked(withCogs(cogs), -1, 0))
    );
    expect(made).toBe(1);
    expect(result.measured).toBeNull();
    expect(result.weights).toEqual({ ...FAR, flaggyRate: 0 });
  });

  it("does not take a full Cog slot for the next one", () => {
    const save = away(500);
    const full: ConstructionSave = {
      ...save,
      board: save.board.map((one) =>
        one.slot === 11 ? { ...one, open: false, filled: 1e12 } : one
      ),
      flags: [SLOT, 11],
    };
    const { measured, weights } = plan(full);
    expect(measured!.next!.slot).toBe(SLOT);
    expect(weights).toEqual(FAR);
    // Alone it leaves nothing to wait for, and is locked all the same.
    const alone = plan({ ...onlyLocked(save, 11, 0), flags: [11] });
    expect(alone.measured!.next).toBeNull();
    expect(alone.weights).toEqual(FAR);
  });

  it("counts only the Cog slots with a Flag on them when the player moves the Flags", () => {
    const save = away(100);
    const stay = { flagsStay: true };
    expect(plan(save, "auto", stay).weights).toEqual(MEASURED_FOR);
    const none = plan({ ...save, flags: [] }, "auto", stay);
    expect(none.measured!.next).toBeNull();
    expect(none.weights).toEqual(FAR);
  });

  it("turns to the Flaggy rate for a Cog that brings the next Cog slot within a year", () => {
    const hunted = { name: "Cog3A00ri", g: 100, h: "right" };
    expect(plan(away(500)).weights).toEqual(FAR);
    const { layout, measured, weights } = plan(away(500, { 109: hunted }));
    expect(measured!.next!.days).toBeCloseTo(250, 6);
    expect(weights).toEqual(MEASURED_FOR);
    expect(layout.indexOf(109)).toBeLessThan(96);
  });

  describe.each([
    ["far", SAVE, FAR],
    ["near", withLeft(0.3), MEASURED_FOR],
  ] as const)("on a Save that is %s", (_, save, weights) => {
    const options = { steps: 40_000 };
    let made: CogPlan | undefined;
    /** From today's board, made once for the two tests that ask for it. */
    const fromToday = () => (made ??= planCogs(save, "auto", options));

    it.each([
      ["1 : 1 : 4", MEASURED_FOR],
      ["0.05 : 1 : 4", FAR],
    ] as const)("chooses the same from the board for %s", (__, laid) => {
      const { layout } = planCogs(save, laid, options);
      expect(planCogs(save, "auto", { ...options, layout }).weights).toEqual(
        weights
      );
    });

    it("chooses the same from today's board", () => {
      expect(fromToday().weights).toEqual(weights);
    });

    it("chooses the same from its own answer, and then moves nothing", () => {
      const { layout } = fromToday();
      expect(planCogs(save, "auto", { ...options, layout })).toMatchObject({
        weights,
        drags: [],
      });
    });
  });
});
