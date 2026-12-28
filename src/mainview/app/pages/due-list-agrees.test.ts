// The Due list says of a Save what the page of each Auto says of it (#674). Both
// go by the shared rules; this holds that both also give them the same facts.
import { describe, expect, it } from "bun:test";
import {
  ALL_JOBS as ALL_CONSTRUCTION,
  CONSTRUCTION_JOBS,
  decideDue as decideConstruction,
  withJewelCogsSeen,
} from "@/shared/construction/due";
import {
  dueWords as constructionWords,
  laterText,
} from "@/shared/construction/due-words";
import { decideDue as decideMinehead } from "@/shared/minehead/due";
import { dueWords as mineheadWords } from "@/shared/minehead/due-words";
import type { MineheadState } from "@/types/scripts";
import sampleSave from "../../../../docs/game-data/sample-save.json";
import {
  autoOn,
  CONSTRUCTION,
  listRequest,
  MINEHEAD,
  RECEIVED,
  saveText,
  stateWith,
  TO_RESET,
} from "../../../bun/due-list/testing/facts";
import {
  type ListRequest,
  workOutDueList,
} from "../../../bun/due-list/work-out";
import {
  NO_AUTO as NO_CONSTRUCTION_AUTO,
  NO_HUNT,
} from "./world-3/construction/auto-view";
import { dueNow as constructionNow } from "./world-3/construction/due-now";
import { readGlance as readConstruction } from "./world-3/construction/glance";
import type { BoardPlan } from "./world-3/construction/plan-job";
import type { BoardPlanState } from "./world-3/construction/use-board-plan";
import { readGlance as readMinehead } from "./world-7/minehead/glance";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Soon after the Save, hours later, and after the daily reset. */
const TIMES = [
  RECEIVED + MINUTE,
  RECEIVED + 3 * HOUR,
  RECEIVED + TO_RESET * 1000 + MINUTE,
];

type Given = Partial<ListRequest>;

/** What the list says, given the entry's plan as the worker would have it. */
const listSays = (id: string, given: Given, plan?: unknown) => {
  const say = (more: Given = {}) =>
    workOutDueList(listRequest({ ...given, ...more })).find(
      (one) => one.id === id
    )!;
  const first = say();
  expect(first.error).toBeNull();
  return plan === undefined || first.lacksPlan === null
    ? first.told!
    : say({ plans: { [id]: { key: first.lacksPlan, answer: plan } } }).told!;
};
const words = (id: string, given: Given, plan?: unknown) =>
  listSays(id, given, plan).parts.map(({ state, why }) => ({ state, why }));

const parsed = (key: "Tower" | "FlagU" | "CogO" | "Research") =>
  JSON.parse(sampleSave.data[key]) as unknown[];

describe("Construction", () => {
  const PLAN = {
    drags: [1, 2],
    gain: 0.05,
    used: [],
    hours: new Map([[0, 2]]),
  };
  const duePlan = { ...PLAN, drags: 2 };
  const ready: BoardPlanState = {
    kind: "ready",
    plan: PLAN as unknown as BoardPlan,
  };
  const full = JSON.stringify(
    parsed("Tower").map((value, i) => (i > 65 ? 1e30 : value))
  );
  const flagsFull = JSON.stringify(
    parsed("FlagU").map((filled) => (Number(filled) > 0 ? 1e30 : filled))
  );
  const saves: [string, string][] = [
    ["the Sample Save", saveText()],
    ["one with Full Buildings", saveText({ Tower: full })],
    ["one with full Flags", saveText({ FlagU: flagsFull })],
    ["one that says less", saveText({ Lab: "", Tower: "[]", FlagP: "[]" })],
  ];

  it.each(saves)("is as on the page for %s", (_, text) => {
    const seen = { left: 0, seenAt: RECEIVED };
    // More than the Save proves, so that a third Building shows as full.
    const glance = readConstruction(text, 4)!;
    const page = { ...glance, due: withJewelCogsSeen(glance.due, seen) };
    const state = stateWith({
      constructionTrimmedSlots: 4,
      constructionJewelCogs: seen,
    });
    for (const now of TIMES) {
      for (const plan of [ready, { kind: "planning" }] as BoardPlanState[]) {
        const { verdicts, later } = constructionNow(page, plan, now);
        const isReady = plan.kind === "ready";
        const list = listSays(
          "construction",
          { text, now, state },
          isReady ? duePlan : undefined
        );
        expect(list.parts.map(({ state, why }) => ({ state, why }))).toEqual(
          CONSTRUCTION_JOBS.map((job) => constructionWords(verdicts[job]))
        );
        expect(list.next.map(({ at, what }) => [at, what])).toEqual(
          later.map((event) => [event.at, laterText(event)])
        );
        for (const [i, id] of ["buildings", "flags"].entries()) {
          expect(words(id, { text, now, state })).toEqual([
            constructionWords(verdicts[id as "buildings" | "flags"]),
          ]);
          expect(CONSTRUCTION_JOBS[i]).toBe(id as never);
        }
      }
    }
  });

  it("goes by the switches, and leaves the board when the formula is off", () => {
    const text = saveText();
    const switches = { ...ALL_CONSTRUCTION, trash: false };
    const auto = autoOn({ switches });
    const off = {
      formulaOff: [{ total: "buildRate", screen: 1, rules: 2 }],
    } as never;
    const now = TIMES[0]!;
    const { verdicts } = constructionNow(readConstruction(text)!, ready, now, {
      ...NO_CONSTRUCTION_AUTO,
      isOn: true,
      switches,
      state: off,
    });
    expect(
      words(
        "construction",
        {
          text,
          now,
          autos: { [CONSTRUCTION]: auto },
          state: stateWith({ constructionAuto: off }),
        },
        duePlan
      )
    ).toEqual(CONSTRUCTION_JOBS.map((job) => constructionWords(verdicts[job])));
    expect(verdicts.board.why[0]!.kind).toBe("formulaOff");
  });

  const hunts = [
    { isSwitchedOn: false, isOn: false },
    { isSwitchedOn: true, isOn: false },
    { isSwitchedOn: false, isOn: true },
    { isSwitchedOn: true, isOn: true },
  ];
  it.each(hunts)("goes by the Cog hunt: %o", ({ isSwitchedOn, isOn }) => {
    // Many free Spare places, so that collecting is due without a hunt.
    const cogs = parsed("CogO").map((cog, i) => (i >= 108 ? "Blank" : cog));
    // The Sample Save lacks what tells of the day's Cogs.
    const options = Array.from({ length: 415 }, (_, i) => (i === 311 ? "" : 0));
    const roomy = saveText({
      CogO: JSON.stringify(cogs),
      OptLacc: JSON.stringify(options),
    });
    const { collect } = constructionNow(
      readConstruction(roomy)!,
      ready,
      TIMES[0]!
    ).verdicts;
    expect(collect.why.map(({ kind }) => kind)).toContain("room");
    for (const text of [saveText(), roomy]) {
      const autos = {
        [CONSTRUCTION]: {
          ...autoOn({ hunt: isSwitchedOn }),
          otherModes: isOn ? ["hunt"] : [],
        },
      };
      for (const now of TIMES) {
        for (const plan of [ready, { kind: "planning" }] as BoardPlanState[]) {
          const glance = readConstruction(text)!;
          const { verdicts } = constructionNow(glance, plan, now, {
            ...NO_CONSTRUCTION_AUTO,
            isOn: true,
            hunt: { ...NO_HUNT, isSwitchedOn, isOn },
          });
          const { collect: jewelCogs } = decideConstruction({
            save: glance.due,
            plan: "pending",
            now,
            jewelCogsOnly: true,
            isHunting: isOn,
          });
          const given = { text, now, autos };
          expect(
            words(
              "construction",
              given,
              plan.kind === "ready" ? duePlan : undefined
            )
          ).toEqual(
            CONSTRUCTION_JOBS.map((job) => constructionWords(verdicts[job]))
          );
          // This entry is about the Jewel Cogs alone.
          expect(words("jewelCogs", given)).toEqual([
            constructionWords(jewelCogs),
          ]);
          if (text === roomy && !isOn) {
            // Auto fills them, whatever the hunt's switch says.
            expect(verdicts.collect.why.map(({ kind }) => kind)).toContain(
              "room"
            );
          }
          for (const job of ["trash", "board", "collect"] as const) {
            expect(verdicts[job].why[0]!.kind === "hunting").toBe(isOn);
          }
        }
      }
    }
  });
});

describe("Minehead", () => {
  const PLAN = { buys: [1, 2], savingFor: null };
  const JOBS = ["finish", "buy", "play"] as const;
  const withTries = (left: number): string => {
    const lists = parsed("Research") as unknown[][];
    lists[7] = [...lists[7]!];
    lists[7][8] = left;
    return saveText({ Research: JSON.stringify(lists) });
  };
  const nothing = stateWith().minehead;
  const cases: [string, string, Partial<MineheadState>, object][] = [
    ["the Sample Save", saveText(), {}, {}],
    ["one with two tries left", withTries(2), {}, {}],
    [
      "one with playing switched off",
      withTries(0),
      { boughtOn: null },
      { play: false },
    ],
    [
      "one from before the tries were played",
      withTries(3),
      { triesSeen: { left: 0, seenAt: RECEIVED, saveClock: null } },
      {},
    ],
    [
      "one with a game that stands",
      saveText(),
      {
        unfinished: {
          hp: null,
          lives: null,
          turn: null,
          seenAt: RECEIVED,
          byApp: true,
        },
      },
      {},
    ],
  ];

  it.each(cases)("is as on the page for %s", (_, text, seen, off) => {
    const minehead = { ...nothing, ...seen };
    const switches = { play: true, buy: true, ...off };
    const { due: save } = readMinehead(text)!;
    for (const now of TIMES) {
      for (const plan of [PLAN, "pending"] as const) {
        const verdicts = decideMinehead({
          save,
          remembered: minehead,
          plan,
          now,
          switches,
        });
        // The Save may lack what a plan needs, which the page shows as well.
        const canPlan = readMinehead(text)!.planning.kind === "possible";
        const page = canPlan
          ? verdicts
          : decideMinehead({
              save,
              remembered: minehead,
              plan: "failed",
              now,
              switches,
            });
        expect(
          words(
            "minehead",
            {
              text,
              now,
              state: stateWith({ minehead }),
              autos: { [MINEHEAD]: autoOn(switches) },
            },
            plan === "pending" ? undefined : PLAN
          )
        ).toEqual(JOBS.map((job) => mineheadWords(page[job])));
      }
    }
  });
});
