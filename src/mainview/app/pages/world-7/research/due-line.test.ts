// What each row of the Research page says is due, and why (#419).
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { dueWords } from "@/shared/research/due-words";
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
  buyButton: () => null,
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
  const levels = [...sampleSave.data.Lv0_2];
  levels[20] = level;
  return JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, Research: JSON.stringify(key), Lv0_2: levels },
  });
};

/** Each row's words on what is due. */
const rows = (
  rawJson = saveText(),
  plan: LensPlanState = PLANNING,
  seen: ResearchTripState | null = null
) => {
  const html = renderToStaticMarkup(
    createElement(ResearchView, {
      state: {
        kind: "ready",
        glance: readGlance(rawJson)!,
        newer: false,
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
  const plan = {
    lenses: readGlance(saveText())!.saved!.account.lenses,
    moves: lensMoves,
    atOnce: 0,
    proven: true,
  };
  return {
    kind: "ready",
    answer: {
      invest: plan,
      once: plan,
      missing: [],
      in30Days: { invest: 0, once: 0, missing: [] },
      shapes: {
        moves: Array.from({ length: shapeMoves }, () => ({
          shape: 0,
          kind: "place",
          to: { x: 0, y: 0 },
        })),
        atOnce: 0,
        in30Days: 0,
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
      lenses:
        "due: Research Auto has not planned yet, and the plan has a move worth making",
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
    expect(trip({ notSeen: [{ observation: 27, until }] })).toBe(
      "due: 8 Observation rolls left, and the way is open to Coralcave Coral, Monster Decoy"
    );
    const hidden = [26, 27, 28].map((observation) => ({ observation, until }));
    expect(trip({ notSeen: hidden })).toContain("did not come into view");
  });

  it("level 0", () => {
    const zero = "not due: the active character is at Research level 0";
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

describe("the words for what a Run leaves", () => {
  const at = new Date(2026, 11, 23, 9, 5).getTime();
  const until = new Date(2026, 11, 24, 9, 5).getTime();

  it("name what is new since the last plan", () => {
    const since = ["level", "lens"] as const;
    expect(
      dueWords({
        due: true,
        why: { kind: "moves", moves: 1, since: [...since] },
      }).why
    ).toBe(
      "the Save shows a new Research level, a new Lens, and the plan has a move worth making"
    );
  });

  it("say when it plans again", () => {
    expect(
      dueWords({ due: false, why: { kind: "planned", at, until } }).why
    ).toBe(
      "planned Wed 09:05, and again Thu 09:05 or when the Save shows something new"
    );
  });

  it("say what a job waits for that ran for nothing", () => {
    expect(
      dueWords({
        due: false,
        why: { kind: "settled", found: "contradicted", until },
      }).why
    ).toBe(
      "the screen did not agree with the Save: it waits for a change in the Save, until Thu 09:05 at the latest"
    );
  });
});
