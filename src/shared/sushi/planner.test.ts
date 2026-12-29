import { describe, expect, it } from "bun:test";
import {
  type Board,
  defaultContext,
  formatBoard,
  parseBoard,
  type SushiContext,
  sushiAt,
} from "./board";
import {
  chainWaitMs,
  COMBO_WINDOW_MS,
  comboObjective,
  comboRefillMs,
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  msSinceRefillAfterWait,
  pathHoleFill,
  type PlanStep,
  plan,
  planStepsText,
  progressObjective,
  pushTierObjective,
  REPLAN_MARGIN_MS,
  searchPlan,
  withoutWind,
} from "./planner";
import { type DragOutcome, drag } from "./rules";

describe("plan", () => {
  it("picks the Merge whose Wind chain lifts the most", () => {
    // Merging 0 onto 1 makes a 21 there and lifts 19, 18 and 17; merging
    // 1 onto 0 stops at once on the emptied source.
    const board = parseBoard(["20 20 19 18 17 ."]);
    const result = plan(board, defaultContext(30), progressObjective(), {
      depth: 3,
      width: 8,
    });

    if (result.kind !== "plan") {
      throw new Error(result.reason);
    }
    expect(result.steps.map((s) => [s.kind, s.from, s.to])).toEqual([
      ["merge", 0, 1],
    ]);
    expect(formatBoard(result.steps[0]!.prediction)).toEqual([
      ". 21 20 19 18 . # # # # # # # # #",
    ]);
    expect(result.progressGained).toBe(2 ** 18 + 2 ** 17 + 2 ** 16);
  });
});

const BUDGET = { depth: 4, width: 64 };

/** The best total over every sequence of legal drags (any two Slots), Top Tier pairs left out. */
const exhaustiveBest = (
  board: Board,
  context: SushiContext,
  depth: number,
  gain: (
    outcome: Extract<DragOutcome, { kind: "merge" | "move" | "swap" }>
  ) => number
): number => {
  if (depth === 0) {
    return 0;
  }
  let best = 0;
  const slots = board.positions.flatMap((p, i) =>
    p.kind === "slot" ? [i] : []
  );
  for (const from of slots) {
    for (const to of slots) {
      if (
        sushiAt(board, from) === context.topTier &&
        sushiAt(board, to) === context.topTier
      ) {
        continue;
      }
      const outcome = drag(board, context, from, to);
      if (outcome.kind === "refused") {
        continue;
      }
      best = Math.max(
        best,
        gain(outcome) +
          exhaustiveBest(outcome.board, outcome.context, depth - 1, gain)
      );
    }
  }
  return best;
};

const stepsOf = (result: ReturnType<typeof plan>) => {
  if (result.kind !== "plan") {
    throw new Error(`no plan: ${result.reason}`);
  }
  return result.steps.map((s) => [s.kind, s.from, s.to]);
};

describe("plan: a Burst of more than one Merge", () => {
  it("finds the best Burst on a staircase, a Move included", () => {
    // Worked by hand and checked by exhaustive search: merge the 10s (lifts
    // the 9), move an 11 next to the new 11, merge the 11s (lifts an 11 and
    // the 10), merge the 12s (lifts the 11).
    const board = parseBoard(["11 11 10 10 9"]);
    const result = plan(board, defaultContext(20), progressObjective(), BUDGET);

    expect(stepsOf(result)).toEqual([
      ["merge", 2, 3],
      ["move", 1, 2],
      ["merge", 0, 2],
      ["merge", 2, 3],
    ]);
    expect(result.kind === "plan" && result.progressGained).toBe(
      2 ** 8 + (2 ** 10 + 2 ** 9) + 2 ** 10
    );
  });

  it("returns no steps when nothing gains", () => {
    const board = parseBoard(["12 11 10 9"]);
    expect(
      stepsOf(plan(board, defaultContext(20), progressObjective(), BUDGET))
    ).toEqual([]);
  });
});

describe("plan: a hole in the Wind's path (#244 live pass 4)", () => {
  // The Board of run 5f34bf94's Burst (Frame wind-chain-001): the chains
  // onto r5c1 lift r5c2 to r5c13 and stop at the empty r5c14, short of the
  // ten Tier 36 sushi in row 6. A neighbour Move into the hole only moves it
  // to r6c0 (what the Cook Script did live); a Move from a run's tail closes it.
  const live = parseBoard([
    ". 62 61 64 59 . . . . . . . . . .",
    ". . . . . . . . . 38 37 36 35 . .",
    "36 35 59 59 58 57 56 55 54 53 52 51 50 49 48",
    "47 46 45 . . . . . . 38 37 36 37 36 37",
    "36 37 37 37 36 37 36 36 37 37 37 37 36 . 36",
    ". 45 45 44 43 42 41 40 39 38 37 36 37 36 .",
    "36 36 36 36 36 36 36 36 36 36 # # # # #",
  ]);
  const hole = 5 * 15 + 14;
  const objective = progressObjective({ slotWorth: 2 ** 35 });

  it("fills the hole from a run's tail before the chains reach it, and the chains run on into row 6", () => {
    const result = plan(live, defaultContext(64), objective);
    if (result.kind !== "plan") {
      throw new Error(result.reason);
    }
    const fill = result.steps.findIndex(
      (s) => s.kind === "move" && s.to === hole
    );
    expect(fill).toBeGreaterThanOrEqual(0);
    const from = result.steps[fill]!.from;
    // Not a neighbour: that only moves the hole along the path.
    expect([hole - 1, hole + 1]).not.toContain(from);
    // Nothing else leaves a hole in the path ahead of the target.
    const after = result.steps[fill]!.prediction;
    expect(sushiAt(after, hole + 1)).toBe(36);
    // A later chain runs past the filled Slot into row 6.
    expect(
      result.steps
        .slice(fill + 1)
        .some((s) => s.lifts.some((l) => l.position > hole))
    ).toBe(true);
  });

  it("fills it inside a Burst too, with the Move counted against the Combo window", () => {
    const result = plan(live, defaultContext(64), objective, {
      ...DEFAULT_BUDGET,
      msSinceLastMerge: 1000,
    });
    if (result.kind !== "plan") {
      throw new Error(result.reason);
    }
    expect(result.steps.some((s) => s.kind === "move" && s.to === hole)).toBe(
      true
    );
    for (const s of result.steps) {
      expect(s.gapMs ?? 0).toBeLessThanOrEqual(COMBO_WINDOW_MS);
    }
  });

  it("tries no fill when no chain stops at a hole", () => {
    // The chain from the 20s stops at the 30, not at the hole after it.
    const board = parseBoard(["20 20 19 18 17 30 . 16"]);
    const result = plan(board, defaultContext(40), progressObjective(), {
      depth: 1,
      width: 8,
    });
    if (result.kind !== "plan") {
      throw new Error(result.reason);
    }
    expect(stepsOf(result)).toEqual([["merge", 0, 1]]);
    expect(pathHoleFill(board, result.steps)).toBeNull();
  });

  it("fills a hole a chain stops at from the tail of a run, never from its neighbours", () => {
    // Merging the 20s lifts 19, 18 and 17 and stops at the hole; the 16
    // comes from the tail of the run on the right.
    const board = parseBoard(["20 20 19 18 17 . 15 14 . 16"]);
    const merge = drag(board, defaultContext(40), 0, 1);
    if (merge.kind !== "merge") {
      throw new Error(merge.kind);
    }
    const step = {
      kind: "merge" as const,
      from: 0,
      to: 1,
      lifts: merge.lifts,
      comboScore: merge.comboScore,
      creations: merge.creations,
      prediction: merge.board,
      context: merge.context,
      gapMs: null,
    };
    expect(pathHoleFill(board, [step])).toEqual({ from: 9, to: 5, after: -1 });
  });
});

describe("plan: a Path hole the Burst makes itself (#308)", () => {
  const ctx = defaultContext(40);
  /** The step `drag` makes, as the planner has it. */
  const stepOf = (board: Board, from: number, to: number): PlanStep => {
    const o = drag(board, ctx, from, to);
    if (o.kind === "refused") {
      throw new Error(o.reason);
    }
    return {
      kind: o.kind,
      from,
      to,
      lifts: o.lifts,
      comboScore: o.comboScore,
      creations: o.creations,
      prediction: o.board,
      context: o.context,
      gapMs: null,
    };
  };

  it("fills a Slot an earlier Merge of the plan emptied, right after that Merge", () => {
    // Merging the 25s empties r0c5; the chain from the 30s then lifts 28,
    // 27 and 26 and stops there, short of the 26 in r0c6. The 20 at the
    // end of the row is the last sushi before an empty Slot.
    const board = parseBoard(["30 30 28 27 26 25 25 24 23 22 . 20"]);
    const first = stepOf(board, 5, 6);
    const second = stepOf(first.prediction, 0, 1);
    expect(second.lifts.map((l) => l.position)).toEqual([2, 3, 4]);
    expect(pathHoleFill(board, [first, second])).toEqual({
      from: 11,
      to: 5,
      after: 0,
    });
  });

  it("takes a sushi no Wind chain can lift when it fits the hole better than a last sushi", () => {
    // The chain compares 17 at the hole and 15 sits after it: a 16 lets it
    // run on. The 16 after the locked position is never lifted; the 13 and
    // the 11 are the last sushi before a locked position.
    const board = parseBoard(["20 20 19 18 17 . 15 14 13 # 16 12 11"]);
    expect(pathHoleFill(board, [stepOf(board, 0, 1)])).toEqual({
      from: 10,
      to: 5,
      after: -1,
    });
  });

  it("never fills with a sushi above the Tier the chain's end gets", () => {
    // The chain lifts the 17 to 18: the 19 after the locked position is
    // higher, so the 14, the highest under the 15 after the hole, goes in.
    const board = parseBoard(["20 20 19 18 17 . 15 14 # 19 12"]);
    expect(pathHoleFill(board, [stepOf(board, 0, 1)])).toEqual({
      from: 7,
      to: 5,
      after: -1,
    });
  });
});

describe("planStepsText", () => {
  it("names every step of a plan with its Slots, and a fill with the Path hole it fills", () => {
    const board = parseBoard(["20 20 19 . 17 # 16"]);
    const ctx = defaultContext(40);
    const merge = drag(board, ctx, 0, 1);
    const move = drag(board, ctx, 6, 3);
    if (merge.kind !== "merge" || move.kind !== "move") {
      throw new Error("drags");
    }
    const base = { creations: [], context: ctx, gapMs: null, comboScore: 0 };
    expect(
      planStepsText([
        {
          ...base,
          kind: "move",
          from: 6,
          to: 3,
          lifts: [],
          prediction: move.board,
          fillsPathHole: true,
        },
        {
          ...base,
          kind: "merge",
          from: 0,
          to: 1,
          lifts: merge.lifts,
          prediction: merge.board,
        },
        { ...base, kind: "swap", from: 4, to: 6, lifts: [], prediction: board },
      ])
    ).toBe(
      "1. move r0c6 onto r0c3 (fills the Path hole a Wind chain stops at); 2. merge r0c0 onto r0c1, 1 lift; 3. swap r0c4 with r0c6"
    );
  });
});

describe("plan: plain Merging", () => {
  it("is the same planner with the Wind off: Merges lift nothing", () => {
    const board = parseBoard(["20 20 19 18 17 . 5 5"]);
    const result = plan(
      board,
      withoutWind(defaultContext(30)),
      progressObjective({ slotWorth: 1 }),
      BUDGET
    );

    expect(
      stepsOf(result).map(([kind, a, b]) => [kind, [a, b].sort()])
    ).toEqual([
      ["merge", [0, 1]],
      ["merge", [6, 7]],
    ]);
    expect(
      result.kind === "plan" && result.steps.flatMap((s) => s.lifts)
    ).toEqual([]);
  });
});

describe("plan: what it never does", () => {
  it("never merges a Top Tier pair", () => {
    const board = parseBoard(["64 64 63 . ."]);
    const result = plan(
      board,
      defaultContext(64),
      pushTierObjective({ slotWorth: 1 }),
      BUDGET
    );

    expect(stepsOf(result)).toEqual([]);
  });

  it("never drags an Unreadable Slot and predicts a chain stopping before it", () => {
    // Without the ? the chain would lift the 17 too. In one step the best is
    // the Merge whose chain stops before it; with more steps the planner
    // swaps the sushi around the ? instead, never touching it.
    const board = parseBoard(["20 20 19 ? 17 ? ?"]);
    const context = defaultContext(30);
    const oneStep = plan(board, context, progressObjective(), {
      ...BUDGET,
      depth: 1,
    });
    const deeper = plan(board, context, progressObjective(), BUDGET);

    expect(stepsOf(oneStep)).toEqual([["merge", 0, 1]]);
    expect(oneStep.kind === "plan" && oneStep.steps[0]!.lifts).toEqual([
      { position: 2, from: 19, to: 20 },
    ]);
    const touched =
      deeper.kind === "plan"
        ? deeper.steps.flatMap((s) =>
            [s.from, s.to].concat(s.lifts.map((l) => l.position))
          )
        : [];
    expect(touched.length).toBeGreaterThan(0);
    expect(touched.filter((at) => [3, 5, 6].includes(at))).toEqual([]);
  });
});

const progressOf = (o: { lifts: readonly { from: number }[] }) =>
  o.lifts.reduce((sum, l) => sum + 2 ** (l.from - 1), 0);

describe("searchPlan: the best Burst an exhaustive search finds", () => {
  // The exhaustive search grows as (Slots^2)^depth: depth 4 only on 5 Slots.
  // The beam search alone: `plan`'s fill of a hole in the Wind's path
  // trades a step of this plan for the chains of the next one.
  const boards = [
    { rows: ["11 11 10 10 9"], depths: [2, 3, 4] },
    { rows: ["14 14 13 13 12 12 11"], depths: [2, 3] },
    { rows: ["9 10 9 8 . 8 7"], depths: [2, 3] },
  ];

  for (const { rows, depths } of boards) {
    for (const depth of depths) {
      it(`${rows.join(" / ")} at depth ${depth}`, () => {
        const board = parseBoard(rows);
        const context = defaultContext(25);
        const budget = { ...BUDGET, depth };
        const progress = searchPlan(
          board,
          context,
          progressObjective(),
          budget
        );
        const combo = searchPlan(board, context, comboObjective(), budget);

        expect(progress.kind === "plan" && progress.progressGained).toBe(
          exhaustiveBest(board, context, depth, progressOf)
        );
        expect(combo.kind === "plan" && combo.comboScore).toBe(
          exhaustiveBest(board, context, depth, (o) => o.comboScore)
        );
      });
    }
  }
});

describe("plan: Burst pacing", () => {
  const timing = {
    ...DEFAULT_TIMING,
    comboWindowMs: 3000,
    stepMs: 1000,
    chainBaseMs: 0,
    liftMs: 0,
  };

  it("keeps every Merge within the Combo window of the one before", () => {
    // The best plan needs a Move between two Merges (see above). With a
    // window of 3 s and 1 s per step, a Merge, a Move and a Merge fit.
    const board = parseBoard(["11 11 10 10 9"]);
    const result = plan(board, defaultContext(20), progressObjective(), {
      ...BUDGET,
      timing,
    });

    expect(result.kind === "plan" && result.steps.map((s) => s.gapMs)).toEqual([
      null,
      null,
      2000,
      1000,
    ]);
  });

  it("drops plans whose Merges are too far apart", () => {
    const board = parseBoard(["11 11 10 10 9"]);
    const tight = { ...timing, comboWindowMs: 1500 };
    const result = plan(board, defaultContext(20), progressObjective(), {
      ...BUDGET,
      timing: tight,
    });

    // A Move before the Burst's first Merge costs no window; after it, a
    // Move and a Merge take 2 s, over the 1.5 s window.
    expect(result.kind).toBe("plan");
    if (result.kind === "plan") {
      const first = result.steps.findIndex((s) => s.kind === "merge");
      expect(first).toBeGreaterThanOrEqual(0);
      expect(result.steps.slice(first).every((s) => s.kind === "merge")).toBe(
        true
      );
    }
  });

  it("has no window without a Combo Meter", () => {
    const board = parseBoard(["11 11 10 10 9"]);
    const result = plan(
      board,
      defaultContext(20, { comboMeter: false }),
      progressObjective(),
      {
        ...BUDGET,
        timing: { ...timing, comboWindowMs: 1500 },
        msSinceLastMerge: 1400,
      }
    );

    expect(stepsOf(result)).toHaveLength(4);
  });

  it("ends the Burst when a re-plan cannot keep the margin", () => {
    const board = parseBoard(["11 11 10 10 9"]);
    const result = plan(board, defaultContext(20), progressObjective(), {
      ...BUDGET,
      msSinceLastMerge: COMBO_WINDOW_MS - REPLAN_MARGIN_MS + 1,
    });

    expect(result.kind).toBe("burst-ended");
  });

  it("counts a Merge's chain wait against the next Merge's window: the long chain does not go first, at a cost in Combo (#205)", () => {
    // 3 onto 3 at r0c1 lifts the 2 and the 1. Without a chain wait the best
    // Combo starts with it; a chain wait of 500 + 800 ms a lift leaves the
    // next Merge 2.1 s + 1 s after it, past the 3 s window, so the plan
    // keeps the Combo alive with another order and a smaller Combo.
    const board = parseBoard(["3 3 2 1 . 5 5"]);
    const budget = { depth: 6, width: 64 };
    const fast = plan(board, defaultContext(20), comboObjective(), {
      ...budget,
      timing,
    });
    const slow = { ...timing, chainBaseMs: 500, liftMs: 800 };
    const result = plan(board, defaultContext(20), comboObjective(), {
      ...budget,
      timing: slow,
    });
    if (fast.kind !== "plan" || result.kind !== "plan") {
      throw new Error("no plan");
    }

    expect(fast.steps[0]).toMatchObject({ kind: "merge", from: 0, to: 1 });
    expect(fast.steps[0]!.lifts).toHaveLength(2);
    expect(fast.comboScore).toBe(27);
    expect(result.comboScore).toBe(24);
    const first = result.steps.find((s) => s.kind === "merge");
    expect(first!.lifts.length).toBeLessThan(2);
    for (const [i, s] of result.steps.entries()) {
      const prev = result.steps[i - 1];
      if (s.kind === "merge" && prev?.kind === "merge") {
        // Back to back: the last Merge's chain wait after its last lift,
        // then this one's drag.
        expect(s.gapMs).toBe(
          msSinceRefillAfterWait(slow, prev.lifts.length) + 1000
        );
      }
      expect(s.gapMs ?? 0).toBeLessThanOrEqual(slow.comboWindowMs);
    }
  });

  it("counts each Wind lift as a refill of the Combo window (game code)", () => {
    // With 1 s a lift, a chain of 3 waits 3 s, but its third lift refilled
    // the window 2 s after the drag: the next Merge's drag is 1 s + 1 s in.
    const lifting = { ...timing, liftMs: 1000 };
    expect(chainWaitMs(lifting, 3)).toBe(3000);
    expect(comboRefillMs(lifting, 3)).toBe(2000);
    expect(msSinceRefillAfterWait(lifting, 3)).toBe(1000);
    expect(comboRefillMs(lifting, 1)).toBe(0);
    expect(msSinceRefillAfterWait(lifting, 0)).toBe(0);

    // Counted from the drag, the third Merge would be 2 s + 2 s after the
    // second, past the 3 s window; counted from the last lift, all three
    // Merges and their 7 lifts fit in one Burst.
    const board = parseBoard(["4 4 3 2 1 . 3"]);
    const result = plan(board, defaultContext(20), comboObjective(), {
      depth: 4,
      width: 64,
      timing: lifting,
    });
    if (result.kind !== "plan") {
      throw new Error("no plan");
    }
    expect(result.steps.map((s) => [s.kind, s.lifts.length, s.gapMs])).toEqual([
      ["merge", 2, null],
      ["merge", 3, 2000],
      ["merge", 2, 2000],
    ]);
    expect(result.comboScore).toBe(41);
  });

  it("re-plans inside a Burst with the margin kept, its first Merge in the window", () => {
    const board = parseBoard(["11 11 10 10 9"]);
    const result = plan(board, defaultContext(20), progressObjective(), {
      ...BUDGET,
      timing,
      msSinceLastMerge: 1500,
    });

    expect(result.kind === "plan" && result.steps[0]).toMatchObject({
      kind: "merge",
      gapMs: 2500,
    });
  });
});

/** A seeded random Board: Tiers near the top, empty, Unreadable and locked Slots. */
const randomBoard = (seed: number, rows: number): Board => {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
  const lines = Array.from({ length: rows }, () =>
    Array.from({ length: 15 }, () => {
      const r = next();
      if (r < 0.05) {
        return "#";
      }
      if (r < 0.1) {
        return "?";
      }
      if (r < 0.2) {
        return ".";
      }
      return String(58 + Math.floor(next() * 7));
    }).join(" ")
  );
  return parseBoard(lines);
};

describe("plan: properties on random Boards", () => {
  const timing = { ...DEFAULT_TIMING, comboWindowMs: 3000 };
  const objectives = [
    progressObjective({ slotWorth: 1 }),
    pushTierObjective(),
    comboObjective(),
  ];

  for (let seed = 1; seed <= 12; seed++) {
    const objective = objectives[seed % objectives.length]!;
    it(`seed ${seed}, ${objective.name}`, () => {
      const board = randomBoard(seed, 2);
      const context = defaultContext(64, { wind: seed % 2 === 0 });
      const result = plan(board, context, objective, {
        depth: 5,
        width: 8,
        timing,
      });
      expect(result.kind).toBe("plan");
      if (result.kind !== "plan") {
        return;
      }

      let current = board;
      let currentContext = context;
      for (const step of result.steps) {
        const before = {
          from: sushiAt(current, step.from),
          to: sushiAt(current, step.to),
        };
        // Every step is legal and its Prediction is the simulator's.
        const outcome = drag(current, currentContext, step.from, step.to);
        expect(outcome.kind).toBe(step.kind);
        if (outcome.kind === "refused") {
          return;
        }
        expect(outcome.board).toEqual(step.prediction);
        // No Top Tier pair is merged, no Unreadable Slot is dragged.
        expect(step.kind === "merge" && before.from === 64).toBe(false);
        expect([before.from, before.to]).not.toContain("unreadable");
        // Each Merge lands within the Combo window of the one before.
        expect(step.gapMs ?? 0).toBeLessThanOrEqual(timing.comboWindowMs);
        current = outcome.board;
        currentContext = outcome.context;
      }
    });
  }
});
