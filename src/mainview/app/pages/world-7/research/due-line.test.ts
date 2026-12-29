// What each row of the Research page says is due, and why (#419).
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PlanAnswer } from "@/shared/research/plan";
import type { ResearchTripState } from "@/types/scripts";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { NO_RATE } from "./measured-rate";
import { ResearchView } from "./research-page";
import type { LensPlanState } from "./use-lens-plan";

/** What the page gets from the main process: nothing yet. */
const MAIN = {
  seen: null,
  tripButton: null,
  buyButton: null,
  lensesButton: null,
  shapesButton: null,
  read: null,
  screen: null,
};

type Research = (number | number[])[][];

/** The Sample Save with `change` made to its `Research`, and at a level. */
const saveText = (change: (key: Research) => void = () => {}, level = 68) => {
  const key = JSON.parse(sampleSave.data.Research) as Research;
  change(key);
  const levels = Object.fromEntries(
    Array.from({ length: 11 }, (_, c) => {
      const own = [...sampleSave.data[`Lv0_${c}` as "Lv0_2"]];
      own[20] = level;
      return [`Lv0_${c}`, own];
    })
  );
  return JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, Research: JSON.stringify(key), ...levels },
  });
};

/** Each row's words on what is due. */
const rows = (
  rawJson = saveText(),
  plan: LensPlanState = PLANNING,
  seen: ResearchTripState | null = null,
  isKept = false
) => {
  const html = renderToStaticMarkup(
    createElement(ResearchView, {
      state: {
        kind: "ready",
        glance: readGlance(rawJson)!,
        newer: false,
        isKept,
        rate: NO_RATE,
      },
      plan,
      ...MAIN,
      seen,
    })
  );
  return Object.fromEntries(
    html
      .split('data-job="')
      .slice(1)
      .map((row) => [
        row.slice(0, row.indexOf('"')),
        /data-due="[^"]*">(.*?<\/span>.*?)<\/span>/
          .exec(row)![1]!
          .replace(/<[^>]+>/g, "")
          .replace(/&#x27;/g, "'"),
      ])
  );
};
const PLANNING: LensPlanState = { kind: "planning" };

/** A plan with as many moves and buys as named; the rows' boards are shut or
 *  show no more than these. */
const planned = (lensMoves: number, shapeMoves: number): LensPlanState => {
  return {
    kind: "ready",
    answer: {
      lenses: {
        lenses: readGlance(saveText())!.saved!.account.lenses,
        moves: lensMoves,
        atOnce: 0,
        in7Days: 0,
        missing: [],
      },
      shapes: {
        moves: Array.from({ length: shapeMoves }, () => ({
          shape: 0,
          kind: "place",
          to: { x: 0, y: 0 },
        })),
        atOnce: 0,
        in7Days: 0,
        missing: [],
      },
      buys: { points: null, buys: [], passedOver: [], unknown: [] },
    } as unknown as PlanAnswer,
  };
};

describe("each row says whether its job is due, and why", () => {
  it("what cannot be told yet, and what it waits for", () => {
    expect(rows()).toEqual({
      observations:
        "due: 8 Observation rolls left, and the way is open to Coralcave Coral, Unblinking Eye, Monster Decoy",
      buy: "due: only the Research screen says whether a Research Point is left: some come from bonuses the app does not read",
      lenses: "not known: it waits for the plan",
      shapes: "not known: it waits for the plan",
    });
  });

  it("the layout, once the plan has a move or none", () => {
    expect(rows(saveText(), planned(12, 0))).toMatchObject({
      lenses: "due: the plan has a move worth making",
      shapes: "not due: no move is worth making now",
    });
  });

  it("a trip without a roll, and one that is left to the player", () => {
    expect(rows(saveText((key) => (key[7]![2] = 0))).observations).toBe(
      "not due: no Observation roll is left before the daily reset"
    );
    const found = saveText((key) => {
      key[2] = key[2]!.map((_, o) => (o === 13 ? 0 : 1));
    });
    expect(rows(found).observations).toBe(
      "not due: no trip goes to the map of Meenie Cactus"
    );
  });

  it("a trip whose way the Save does not tell", () => {
    const { data } = JSON.parse(saveText());
    const lost = JSON.stringify({
      ...sampleSave,
      data: { ...data, KLA_2: undefined },
    });
    expect(rows(lost).observations).toStartWith(
      "not known: 8 Observation rolls left"
    );
  });

  // As the Dashboard alert has it: it goes by all that the trip gave up.
  it("a trip that could not get anywhere today, though the Save lacks the way", () => {
    const { data } = JSON.parse(saveText());
    const lost = JSON.stringify({
      ...sampleSave,
      data: { ...data, KLA_2: undefined },
    });
    const until = Date.now() + 60_000;
    const notSeen = [26, 27, 28].map((observation) => ({
      character: 2,
      observation,
      until,
    }));
    const seen = { rolls: null, found: [], notSeen };
    expect(rows(lost, PLANNING, seen).observations).toContain(
      "not due: a trip today could not get to"
    );
  });

  it("no rolls by a Save kept from before, whatever it says of them", () => {
    const kept = (rolls: number, seen: ResearchTripState | null = null) =>
      rows(
        saveText((key) => (key[7]![2] = rolls)),
        planned(12, 0),
        seen,
        true
      );
    for (const rolls of [0, 8]) {
      expect(kept(rolls)).toMatchObject({
        observations:
          "not known: the Save is one kept from before, so how many Observation rolls are left today is not known until a new one comes",
        lenses: "due: the plan has a move worth making",
      });
    }
    // What a trip of today read in the game is known.
    const now = Date.now();
    const read = { left: 0, seenAt: now, until: now + 60_000 };
    expect(kept(8, { rolls: read, notSeen: [], found: [] }).observations).toBe(
      "not due: no Observation roll is left before the daily reset"
    );
  });

  it("a trip after what the last one saw, though the Save is older", () => {
    const trip = (seen: Partial<ResearchTripState>) =>
      rows(saveText(), PLANNING, {
        rolls: null,
        notSeen: [],
        found: [],
        ...seen,
      }).observations;
    const until = Date.now() + 60_000;
    expect(trip({ rolls: { left: 0, seenAt: Date.now(), until } })).toBe(
      "not due: no Observation roll is left before the daily reset"
    );
    expect(trip({ found: [26, 27, 28] })).toBe(
      "not due: every open Observation is found"
    );
    expect(trip({ notSeen: [{ character: 2, observation: 27, until }] })).toBe(
      "due: 8 Observation rolls left, and the way is open to Coralcave Coral, Monster Decoy"
    );
    const hidden = [26, 27, 28].map((observation) => ({
      character: 2,
      observation,
      until,
    }));
    expect(trip({ notSeen: hidden })).toContain(
      "a trip today could not get to"
    );
  });

  it("level 0", () => {
    const zero = "not due: the Research level is 0";
    expect(rows(saveText(undefined, 0))).toEqual({
      observations: zero,
      buy: zero,
      lenses: zero,
      shapes: zero,
    });
  });

  it("nothing found yet, and no Grid shape", () => {
    const start = saveText((key) => {
      key[0] = key[0]!.map(() => 0);
      key[1] = key[1]!.map(() => -1);
      key[2] = key[2]!.map(() => 0);
      key[7]![7] = 0;
    }, 1);
    expect(rows(start)).toEqual({
      observations: expect.stringContaining("due: 8 Observation rolls left"),
      buy: "not due: the game sells none before the first Lens is placed",
      lenses: "not due: no Observation found is open, so nothing can earn yet",
      shapes:
        "not due: there is no Grid shape yet: the first normally comes at level 20",
    });
  });
});
