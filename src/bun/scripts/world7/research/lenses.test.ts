import { afterEach, describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../parsers/research";
import { checkedStep, jobTo } from "../../../../shared/research/lens-job";
import {
  assumedMultiplier,
  PLAN_MULTIPLIER,
  planLenses,
} from "../../../../shared/research/lens-plan";
import type { PlacedLens } from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import { withFewFound } from "../../../../shared/research/testing/known-account";
import { planWeekLenses } from "../../../../shared/research/week-plan";
import type { RawJson } from "../../../../types/raw-json";
import type { Lens } from "../../../../types/research";
import type { Point } from "../../../game/game";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { WorldMapOpen } from "../../game-nav/world-map";
import { createPlayer } from "./lens-player";
import { createLensWork, runLenses } from "./lenses";
import { createResearchCheck, formulaOff } from "./research-check";
import { type ResearchNow, researchNow } from "./research-now";
import {
  createLensSim,
  lensSlots,
  type LensSimOptions,
} from "./testing/lens-sim";
import { visitResearch } from "./visit";

const RESEARCH = parseResearch(sampleSave)!;
const { account: ACCOUNT, character: CHARACTER } = savedAccountOf(RESEARCH)!;
const MULTIPLIER = 779.67;

const saveOf = (
  lenses: readonly Lens[],
  map: number,
  change: (research: number[][]) => void = () => {}
): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as number[][];
  research[5] = [
    ...lensSlots(lenses),
    ...research[5]!.slice(4 * lenses.length),
  ];
  change(research);
  return {
    ...sampleSave,
    data: {
      ...sampleSave.data,
      Research: JSON.stringify(research),
      CurrentMap_2: map,
    },
  } as unknown as RawJson;
};

const sim = (options: Partial<LensSimOptions> = {}) => {
  const made = createLensSim({
    account: ACCOUNT,
    lenses: RESEARCH.lenses,
    multiplier: MULTIPLIER,
    save: saveOf,
    layout: LAYOUT,
    ...options,
  });
  // A Run moves nothing before a Save from after it began.
  made.saves.push(60_000);
  runs.push(made);
  return made;
};
const runs: ReturnType<typeof createLensSim>[] = [];

// The hard rule (ADR 0112), in every test here: left of the Lens panel lie the
// Grid squares, and a press there is a click on one.
afterEach(() => {
  for (const run of runs.splice(0)) {
    for (const call of run.drags()) {
      if (call.op !== "drag") {
        continue;
      }
      const [from, to] = call.args as unknown as [Point, Point];
      for (const { x, y } of [from, to]) {
        expect([x, y, x >= 642 && x < 942 && y >= 71 && y < 397]).toEqual([
          x,
          y,
          true,
        ]);
        expect([x, y].every(Number.isInteger)).toBe(true);
      }
    }
    for (const { x, y } of run.state.pointed) {
      expect([x, y, x >= 642 && x < 942 && y >= 71 && y < 397]).toEqual([
        x,
        y,
        true,
      ]);
    }
    expect(run.state.clickedLenses).toBe(0);
  }
});

/** The layout that is placed, but for the tests of the plan itself: the four
 *  Monocles on 6 and 10 go to 1 and 25, and no EXP per hour changes. */
const PLANNED = "k14 k14 k21 k21 m13 m13 m20 m20 m22 m22 o1 o1 o25 o25".split(
  " "
);
const KINDS = {
  k: "kaleidoscope",
  m: "magnifyingGlass",
  o: "opticalMonocle",
} as const;
const LAYOUT = PLANNED.map((at) => ({
  kind: KINDS[at[0] as keyof typeof KINDS],
  observation: Number(at.slice(1)),
}));

const swapped = (a: number, b: number): Lens[] =>
  RESEARCH.lenses.map((lens, i) =>
    i === a || i === b
      ? { ...lens, observation: RESEARCH.lenses[i === a ? b : a]!.observation }
      : lens
  );

/** Where the layout wants the Lens of a slot. */
const placedAt = (slot: number): number => {
  const { kind } = RESEARCH.lenses[slot]!;
  const nth = RESEARCH.lenses
    .slice(0, slot)
    .filter((lens) => lens.kind === kind).length;
  return LAYOUT.filter((lens) => lens.kind === kind)[nth]!.observation;
};

const warnings = ({ logs }: ReturnType<typeof sim>) =>
  logs.filter((line) => line.startsWith("warn"));

describe("a Run", () => {
  test("puts every Lens in its place and brings the character back", async () => {
    const run = sim();
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.drags()).toHaveLength(4);
    expect(run.character).toMatchObject({
      map: 300,
      auto: "off",
      teleportedTo: [300],
    });
    expect(run.state.open).toBe(false);
    expect(warnings(run)).toEqual([]);
  });

  test("moves nothing before a Save written after it began", async () => {
    const run = sim();
    run.saves.length = 0;
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
    expect(run.drags()).toEqual([]);
    expect(run.character.map).toBe(300);
  });

  test("waits for no Save and moves nothing when every Lens is in its place", async () => {
    const run = sim();
    await runLenses(run.deps);
    // A Save shows the moves, and no other one comes.
    run.saves.push(60_000);
    await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
    const sent = run.drags().length;
    await runLenses(run.deps);
    expect(run.drags()).toHaveLength(sent);
    expect(run.state.open).toBe(false);
    expect(run.logs.at(-2)).toContain("every Lens is where the plan wants it");
  });

  test("ends with the reason when no Observation is found yet", async () => {
    const run = sim({
      save: (lenses, map) =>
        saveOf(lenses, map, (research) => {
          research[2] = research[2]!.map(() => 0);
        }),
    });
    await runLenses(run.deps);
    expect(run.logs.at(-1)).toContain("no Observation is found yet");
    expect(run.character.teleportedTo).toEqual([]);
  });

  test("never teleports a character that a teleport would kill, or in its form", async () => {
    const holds = {
      InventoryOrder_2: ["Quest105"],
      BuffsActive_2: [{ "0": 585, "1": 500, "2": 900, length: 3 }],
    };
    const words = ["kills it when it teleports", "Arcanist form"];
    for (const [i, [key, value]] of Object.entries(holds).entries()) {
      const run = sim({
        save: (lenses, map) => {
          const save = saveOf(lenses, map);
          return { ...save, data: { ...save.data, [key]: value } } as RawJson;
        },
      });
      await expect(runLenses(run.deps)).rejects.toThrow(words[i]!);
      expect(run.character.teleportedTo).toEqual([]);
      expect(run.drags()).toEqual([]);
    }
  });

  test("parks a Lens on the clipboard when every target is full", async () => {
    // A Glass and a Kaleidoscope changed places: 13 and 14 are both full.
    const run = sim({ lenses: swapped(1, 3) });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    const parked = run
      .drags()
      .filter(
        (call) => call.op === "drag" && (call.args[1] as Point).y === 380
      );
    expect(parked).toHaveLength(1);
  });

  test("publishes the rate it read for the page and the alerts", async () => {
    const run = sim();
    await runLenses(run.deps);
    expect(run.published.rate).toMatchObject({ character: CHARACTER });
    expect(run.published.rate!.multiplier).toBeCloseTo(MULTIPLIER, 3);
  });

  test("publishes no rate before it is sure where every Lens lies", async () => {
    // All in their places by the last Save; a Glass was moved by hand since.
    const run = sim({
      lenses: RESEARCH.lenses.map((lens, i) => ({
        ...lens,
        observation: placedAt(i),
      })),
    });
    const glass = run.state.lenses.find(
      ({ kind }) => kind === "magnifyingGlass"
    )!;
    glass.observation = 0;
    run.saves.length = 0;
    await runLenses(run.deps);
    expect(run.logs.join()).toContain("every Lens is where");
    expect(run.drags()).toEqual([]);
    expect(run.published.rate).toBeNull();
  });

  test("moves by the Save alone when the rate is over 1e9", async () => {
    const run = sim({ multiplier: MULTIPLIER * 1e4 });
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(warnings(run)).toEqual([]);
  });
});

describe("a Lens on no Observation at the start", () => {
  const loose = (slot: number, x: number, y: number): Lens[] =>
    RESEARCH.lenses.map((lens, i) =>
      i === slot ? { ...lens, observation: null, x, y } : lens
    );

  // The Save of 28 December: a Monocle where a lost drag left it.
  test("is placed, whatever kind it is", async () => {
    for (const [slot, { kind }] of RESEARCH.lenses.entries()) {
      const run = sim({ lenses: loose(slot, 860, 330) });
      await runLenses(run.deps);
      expect([kind, run.where()]).toEqual([kind, PLANNED]);
    }
  });

  test("is taken from under another one that lies over it", async () => {
    // Right where Lens 0 is drawn alone on Observation 0.
    const lenses = loose(5, 640, 37).map((lens, i) =>
      i === 0 ? { ...lens, observation: 0 } : lens
    );
    const run = sim({ lenses });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
  });

  test("that cannot be moved leaves the one over it on its Observation", async () => {
    const placed = sim();
    await runLenses(placed.deps);
    const last = RESEARCH.lenses.length - 1;
    for (const o of new Set(
      placed.state.lenses.map(({ observation }) => observation!)
    )) {
      // Every other Lens lies as planned, and the last one under them on `o`.
      const run = sim({
        lenses: placed.state.lenses.map((lens, i) =>
          i === last
            ? {
                ...lens,
                observation: null,
                x: 640 + 38 * (o % 8),
                y: 37 + 40 * Math.floor(o / 8),
              }
            : { ...lens }
        ),
        stuck: [last],
      });
      run.saves.push(...Array<number>(6).fill(60_000));
      await runLenses(run.deps).catch(() => {});
      expect([o, run.where().filter((at) => at.endsWith("-"))]).toEqual([
        o,
        [`${RESEARCH.lenses[last]!.kind![0]}-`],
      ]);
    }
  });

  // Every pair of slots, the lower one on top. One test for each two kinds, so
  // that none takes long on a loaded PC.
  const pairs = Map.groupBy(
    RESEARCH.lenses.flatMap((_, under) =>
      Array.from({ length: under }, (__, top) => ({ top, under }))
    ),
    ({ top, under }) =>
      `${RESEARCH.lenses[top]!.kind} over ${RESEARCH.lenses[under]!.kind}`
  );
  test.each([...pairs])(
    "and another one at the same place are both placed, each seen: %s",
    async (_, slots) => {
      for (const { top, under } of slots) {
        const run = sim({
          lenses: RESEARCH.lenses.map((lens, i) =>
            i === top || i === under
              ? { ...lens, observation: null, x: 800, y: 320 }
              : lens
          ),
        });
        await runLenses(run.deps);
        expect([top, under, run.where()]).toEqual([top, under, PLANNED]);
        expect(warnings(run)).toEqual([]);
      }
    }
  );

  test("outside the Lens panel is left there, and the others are placed", async () => {
    // On the Grid squares.
    const [first] = RESEARCH.lenses.keys();
    const run = sim({
      lenses: loose(5, 416, 330).map((lens, i) =>
        i === first ? { ...lens, observation: 0 } : lens
      ),
    });
    await runLenses(run.deps);
    expect(run.where().filter((at) => at.endsWith("-"))).toEqual(["o-"]);
    expect(run.state.lenses[first!]!.observation).not.toBe(0);
    expect(run.state.grabbed).not.toContain(5);
    expect(warnings(run).join()).toContain("outside the Lens panel");
    // It takes no Save but the one before the first move.
    expect(run.logs.join()).not.toContain("plan again");
  });

  test("outside the Lens panel is no reason to clean up after a Run that moved nothing", async () => {
    const run = sim({ lenses: loose(5, 416, 330) });
    const { plan } = run.deps;
    let asked = 0;
    run.deps.plan = async (...args) => {
      // The first only says whether there is work.
      if (++asked === 2) {
        throw new Error("no plan");
      }
      return plan(...args);
    };
    await expect(runLenses(run.deps)).rejects.toThrow(/^no plan$/);
    expect(run.logs.join()).not.toContain("on no Observation");
    expect(run.drags()).toEqual([]);
  });

  test("lies where no click is, wherever the game put it", async () => {
    // The first and the last place of a new Lens, and right on the old click.
    for (const [x, y] of [
      [650, 280],
      [900, 325],
      [882, 330],
    ] as const) {
      const run = sim({ lenses: loose(5, x, y) });
      await runLenses(run.deps);
      expect(run.state.clickedLenses).toBe(0);
      expect(run.where()).toEqual(PLANNED);
    }
  });

  test("is pressed at whole points, however the Save writes its place", async () => {
    const run = sim({ lenses: loose(5, 800.4, 300.7) });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
  });
});

describe("a Lens put aside for a move that fails", () => {
  // The first and the last Lens of each kind, under two that lie over them.
  test.each([
    ["Magnifying Glass", [0, 11]],
    ["Optical Monocle", [5, 9]],
    ["Kaleidoscope", [3, 13]],
  ])(
    "is put back by what the screen says now, and its lost drop is sent again: %s",
    async (_, ones) => {
      const placed = sim();
      await runLenses(placed.deps);
      let wentAside = false;
      for (const stuck of ones) {
        for (const o of [13, 22]) {
          for (const lost of ["left-at-target", "left-at-start"] as const) {
            const run = sim({
              lenses: placed.state.lenses.map((lens, i) =>
                i === stuck
                  ? {
                      ...lens,
                      observation: null,
                      // Right under the first of the two there.
                      x: 634 + 38 * (o % 8),
                      y: 31 + 40 * Math.floor(o / 8),
                    }
                  : { ...lens }
              ),
              stuck: [stuck],
              // The first way back of each is lost.
              outcomeOf: (slot, nth) =>
                nth === 2 && run.state.lenses[slot]!.observation === null
                  ? lost
                  : "works",
            });
            run.saves.push(...Array<number>(8).fill(60_000));
            await runLenses(run.deps).catch(() => {});
            const off = run.state.lenses.flatMap(({ observation }, i) =>
              observation === null ? [i] : []
            );
            expect([stuck, o, lost, off]).toEqual([stuck, o, lost, [stuck]]);
            wentAside ||= run.logs.join().includes("was put aside for");
          }
        }
      }
      expect(wentAside).toBe(true);
    }
  );

  test("from the clipboard does not go to a later place of its own", async () => {
    // The Monocle of slot 5 lies loose. It goes aside, the next move fails, and
    // the moves after it would have put it on 22, off it and back.
    const lenses = RESEARCH.lenses.map((lens, i) =>
      i === 5 ? { ...lens, observation: null, x: 800, y: 280 } : lens
    );
    const glass = lenses.findIndex(({ observation }) => observation === 20);
    const run = sim({
      lenses,
      outcomeOf: (slot, nth) => (slot === glass && nth <= 2 ? "lost" : "works"),
    });
    run.saves.push(...Array<number>(4).fill(60_000));
    const { plan } = run.deps;
    let asked = 0;
    let isPlayed = false;
    run.deps.plan = async (request) => {
      const job = await plan(request);
      if (++asked !== 2) {
        return job;
      }
      isPlayed = true;
      const monocle = { slot: 5, kind: "opticalMonocle" } as const;
      const steps = [
        { ...monocle, from: null, to: null, aside: "out" },
        { slot: glass, kind: "magnifyingGlass", from: 20, to: 19 },
        { ...monocle, from: null, to: 22 },
        { ...monocle, from: 22, to: null, aside: "out" },
        { ...monocle, from: null, to: 22, aside: "back" },
      ] as const;
      const { account, multiplier } = request;
      return {
        ...job,
        steps: steps.map((step) =>
          checkedStep({ account, multiplier }, [request.lenses], step)
        ),
      };
    };
    await runLenses(run.deps);
    expect(isPlayed).toBe(true);
    expect(run.logs.join()).toContain("plan again");
    expect(run.logs.join()).not.toContain("was put aside for");
    expect(run.state.pushedOut).toBe(0);
    expect(run.where()).toEqual(PLANNED);
  });

  test("that does not go back is named in the log", async () => {
    const placed = sim();
    await runLenses(placed.deps);
    const last = RESEARCH.lenses.length - 1;
    const run = sim({
      lenses: placed.state.lenses.map((lens, i) =>
        i === last
          ? { ...lens, observation: null, x: 634 + 38 * 5, y: 31 + 40 }
          : { ...lens }
      ),
      stuck: [last],
      outcomeOf: (_, nth) => (nth === 1 ? "works" : "lost"),
    });
    run.saves.push(...Array<number>(8).fill(60_000));
    await runLenses(run.deps).catch(() => {});
    expect(warnings(run).join("\n")).toMatch(
      /was put aside and is not back on /
    );
  });
});

// The Run of 28 December (#796): "every Lens is in its place", with a Monocle on
// no Observation.
describe("a move that takes another Lens than the one meant", () => {
  const monocles = RESEARCH.lenses.flatMap(({ kind }, slot) =>
    kind === "opticalMonocle" ? [slot] : []
  );
  const [first, second] = [monocles[0]!, monocles[1]!];
  /** Two Monocles lie loose, the second right where the first is to go. */
  const lenses = RESEARCH.lenses.map((lens, i) =>
    i === first
      ? { ...lens, observation: null, x: 860, y: 330 }
      : i === second
        ? { ...lens, observation: null, x: 681, y: 41 }
        : lens
  );
  const layout = RESEARCH.lenses.map(({ kind, observation }, i) => ({
    kind,
    observation: i === first ? 1 : i === second ? 0 : observation,
  }));
  const planned = layout
    .map(({ kind, observation }) => `${kind![0]}${observation}`)
    .sort();

  test("does not happen where a Lens just dropped is drawn larger", async () => {
    const run = sim({ lenses, layout, grows: true });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(planned);
    expect(run.logs.at(-2)).toContain("every Lens is in its place");
  });

  test("is seen before the Run says that every Lens is in its place", async () => {
    const run = sim({
      lenses,
      layout,
      takes: (nth) => (nth === 2 ? first : undefined),
    });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(planned);
    expect(run.logs.join()).toContain("plan again");
  });

  test("each time ends the Run by name, after a few tries", async () => {
    const run = sim({ lenses, layout, takes: () => first });
    run.saves.push(...Array<number>(8).fill(60_000));
    await expect(runLenses(run.deps)).rejects.toThrow(
      /a Lens may be left on no Observation|is left on no Observation/
    );
    expect(run.logs.join()).not.toContain("info: every Lens is in its place");
    expect(run.drags().length).toBeLessThan(20);
  });

  // The Monocles as they lay at 23:06, by slot; the other Lenses are the Sample
  // Save's.
  const real = (grows: boolean) => {
    const at = new Map([
      [5, { observation: null, x: 672, y: 151 }],
      [7, { observation: null, x: 681, y: 41 }],
      [8, { observation: 18, x: 716, y: 117 }],
      [9, { observation: 25, x: 678, y: 157 }],
    ]);
    const to = new Map([
      [5, 1],
      [7, 23],
      [8, 24],
      [9, 12],
    ]);
    const run = sim({
      lenses: RESEARCH.lenses.map((lens, i) => ({ ...lens, ...at.get(i) })),
      layout: RESEARCH.lenses.map(({ kind, observation }, i) => ({
        kind,
        observation: to.get(i) ?? observation,
      })),
      grows,
    });
    run.saves.push(60_000, 60_000);
    return run;
  };
  const isPlaced = (run: ReturnType<typeof sim>) =>
    expect(run.where().filter((one) => one.startsWith("o"))).toEqual([
      "o1",
      "o12",
      "o23",
      "o24",
    ]);
  const SHOPPING_OYSETER = { x: 699, y: 91 };

  test("does not go unseen from the start of that Run", async () => {
    const run = real(true);
    await runLenses(run.deps);
    isPlaced(run);
    expect(run.logs.join()).toContain(
      "another Lens may have been taken: the Insight rate of Shopping Oyseter reads 0"
    );
  });

  test("is pressed for farther away, and read for, from the start of that Run", async () => {
    const run = real(false);
    await runLenses(run.deps);
    isPlaced(run);
    expect(warnings(run)).toEqual([]);
    const [, move] = run.drags();
    if (move?.op !== "drag") {
      throw new Error("no second drag");
    }
    const [from] = move.args as unknown as [Point];
    // The Monocle just placed on Shopping Oyseter has its middle there.
    expect(Math.hypot(from.x - 696, from.y - 87)).toBeGreaterThan(18.4);
    // For its own move, after the next one, and at the end.
    expect(
      run.state.pointed.filter(
        ({ x, y }) => x === SHOPPING_OYSETER.x && y === SHOPPING_OYSETER.y
      )
    ).toHaveLength(3);
  });

  test("is looked out for no farther once a Save showed where it lies", async () => {
    for (const isSeen of [false, true]) {
      const run = real(false);
      run.state.open = true;
      let lenses = run.state.lenses.map((lens) => ({ ...lens }));
      const account = { ...ACCOUNT, lenses };
      const player = createPlayer(run.deps, () => {});
      player.begin({ account, multiplier: MULTIPLIER });
      for (const [slot, to] of [
        [5, 1],
        [7, 23],
      ] as const) {
        run.state.pointed.length = 0;
        const step = checkedStep(
          { account, multiplier: MULTIPLIER },
          [lenses],
          { slot, kind: "opticalMonocle", from: null, to }
        );
        const played = await player.play(lenses, step);
        expect(played.ok).toBe(true);
        ({ lenses } = played);
        if (isSeen) {
          player.sawMoves();
        }
      }
      // The line of the Lens dropped before is read for the second press.
      const looks = run.state.pointed.filter(
        ({ x, y }) => x === SHOPPING_OYSETER.x && y === SHOPPING_OYSETER.y
      );
      expect([isSeen, looks.length]).toEqual([isSeen, isSeen ? 0 : 1]);
    }
  });

  test("that no line shows is seen in a Save", async () => {
    const run = sim({ multiplier: MULTIPLIER * 1e9, lenses, layout });
    run.saves.length = 0;
    run.saves.push(60_000);
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
    expect(run.logs.join()).not.toContain("is in its place");
  });
});

test("a Lens that goes off after its own move is seen before the end line", async () => {
  // A Monocle changes no total rate, and its own move was checked before.
  let drags = 0;
  const slot = RESEARCH.lenses.findIndex(
    ({ kind }) => kind === "opticalMonocle"
  );
  const run = sim({
    onCall: (op, { lenses }) => {
      if (op === "drag" && ++drags === 4) {
        Object.assign(lenses[slot]!, { observation: null, x: 800, y: 290 });
      }
    },
  });
  run.saves.push(60_000, 60_000);
  await runLenses(run.deps);
  expect(run.where()).toEqual(PLANNED);
  expect(run.logs.join()).toContain("plan again");
});

describe("the log of the end proof", () => {
  const proofs = ({ logs }: ReturnType<typeof sim>) =>
    logs.filter((line) => line.includes("proven in place"));
  const endLine = ({ logs }: ReturnType<typeof sim>) =>
    logs.findIndex((line) => line.startsWith("info: every Lens is in its"));

  test("says how many Lenses a line proved, right before the end line", async () => {
    const run = sim();
    await runLenses(run.deps);
    expect(proofs(run)).toEqual([
      "info: proven in place: 14 Lenses by a line on screen, 0 by a Save",
    ]);
    expect(run.logs[endLine(run) - 1]).toBe(proofs(run)[0]!);
  });

  test("says how many a Save proved", async () => {
    const run = sim({ multiplier: MULTIPLIER * 1e4 });
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(proofs(run)).toEqual([
      "info: proven in place: 0 Lenses by a line on screen, 14 by a Save",
    ]);
    expect(run.logs[endLine(run) - 1]).toBe(proofs(run)[0]!);
  });

  test("names each read that does not agree, and the proof once a Run", async () => {
    let drags = 0;
    const slot = RESEARCH.lenses.findIndex(
      ({ kind }) => kind === "opticalMonocle"
    );
    const run = sim({
      onCall: (op, { lenses }) => {
        if (op === "drag" && ++drags === 4) {
          Object.assign(lenses[slot]!, { observation: null, x: 800, y: 290 });
        }
      },
    });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    const reads = run.logs.filter((line) => line.includes("the end check"));
    // Read once more, before the wait for a Save.
    expect(reads).toHaveLength(2);
    for (const line of reads) {
      expect(line).toMatch(
        /^info: the end check: the Insight rate of .+ reads [\d,]+, expected [\d,]+, after \d+ mouse moves to \d+, \d+; the line there says ".+"$/
      );
    }
    expect(proofs(run)).toHaveLength(1);
  });
});

test("one mouse move the game misses at the end costs no wait for a Save", async () => {
  const run = sim();
  const { game } = run.deps;
  const { hover } = game;
  let after = 0;
  game.hover = async (point) => {
    // The first two after the last drag are its own check.
    after += run.drags().length === 4 ? 1 : 0;
    if (after !== 3 && after !== 4) {
      await hover(point);
    }
  };
  await runLenses(run.deps);
  expect(after).toBeGreaterThan(4);
  expect(run.where()).toEqual(PLANNED);
  expect(warnings(run)).toEqual([]);
});

describe("a hover the game does not take", () => {
  test("is sent again until the line shows, with no drag and no Save more", async () => {
    const run = sim({ mergesMoves: true });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.drags()).toHaveLength(4);
    expect(warnings(run)).toEqual([]);
    expect(run.keptFrames).toEqual([]);
    expect(run.logs).toContain(
      "info: proven in place: 14 Lenses by a line on screen, 0 by a Save"
    );
    expect(run.logs).toContain(
      "info: the end check: the Research rate of Stalagtite showed after 4 mouse moves"
    );
  });

  test("with a line that never shows, says what was read and where, and a Save proves the Lenses", async () => {
    const run = sim({ noPanel: [20] });
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(run.drags()).toHaveLength(4);
    const reads = run.logs.filter((line) => line.includes("the end check"));
    expect(reads).toHaveLength(2);
    for (const line of reads) {
      expect(line).toMatch(
        /^info: the end check: the Research rate of Stalagtite reads no number, expected [\d,]+, after 12 mouse moves to 813, 171; the line there says ""$/
      );
    }
    expect(run.keptFrames).toEqual(["lens-end-check", "lens-end-check"]);
    expect(run.logs.filter((line) => line.includes("proven in place"))).toEqual(
      ["info: proven in place: 0 Lenses by a line on screen, 14 by a Save"]
    );
  });
});

describe("the panel of the Observation read before that stays up", () => {
  /** The Monocles on 1 and on 25 give the same Insight rate, and 25 is read
   *  right after 1. From the end check of 1 on, the game draws nothing for
   *  `ms` after each click, until a Save comes. */
  const staysFor = (ms: number, onRead: (lenses: Lens[]) => void) => {
    let isRead = false;
    let saves = 0;
    const run = sim({
      drawsNothing: () => (isRead && run.saves.length === saves ? ms : 0),
    });
    run.saves.push(60_000, 60_000);
    const { hover } = run.deps.game;
    run.deps.game.hover = async (point) => {
      await hover(point);
      // On Observation 1, after the last move of the plan.
      if (
        !isRead &&
        run.drags().length === 4 &&
        point.x === 699 &&
        point.y === 91
      ) {
        isRead = true;
        saves = run.saves.length;
        onRead(run.state.lenses);
      }
      isRead &&= run.drags().length === 4;
    };
    return run;
  };

  test("proves no Lens of the next one by its line", async () => {
    const run = staysFor(1000, (lenses) => {
      const off = lenses.find(({ observation }) => observation === 25)!;
      Object.assign(off, { observation: null, x: 800, y: 290 });
    });
    await runLenses(run.deps);
    expect(run.logs.join()).toContain(
      "the end check: the Insight rate of Space Drip reads"
    );
    expect(run.logs.join()).toContain("plan again");
    expect(run.where()).toEqual(PLANNED);
  });

  test("for a second costs no Save when every Lens is there", async () => {
    const run = staysFor(1000, () => {});
    await runLenses(run.deps);
    expect(warnings(run)).toEqual([]);
    expect(run.logs).toContain(
      "info: proven in place: 14 Lenses by a line on screen, 0 by a Save"
    );
  });

  test("for longer fails the read by name, with no mouse move, and a Save proves the Lenses", async () => {
    const run = staysFor(5000, () => {});
    await runLenses(run.deps);
    expect(
      run.logs.filter((line) =>
        line.includes(
          "the Insight rate of Space Drip is not read: after 11 looks the total rate does not show, so an older panel may still be up"
        )
      )
    ).toHaveLength(2);
    expect(run.logs.join()).toMatch(
      /Insight rate of Space Drip reads no number, expected [\d,]+, after 0 mouse moves/
    );
    expect(run.logs).toContain(
      "info: proven in place: 0 Lenses by a line on screen, 14 by a Save"
    );
    expect(run.drags()).toHaveLength(4);
  });
});

describe("one Lens move, with a layout that is given", () => {
  /** Plays the way from `from` to `to`, and says where the Lenses are and
   *  are believed to be. */
  const place = async (
    from: Record<number, number>,
    to: Record<number, number>,
    drags: LensSimOptions["drags"],
    /** This one lies on no Observation at the start, over that one. */
    over?: { slot: number; observation: number },
    /** Told each Lens a drag took, and the log until then. */
    onTaken: (slot: number, logs: readonly string[]) => void = () => {}
  ) => {
    const lying = (at: Record<number, number>): Lens[] =>
      RESEARCH.lenses.map((lens, i) => ({
        ...lens,
        observation: at[i] ?? lens.observation,
      }));
    const lenses = lying(from);
    if (over !== undefined) {
      const { slot, observation: o } = over;
      const [x, y] = [640 + 38 * (o % 8), 37 + 40 * Math.floor(o / 8)];
      lenses[slot] = { ...lenses[slot]!, observation: null, x, y };
    }
    const run = sim({
      lenses,
      drags,
      outcomeOf: (slot) => {
        onTaken(slot, run.logs);
        return undefined;
      },
    });
    run.saves.push(...Array<number>(6).fill(60_000));
    const research = researchNow(run.deps);
    if (typeof research === "string") {
      throw new Error(research);
    }
    await visitResearch(
      run.deps,
      { whereabouts: research.saved().whereabouts, left: () => "" },
      async (reopen) => {
        const check = createResearchCheck(run.deps, research, {
          reopen,
          nothingDone: "",
        });
        const known = await check.makeSure({
          withLenses: true,
          isDone: async () => false,
        });
        await createLensWork(run.deps, research, check, lying(to)).place(
          known!.total
        );
      }
    );
    const write = (lenses: readonly Lens[]) =>
      lenses.map(({ kind, observation }) => `${kind![0]}${observation}`).sort();
    return {
      run,
      is: write(run.state.lenses),
      believed: write(research.lenses().lenses),
      wanted: write(lying(to)),
    };
  };
  test("sends no second press when no line tells whether the Lens left", async () => {
    // A Kaleidoscope on Observation 0 strengthens nothing, so nothing on screen
    // changes when it leaves. Another Lens shares its place.
    const kaleidoscopes = slots("kaleidoscope");
    for (const other of [
      ...kaleidoscopes.slice(1),
      ...slots("opticalMonocle"),
      ...slots("magnifyingGlass"),
    ]) {
      for (const [first, second] of [
        [kaleidoscopes[0]!, other],
        [kaleidoscopes.at(-1)!, other],
      ] as const) {
        if (first === second) {
          continue;
        }
        for (const lost of ["left-at-target", "left-at-start"] as const) {
          /** Taken before a newer Save said where the Lenses are. */
          const blind: number[] = [];
          const { run, is, believed, wanted } = await place(
            { [first]: 0, [second]: 0 },
            { [first]: 12, [second]: 0 },
            [lost],
            undefined,
            (slot, logs) => {
              if (!logs.join().includes("plan again")) {
                blind.push(slot);
              }
            }
          );
          expect(blind).toHaveLength(1);
          expect([first, second, lost, is]).toEqual([
            first,
            second,
            lost,
            wanted,
          ]);
          expect(believed).toEqual(is);
          expect(run.logs.join()).toMatch(
            /cannot tell whether the Kaleidoscope left /
          );
          expect(run.state.pushedOut).toBe(0);
        }
      }
    }
  });

  test("a parked Lens whose drop was lost is not taken by a later press", async () => {
    const [glass, glass2] = slots("magnifyingGlass");
    const [monocle, monocle2] = slots("opticalMonocle");
    const [kaleidoscope, kaleidoscope2] = slots("kaleidoscope");
    for (const lost of ["left-at-start", "left-at-target"] as const) {
      for (const [a, b, c, d] of [
        [glass, monocle, kaleidoscope, monocle2],
        [monocle, glass, kaleidoscope, glass2],
        [glass, kaleidoscope, monocle, monocle2],
        [kaleidoscope, glass, monocle, glass2],
        [monocle, monocle2, glass, kaleidoscope2],
        [glass, glass2, monocle, kaleidoscope],
      ] as [number, number, number, number][]) {
        // Two full Observations change both Lenses. One waits, and the other
        // one of its Observation is taken after it.
        const from = { [a]: 12, [b]: 12, [c]: 5, [d]: 5 };
        /** The log when a press took a Lens of another kind than the move's. */
        let wrongAt: number | null = null;
        const { run, is, believed, wanted } = await place(
          from,
          { [a]: 5, [b]: 5, [c]: 12, [d]: 12 },
          [lost],
          undefined,
          (slot, logs) => {
            if (slot < 0) {
              return;
            }
            // After one, only a newer Save lets another press be sent.
            if (wrongAt !== null) {
              expect(logs.slice(wrongAt).join()).toContain("plan again");
              wrongAt = null;
            }
            const move = logs.findLast((line) => line.includes(": move "))!;
            const name = {
              magnifyingGlass: "Magnifying Glass",
              opticalMonocle: "Optical Monocle",
              kaleidoscope: "Kaleidoscope",
            }[RESEARCH.lenses[slot]!.kind!];
            if (!move.includes(`: ${name} from`)) {
              wrongAt = logs.length;
            }
          }
        );
        expect([a, b, c, d, lost, is]).toEqual([a, b, c, d, lost, wanted]);
        expect(believed).toEqual(is);
        expect(run.state.pushedOut).toBe(0);
      }
    }
  });

  test("is played on by the Save's slots when an untold move took an alike Lens", async () => {
    // Over 1e9 no line tells. The first press takes the other loose Monocle, and
    // the Glass that leaves 13 makes the third move wait for a Save.
    const [first, second] = slots("opticalMonocle") as [number, number];
    const glass = RESEARCH.lenses.findIndex(
      ({ observation }) => observation === 13
    );
    const lenses = RESEARCH.lenses.map((lens, i) =>
      i === first
        ? { ...lens, observation: null, x: 860, y: 330 }
        : i === second
          ? { ...lens, observation: null, x: 760, y: 300 }
          : lens
    );
    const to = new Map([
      [first, 1],
      [second, 13],
      [glass, 0],
    ]);
    const layout = RESEARCH.lenses.map(({ kind, observation }, i) => ({
      kind,
      observation: to.get(i) ?? observation,
    }));
    const run = sim({
      multiplier: MULTIPLIER * 1e9,
      lenses,
      layout,
      takes: (nth) => (nth === 1 ? second : undefined),
    });
    run.saves.push(60_000, 60_000, 60_000);
    await runLenses(run.deps);
    expect(run.state.grabbed).toEqual([second, glass, first]);
    expect(run.where()).toEqual(
      layout.map(({ kind, observation }) => `${kind![0]}${observation}`).sort()
    );
    expect(run.logs.join()).not.toContain("plan again");
  });

  test("looks for a Lens where the alike one lay that an untold move left there", async () => {
    const [first, second] = slots("kaleidoscope") as [number, number];
    // The second one lies 8 pixels beside the first, which is on 12.
    let lenses = RESEARCH.lenses.map((lens, i) =>
      i === first
        ? { ...lens, observation: 12 }
        : i === second
          ? { ...lens, observation: null, x: 800, y: 77 }
          : { ...lens }
    );
    // The first goes aside and its drop is lost, so it lies where it was. The
    // press for the second takes it, and on Observation 0 no line tells a
    // Kaleidoscope.
    const run = sim({
      lenses,
      drags: ["left-at-start"],
      takes: (nth) => (nth === 2 ? first : undefined),
    });
    run.state.open = true;
    const basis = { account: { ...ACCOUNT, lenses }, multiplier: MULTIPLIER };
    const player = createPlayer(run.deps, () => {});
    player.begin(basis);
    const told: boolean[] = [];
    for (const [slot, to] of [
      [first, null],
      [second, 0],
      [first, 12],
    ] as const) {
      const from = lenses[slot]!.observation;
      const step = checkedStep(basis, [lenses], {
        slot,
        kind: "kaleidoscope",
        from,
        to,
      });
      const played = await player.play(lenses, step);
      if (!played.ok) {
        throw new Error(played.reason);
      }
      told.push(played.told);
      ({ lenses } = played);
    }
    expect(told).toEqual([true, false, true]);
    // Two at the clipboard, one at its old place, then where the other lay.
    expect(run.drags()).toHaveLength(6);
    expect(run.state.lenses[first]!.observation).toBe(0);
    expect(run.state.lenses[second]!.observation).toBe(12);
  });

  const slots = (kind: string) =>
    RESEARCH.lenses.flatMap((lens, i) => (lens.kind === kind ? [i] : []));

  test("never takes the other Lens of the old place unseen", async () => {
    const [glass] = slots("magnifyingGlass");
    for (const monocle of slots("opticalMonocle")) {
      const { is, believed, wanted } = await place(
        { [glass!]: 0, [monocle]: 0 },
        { [glass!]: 2, [monocle]: 0 },
        ["left-at-target", "lost"]
      );
      expect(is).toEqual(wanted);
      expect(believed).toEqual(is);
    }
  });

  test("sees a Kaleidoscope that is lost on the way to a place it strengthens nothing from", async () => {
    const [kaleidoscope] = slots("kaleidoscope");
    for (const lost of ["left-at-start", "left-at-target"] as const) {
      const { is, believed, wanted } = await place({}, { [kaleidoscope!]: 0 }, [
        lost,
      ]);
      expect(is).toEqual(wanted);
      expect(believed).toEqual(is);
    }
  });

  test("never presses where a drag that took nothing would have left it", async () => {
    // Put on the clipboard from the right side, and then to the left side: the
    // first drop is lost, and the press at the empty old place takes nothing.
    const [monocle, ...rest] = slots("opticalMonocle");
    const start = RESEARCH.lenses.map((lens, i) => ({
      ...lens,
      observation:
        i === monocle ? 15 : rest.includes(i) ? 10 : lens.observation,
    }));
    for (const lost of ["left-at-target", "left-at-start"] as const) {
      const run = sim({ lenses: start, drags: ["works", lost] });
      const player = createPlayer(run.deps, () => {});
      const research = researchNow(run.deps) as ResearchNow;
      let lenses = research.lenses().lenses;
      await visitResearch(
        run.deps,
        { whereabouts: research.saved().whereabouts, left: () => "" },
        async (openResearch) => {
          await openResearch();
          for (const observation of [null, 0]) {
            const { steps } = jobTo(
              lenses.map((lens, i) =>
                i === monocle ? { ...lens, observation } : lens
              ),
              { account: ACCOUNT, lenses, multiplier: MULTIPLIER }
            );
            expect(steps).toHaveLength(1);
            const played = await player.play(lenses, steps[0]!);
            expect(played).toMatchObject({ ok: true, told: true });
            ({ lenses } = played as { lenses: Lens[] });
          }
        }
      );
      expect(run.state.lenses[monocle!]!.observation).toBe(0);
    }
  });

  test("from the clipboard never takes the alike one under it for the Lens", async () => {
    const [upper, lower, ...rest] = slots("opticalMonocle");
    const on10 = Object.fromEntries(rest.map((slot) => [slot, 10]));
    for (const lost of ["left-at-target", "left-at-start", "lost"] as const) {
      const { is, believed, wanted } = await place(
        { ...on10, [lower!]: 0 },
        { ...on10, [lower!]: 0, [upper!]: 25 },
        [lost],
        { slot: upper!, observation: 0 }
      );
      expect(is).toEqual(wanted);
      expect(believed).toEqual(is);
    }
  });

  test("takes an arrival for one when the twin of the Lens stays behind", async () => {
    for (const slot of slots("kaleidoscope")) {
      for (const lost of ["left-at-start", "left-at-target"] as const) {
        const { run, is, believed, wanted } = await place({}, { [slot]: 12 }, [
          lost,
        ]);
        expect(is).toEqual(wanted);
        expect(believed).toEqual(is);
        expect(run.logs.join()).not.toContain("another Lens may have come");
        expect(run.logs.join()).not.toContain("plan again");
      }
    }
  });

  test("finds a Lens again whose drops are lost one after the other", async () => {
    const lost = ["left-at-start", "left-at-target", "lost"] as const;
    for (const slot of [0, 3, 5, 9]) {
      for (const first of lost) {
        for (const second of lost) {
          for (const third of lost) {
            const { run, is, believed, wanted } = await place(
              {},
              { [slot]: 12 },
              [first, second, third]
            );
            expect([slot, first, second, third, is]).toEqual([
              slot,
              first,
              second,
              third,
              wanted,
            ]);
            expect(believed).toEqual(is);
            expect(run.state.pushedOut).toBe(0);
          }
        }
      }
    }
  });
});

describe("a Save that is old", () => {
  test("a Lens moved by hand is seen in a newer one, and the plan is new", async () => {
    const run = sim();
    await runLenses(run.deps);
    run.saves.push(60_000);
    // Back by hand in a Save, then a Glass goes off by hand after it.
    run.state.lenses = RESEARCH.lenses.map((lens) => ({ ...lens }));
    await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
    run.state.lenses[1]!.observation = 0;
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(warnings(run)).toEqual([]);
  });

  test("an old Save that is received again does not count as a newer one", async () => {
    for (const again of [
      (now: number) => ({ receivedAt: now }),
      (now: number) => ({ receivedAt: now, lastUpdated: now, fromCache: true }),
      // Built again from the same game data, as for a companion update.
      (now: number, { save }: SaveSnapshot) => ({
        receivedAt: now,
        lastUpdated: now,
        save: structuredClone(save),
      }),
    ]) {
      const run = sim();
      run.saves.length = 0;
      const old = run.deps.save.latest()!;
      let handed = false;
      const { waitForNewer } = run.deps.save;
      run.deps.save.waitForNewer = async (after, options) => {
        if (handed) {
          return waitForNewer(after, options);
        }
        handed = true;
        await run.deps.wait(60_000);
        return { ...old, ...again(run.deps.now(), old) };
      };
      await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
      expect(run.drags()).toEqual([]);
    }
  });

  test("one that is built again between two Runs does not show the moves, so a newer one is waited for", async () => {
    const run = sim();
    await runLenses(run.deps);
    const old = run.deps.save.latest()!;
    await run.deps.wait(60_000);
    const now = run.deps.now();
    run.deps.save.latest = () => ({
      ...old,
      save: structuredClone(old.save),
      lastUpdated: now,
      receivedAt: now,
    });
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
    expect(run.logs.join()).toContain("older than what an earlier Run did");
    expect(run.drags()).toHaveLength(4);
  });

  test("another level on screen than in the newer Save stops the Run", async () => {
    const run = sim({ level: 69 });
    await expect(runLenses(run.deps)).rejects.toThrow("Research level");
    expect(run.drags()).toEqual([]);
  });
});

describe("a character that arrives far from the desk", () => {
  test("walks to it", async () => {
    const run = sim({ map: 301, stepsToDesk: 3 });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.character).toMatchObject({
      map: 300,
      auto: "off",
      teleportedTo: [300],
    });
  });

  test("moves nothing when no walk shows it", async () => {
    const run = sim({ map: 301, stepsToDesk: 100 });
    await expect(runLenses(run.deps)).rejects.toThrow("not in view");
    expect(run.drags()).toEqual([]);
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
  });
});

describe("a drag the game loses", () => {
  test("is sent once more", async () => {
    const run = sim({ drags: ["lost"] });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.drags()).toHaveLength(5);
  });

  test("twice makes it plan again from a newer Save, once", async () => {
    const run = sim({ drags: ["works", "lost", "lost"] });
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.logs.join()).toContain("took none of 2 drags");
  });

  test("four times ends the Run by name, with the character back", async () => {
    const run = sim({ drags: ["lost", "lost", "lost", "lost"] });
    run.saves.push(60_000);
    await expect(runLenses(run.deps)).rejects.toThrow("took none of 2 drags");
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
  });

  // The halved and the zero reads of 26 and 28 December (#757): each is the
  // Lens off its Observation, or not on its target yet.
  test("that lifted the Lens and lost the drop is dropped again, with no Save", async () => {
    for (const lost of ["left-at-start", "left-at-target"] as const) {
      const run = sim({ drags: [lost] });
      await runLenses(run.deps);
      expect(run.where()).toEqual(PLANNED);
      expect(run.drags().length).toBeLessThanOrEqual(6);
      expect(run.logs.join()).not.toContain("plan again");
      const said = warnings(run).join();
      expect(said).toMatch(/left .+ and did not arrive on /);
      expect(said).toMatch(/went from [\d,]+ to [\d,]+/);
      expect(said).not.toContain("predicted");
    }
  });

  test("whose release the game gets to late still lands: the mouse waits there", async () => {
    const run = sim({ drags: ["stalled", "stalled", "stalled", "stalled"] });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(warnings(run)).toEqual([]);
  });

  test("whose release the game gets to after the next click is placed all the same, with no Save", async () => {
    // Four moves and the drops again. From 600 ms on the mouse is back on the
    // target, for the read of its panel, so the late release lands there.
    const sent = {
      start: { 350: 6, 500: 6, 700: 4, 1000: 4 },
      target: { 350: 5, 500: 5, 700: 4, 1000: 4 },
    };
    for (const drew of ["start", "target"] as const) {
      for (const ms of [350, 500, 700, 1000] as const) {
        const run = sim({ drags: ["stalled"], stall: { ms, drew } });
        await runLenses(run.deps);
        expect([drew, ms, run.where()]).toEqual([drew, ms, PLANNED]);
        expect([drew, ms, run.drags().length]).toEqual([
          drew,
          ms,
          sent[drew][ms],
        ]);
        expect(run.logs.join()).not.toContain("plan again");
      }
    }
  });

  test("whose release the game gets to with the mouse on another Observation is seen there, and moved on", async () => {
    // With the total over 1e9 a Kaleidoscope is told by the panel of a neighbour, where the
    // mouse is 600 ms after the drop.
    const slot = RESEARCH.lenses.findIndex(
      ({ kind }) => kind === "kaleidoscope"
    );
    // That neighbour, 20, has a free place: one of its Glasses lies on 0.
    const glass = RESEARCH.lenses.findIndex(
      ({ observation }) => observation === 20
    );
    const lenses = RESEARCH.lenses.map((lens, i) =>
      i === glass ? { ...lens, observation: 0 } : lens
    );
    const layout = lenses.map(({ kind, observation }, i) => ({
      kind,
      observation: i === slot ? 12 : observation,
    }));
    const seenOn = new Set<number | null>();
    const run = sim({
      multiplier: MULTIPLIER * 100,
      lenses,
      layout,
      drags: ["stalled"],
      stall: { ms: 700, drew: "target" },
      onCall: (_, now) => seenOn.add(now.lenses[slot]!.observation),
    });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(seenOn).toEqual(new Set([14, 20]));
    expect(run.state.pushedOut).toBe(0);
    expect(run.logs.join()).toContain("plan again");
    expect(run.drags()).toHaveLength(4);
    expect(run.where()).toEqual(
      layout.map(({ kind, observation }) => `${kind![0]}${observation}`).sort()
    );
  });

  test("whose release lands on a full Observation pushes a Lens out, and the next plan places both", async () => {
    // As above, but the neighbour, 20, has no free place.
    const slot = RESEARCH.lenses.findIndex(
      ({ kind }) => kind === "kaleidoscope"
    );
    const layout = RESEARCH.lenses.map(({ kind, observation }, i) => ({
      kind,
      observation: i === slot ? 12 : observation,
    }));
    const wanted = layout
      .map(({ kind, observation }) => `${kind![0]}${observation}`)
      .sort();
    // Where the game puts the one pushed out is by chance. At 519 it lies over
    // the Kaleidoscope, with its own place still full (#801).
    for (const seed of [...Array(40).keys(), 519]) {
      const run = sim({
        multiplier: MULTIPLIER * 100,
        layout,
        drags: ["stalled"],
        stall: { ms: 700, drew: "target" },
        seed: seed + 1,
      });
      run.saves.push(60_000, 60_000);
      const ended = await runLenses(run.deps).then(
        () => "completed",
        (error: Error) => error.message
      );
      expect([seed, ended, run.where()]).toEqual([seed, "completed", wanted]);
      expect(run.state.pushedOut).toBe(1);
      // No line shows a move on the clipboard, and the next press can depend
      // on it, so a Save says where that Lens lies first.
      const aside = run.logs.findIndex((line) =>
        line.includes("from the clipboard to the clipboard")
      );
      expect(aside >= 0).toBe(seed === 519);
      if (aside >= 0) {
        expect(run.logs[aside + 2]).toContain("wait for a Save");
      }
    }
  });

  test("in both plans still leaves no Lens off every Observation", async () => {
    const run = sim({
      // Until the plans are given up.
      outcomeOf: () =>
        run.logs.some((line) => line.includes("look in a newer Save"))
          ? "works"
          : "left-at-start",
    });
    run.saves.push(60_000, 60_000);
    await expect(runLenses(run.deps)).rejects.toThrow(
      "no Lens that has a free place is left on no Observation"
    );
    expect(run.where().filter((at) => at.endsWith("-"))).toEqual([]);
    expect(run.keptFrames).toContain("lens-gone");
  });

  test("half way stops the moves until a Save says where the Lens is", async () => {
    const run = sim({ drags: ["dropped-short"] });
    run.saves.push(60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.logs.join()).toContain("did not arrive on");
    expect(run.logs.join()).toContain("plan again");
  });

  test("with no Save after it leaves the Lenses as they are", async () => {
    const run = sim({ drags: ["dropped-short"] });
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save came");
    // It lies in neither place where a lost drop leaves it, and no other Lens
    // comes off its Observation in the search.
    expect(run.where().filter((at) => at.endsWith("-"))).toHaveLength(1);
    expect(run.character.map).toBe(300);
  });
});

test("a rate up to 1% beside the prediction is no reason to stop", () => {
  expect(formulaOff(1_000_000, 1_009_900)).toBeNull();
  expect(formulaOff(1_000_000, 990_100)).toBeNull();
  for (const read of [1_010_100, 989_900]) {
    expect(formulaOff(1_000_000, read)).toEqual({ predicted: 1_000_000, read });
  }
  expect(formulaOff(null, 1)).toBeNull();
  expect(formulaOff(1_000_000, "short")).toBeNull();
});

describe("a rate that is not the predicted one", () => {
  /** With a drag, which the Save cannot say. */
  const rateGoesUp: LensSimOptions["onCall"] = (op, state) => {
    if (op === "drag") {
      state.multiplier *= 1.05;
    }
  };

  test("is taken from the screen when the Save shows the moves", async () => {
    // The game has Emporium 46, which the Save does not show.
    const run = sim({
      account: { ...ACCOUNT, bonuses: { ...ACCOUNT.bonuses, emporium46: 1 } },
      lenses: RESEARCH.lenses.map((lens, i) =>
        i === 3 ? { ...lens, observation: 0 } : lens
      ),
    });
    run.saves.push(60_000, 60_000);
    // The Insight rates are off too, and not every Monocle was moved.
    await expect(runLenses(run.deps)).rejects.toThrow("after a second plan");
    expect(run.where()).not.toEqual(PLANNED);
    expect(run.where().filter((at) => at.endsWith("-"))).toEqual([]);
    expect(run.logs.join()).toContain("the formula is off");
  });

  test("by the last move is no failure when the Save shows the plan", async () => {
    const lenses = RESEARCH.lenses.map((lens, i) =>
      i === 4 ? { ...lens, observation: 0 } : lens
    );
    const run = sim({
      onCall: rateGoesUp,
      lenses,
      layout: RESEARCH.lenses,
    });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.drags()).toHaveLength(1);
    expect(run.logs.join()).toContain("the formula is off");
    expect(run.logs.join()).not.toContain("not finished");
  });

  test("is no failure when a Lens lies loose only for want of a free place", async () => {
    // Six Observations with room for 12 of the 14 Lenses.
    const found = [0, 13, 14, 20, 21, 22];
    const placeOf = (i: number) =>
      [5, 8].includes(i) ? 0 : RESEARCH.lenses[i]!.observation;
    const loose = [7, 9];
    const lenses = RESEARCH.lenses.map((lens, i) =>
      i === 4 || loose.includes(i)
        ? { ...lens, observation: null, x: 700 + 20 * i, y: 330 }
        : { ...lens, observation: placeOf(i) }
    );
    const run = sim({
      account: {
        ...ACCOUNT,
        observations: ACCOUNT.observations.map((one, o) => ({
          ...one,
          found: found.includes(o),
        })),
      },
      save: (now, map) =>
        saveOf(now, map, (research) => {
          research[2] = research[2]!.map((_, o) => (found.includes(o) ? 1 : 0));
        }),
      onCall: rateGoesUp,
      lenses,
      layout: RESEARCH.lenses.map(({ kind }, i) => ({
        kind,
        observation: loose.includes(i) ? null : placeOf(i),
      })),
    });
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.logs.join()).toContain("the formula is off");
    expect(run.where().filter((at) => at.endsWith("-"))).toHaveLength(2);
  });

  test("after moves that all worked leaves the places unsure", async () => {
    let drags = 0;
    const run = sim({
      onCall: (op, { lenses }) => {
        // A Glass goes off with the last move, which is a Monocle's.
        if (op === "drag" && ++drags === 4) {
          Object.assign(lenses[0]!, { observation: null, x: 800, y: 290 });
        }
      },
    });
    await expect(runLenses(run.deps)).rejects.toThrow("the total rate reads");
    expect(run.memory.lenses({ lenses: [], builtAt: 0 }).sure).toBe(false);
  });

  test("in the middle of a plan leaves no Lens on the clipboard", async () => {
    // 13 and 14 are both full, so one Lens waits on the clipboard. Then the
    // rates go up, which the Save cannot say.
    let isUp = false;
    const run = sim({
      lenses: swapped(1, 3),
      onCall: (op, state) => {
        if (
          op === "drag" &&
          !isUp &&
          state.lenses.some(({ observation }) => observation === null)
        ) {
          isUp = true;
          state.multiplier *= 1.05;
        }
      },
    });
    run.saves.push(...Array<number>(4).fill(60_000));
    // Not every Lens is where the plan wants it, so it is not completed.
    await expect(runLenses(run.deps)).rejects.toThrow("not finished");
    expect(isUp).toBe(true);
    expect(run.where().filter((at) => at.endsWith("-"))).toEqual([]);
    expect(warnings(run).join("\n")).toMatch(
      /the plan is not finished, with the .+ on the clipboard/
    );
  });

  test("with no newer Save names the Lens that the job left on the clipboard", async () => {
    let isUp = false;
    const run = sim({
      lenses: swapped(1, 3),
      onCall: (op, state) => {
        if (
          op === "drag" &&
          !isUp &&
          state.lenses.some(({ observation }) => observation === null)
        ) {
          isUp = true;
          state.multiplier *= 1.05;
        }
      },
    });
    await expect(runLenses(run.deps)).rejects.toThrow(
      /the next Run plans anew, with the Magnifying Glass on the clipboard/
    );
  });

  test.each([
    ["at once", 0],
    ["also from the look for a loose Lens", 1],
  ])("ends by a world map that stays open, %s", async (_when, failures) => {
    const run = sim({ onCall: rateGoesUp });
    run.saves.push(...Array<number>(4).fill(60_000));
    const { clearScreen } = run.deps;
    let asked = 0;
    run.deps.clearScreen = async () => {
      if (run.drags().length === 0) {
        return clearScreen();
      }
      asked++;
      throw asked > failures ? new WorldMapOpen() : new Error("no way in");
    };
    await expect(runLenses(run.deps)).rejects.toBeInstanceOf(WorldMapOpen);
    expect(asked).toBe(failures + 1);
    const left = warnings(run).filter((line) =>
      line.includes("a Lens may be left on no Observation")
    );
    expect(left).toHaveLength(1);
    // Why the job failed in the first place.
    expect(left[0]).toMatch(/what became of .+ is not clear.+still open/);
  });

  test("on byte-identical Frames is a Frozen Frame first", async () => {
    const run = sim({ drags: ["frozen"] });
    run.saves.push(60_000);
    await expect(runLenses(run.deps)).rejects.toThrow(FrozenFrames);
  });
});

describe("a Research screen that Escape does not close", () => {
  test("is opened anew after the Save wait, and closed at the end", async () => {
    const run = sim({ ignoresEscape: true });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.logs.join("\n")).not.toContain("walk left");
    expect(run.state.open).toBe(false);
  });

  test("is not left open by a Run that fails", async () => {
    const run = sim({ ignoresEscape: true });
    // No Save comes to say where everything is.
    run.saves.length = 0;
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
    expect(run.state.open).toBe(false);
  });

  const keys = (run: ReturnType<typeof sim>) =>
    run.calls().filter(({ op }) => op === "key");

  test("nor its EXIT gets no key: the character does not walk under it", async () => {
    const run = sim({ ignoresEscape: true, lostExitClicks: Infinity });
    await expect(runLenses(run.deps)).rejects.toThrow(
      "the Research screen did not close"
    );
    expect(keys(run)).toEqual([]);
    expect(run.drags()).toEqual([]);
  });

  test("that opens late, while the desk is looked for, gets no key either", async () => {
    // The game gets to the click on the desk in the next try's look for it.
    for (const opensLate of [6000, 8000, 12_000]) {
      const run = sim({ opensLate });
      await runLenses(run.deps);
      expect([opensLate, run.state.keysOverIt]).toEqual([opensLate, 0]);
      expect(run.where()).toEqual(PLANNED);
    }
  });

  test("nor the first clicks on its EXIT is opened anew at the next try", async () => {
    const run = sim({ ignoresEscape: true, lostExitClicks: 3 });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(keys(run)).toEqual([]);
  });

  test("is closed by the Run after Frozen Frames, which works on from the town", async () => {
    let isFrozen = true;
    const run = sim({
      ignoresEscape: true,
      onCall: (op) => {
        if (op === "drag" && isFrozen) {
          throw new FrozenFrames("nothing changes");
        }
      },
    });
    await expect(runLenses(run.deps)).rejects.toThrow(FrozenFrames);
    expect(run.state.open).toBe(true);
    isFrozen = false;
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.state.open).toBe(false);
    expect(run.character).toMatchObject({ auto: "off", teleportedTo: [300] });
  });
});

describe("a stop", () => {
  test("with a Lens on the clipboard leaves its place unsure", async () => {
    // 13 and 14 are both full, so the first one of them waits on the clipboard.
    const run = sim({
      lenses: swapped(1, 3),
      onCall: (_, { lenses }) => {
        // Between two moves: the line that the first one worked was read.
        if (
          lenses.some(({ observation }) => observation === null) &&
          !run.logs.at(-1)!.includes("to the clipboard")
        ) {
          throw new OperationCancelledError();
        }
      },
    });
    await expect(runLenses(run.deps)).rejects.toThrow(OperationCancelledError);
    expect(run.where().filter((at) => at.endsWith("-"))).toHaveLength(1);
    // Its drop can have been lost, and no line on screen says so.
    expect(run.memory.lenses({ lenses: [], builtAt: 0 }).sure).toBe(false);
  });

  const stopAt = (drag: number) => {
    let sent = 0;
    return (op: string) => {
      if (op === "drag" && ++sent === drag) {
        throw new OperationCancelledError();
      }
    };
  };

  test("acts at once, and the next Run goes on from there", async () => {
    let stops = true;
    const stop = stopAt(2);
    const run = sim({ onCall: (op) => stops && stop(op) });
    await expect(runLenses(run.deps)).rejects.toThrow(OperationCancelledError);
    expect(run.state.open).toBe(true);
    expect(run.logs.at(-1)).toContain("stopped with the character on");
    const left = run.where();
    expect(left).not.toEqual(PLANNED);

    stops = false;
    run.saves.push(60_000, 60_000);
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.state.grabbed).toHaveLength(4);
  });
});

describe("a Run in which something goes wrong elsewhere", () => {
  test("TELEPORT that worked and then failed still ends the Run in the town", async () => {
    const run = sim();
    const { game } = run.deps;
    const { waitFor } = game;
    let failed = false;
    game.waitFor = (async (...args: Parameters<typeof waitFor>) => {
      if (!failed && run.character.map === 300) {
        failed = true;
        throw new Error("the backend is busy");
      }
      return waitFor(...args);
    }) as typeof waitFor;
    await expect(runLenses(run.deps)).rejects.toThrow("the backend is busy");
    expect(run.character).toMatchObject({ map: 300, teleportedTo: [300] });
    expect(run.drags()).toEqual([]);
  });

  test("a lost drag from the clipboard never takes another Lens on the retry", async () => {
    const clean = sim({ lenses: swapped(1, 3) });
    await runLenses(clean.deps);
    const drags = clean.drags().length;
    const parked = clean
      .drags()
      .findIndex(
        (call) => call.op === "drag" && (call.args[0] as Point).y === 380
      );
    expect(parked).toBeGreaterThan(0);

    const run = sim({
      lenses: swapped(1, 3),
      drags: [
        ...Array.from({ length: parked }, () => "works" as const),
        "lost",
      ],
    });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.drags()).toHaveLength(drags + 1);
    expect(run.logs.join()).not.toContain("plan again");
  });

  test("a lost drop from the clipboard is found again where the first drag left it", async () => {
    const parkedAt = (run: ReturnType<typeof sim>): number =>
      run
        .drags()
        .findIndex(
          (call) => call.op === "drag" && (call.args[0] as Point).y === 380
        );
    let isTried = 0;
    for (const [a, b] of [
      [1, 3],
      [0, 5],
      [3, 5],
      [2, 9],
      [0, 3],
      [1, 9],
    ] as const) {
      const clean = sim({ lenses: swapped(a, b) });
      await runLenses(clean.deps);
      if (parkedAt(clean) < 0) {
        continue;
      }
      isTried++;
      const run = sim({
        lenses: swapped(a, b),
        drags: [
          ...Array.from({ length: parkedAt(clean) }, () => "works" as const),
          "left-at-target",
        ],
      });
      await runLenses(run.deps);
      expect(run.where()).toEqual(PLANNED);
      expect(run.logs.join()).not.toContain("plan again");
    }
    expect(isTried).toBeGreaterThan(0);
  });

  test("over 1e9 the panels under it still tell a lost drag", async () => {
    const run = sim({ multiplier: MULTIPLIER * 100, drags: ["lost"] });
    await runLenses(run.deps);
    expect(run.where()).toEqual(PLANNED);
    expect(run.drags()).toHaveLength(5);
  });

  test("a move no line can tell is seen in a Save before one builds on it", async () => {
    // Whichever drag is lost, the park among them.
    for (let lost = 0; lost < 7; lost++) {
      const run = sim({
        multiplier: MULTIPLIER * 1e9,
        lenses: swapped(1, 3),
        drags: Array.from({ length: lost + 1 }, (_, i) =>
          i === lost ? "lost" : "works"
        ),
      });
      run.saves.push(60_000, 60_000, 60_000, 60_000, 60_000, 60_000);
      await runLenses(run.deps);
      expect(run.state.pushedOut).toBe(0);
      expect(run.where()).toEqual(PLANNED);
      expect(run.logs.join()).toContain("plan again");
    }
  });

  test("a Monocle moved by hand moves nothing before a Save shows it", async () => {
    const run = sim();
    await runLenses(run.deps);
    // A Glass goes off by hand, so there is work, and a Save shows it.
    run.state.lenses[1]!.observation = 0;
    run.saves.push(60_000);
    await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
    // Then a Monocle, which no Save shows yet.
    run.state.lenses.find(
      ({ kind }) => kind === "opticalMonocle"
    )!.observation = 0;
    const sent = run.drags().length;
    run.saves.length = 0;
    await expect(runLenses(run.deps)).rejects.toThrow("no newer Save");
    expect(run.drags()).toHaveLength(sent);
  });

  test("a stop says how many moves are left", async () => {
    let sent = 0;
    const run = sim({
      onCall: (op) => {
        if (op === "drag" && ++sent === 2) {
          throw new OperationCancelledError();
        }
      },
    });
    await expect(runLenses(run.deps)).rejects.toThrow(OperationCancelledError);
    expect(run.logs.at(-1)).toContain("3 moves of the plan are left");
  });
});

describe("the best layout over 7 days", () => {
  /** 11 Observations found, so that a plan is quick. */
  const few = withFewFound(ACCOUNT);
  const start: Lens[] = RESEARCH.lenses.map((lens, i) => ({
    ...lens,
    observation: few.lenses[i]!.observation,
  }));
  const small = (options: Partial<LensSimOptions> = {}) =>
    sim({
      account: few,
      lenses: start,
      layout: undefined,
      save: (lenses, map) =>
        saveOf(lenses, map, (research) => {
          research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
        }),
      ...options,
    });
  const planOf = (lenses: Lens[]) =>
    planWeekLenses({
      account: { ...few, lenses },
      multiplier: PLAN_MULTIPLIER,
    });
  const written = (lenses: readonly PlacedLens[]) =>
    lenses.map(({ kind, observation }) => `${kind![0]}${observation}`).sort();

  test("is placed, and a plan from there moves no Lens", async () => {
    const run = small();
    await runLenses(run.deps);
    const plan = planOf(start);
    expect(plan.moves).toBeGreaterThan(0);
    expect(run.where()).toEqual(written(plan.lenses));
    expect(planOf(run.state.lenses).moves).toBe(0);
    expect(run.logs.at(-2)).toContain("the best layout over the next 7 days");
    expect(warnings(run)).toEqual([]);
  });

  test("says that a lower rate is what the plan gives", async () => {
    // Early on, with little Insight yet, and from the layout that earns the
    // most today: Insight is worth more than what it costs at first.
    const early = (level: number) => Math.max(0, level - 10);
    const account = {
      ...few,
      observations: few.observations.map((one) => ({
        ...one,
        insightLevel: early(one.insightLevel),
      })),
    };
    const { lenses: today } = planLenses(
      { account, multiplier: assumedMultiplier(account, MULTIPLIER) },
      7
    ).once;
    const left = [...today];
    const run = small({
      account,
      save: (lenses, map) =>
        saveOf(lenses, map, (research) => {
          research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
          research[4] = research[4]!.map(early);
        }),
      lenses: start.map((lens) => {
        const at = left.findIndex(({ kind }) => kind === lens.kind);
        return { ...lens, observation: left.splice(at, 1)[0]!.observation };
      }),
    });
    await runLenses(run.deps);
    expect(run.logs.join("\n")).toMatch(
      /EXP per hour, [\d,]+ before\. Lower on purpose: this is what the best layout/
    );
    expect(warnings(run)).toEqual([]);
  });

  test("goes by nothing of an earlier Run but when its last drag was", async () => {
    const run = small();
    await runLenses(run.deps);
    // By hand all Lenses go back, and the multiplier is another one.
    run.state.lenses = start.map((lens) => ({ ...lens }));
    run.state.multiplier *= 3;
    run.saves.push(60_000);
    const asked = run.logs.length;
    await runLenses(run.deps);
    const said = run.logs.slice(asked).join("\n");
    expect(said).toContain("older than what an earlier Run did");
    expect(said).not.toContain("predicted");
    expect(run.where()).toEqual(written(planOf(start).lenses));
  });
});
