/**
 * The one Sushi planner (ADR 0009, #215): a deterministic beam search over
 * Merges, Moves and Swaps on the rules module's simulator. Strategy lives in
 * the objective it is handed (ADR 0010), not in hand-written cases.
 *
 * The planner never plans a Cook (its Tier is read, not predicted), so a
 * Cook never falls inside a Burst. It never merges a Top Tier pair, and the
 * simulator refuses an Unreadable Slot as a source or a target and stops a
 * Wind chain before it.
 */
import { type Board, type SushiContext, slotName, sushiAt } from "./board";
import { type Creation, drag, type Lift } from "./rules";

export type PlanStep = {
  readonly kind: "merge" | "move" | "swap";
  readonly from: number;
  readonly to: number;
  /** The Wind chain of a Merge, left to right; empty otherwise. */
  readonly lifts: readonly Lift[];
  /** What the step adds to the running Combo. */
  readonly comboScore: number;
  /** The sushi of a new Tier the step puts on Slots (a Merge's target and lifts). */
  readonly creations: readonly Creation[];
  /** The Board the rules say this step leaves. */
  readonly prediction: Board;
  /** The context after the step (highest Tier ever raised by a Merge). */
  readonly context: SushiContext;
  /**
   * For a Merge with a Combo Meter: milliseconds since the Burst's previous
   * Merge. Null for a Burst's first Merge, a Move, a Swap, or no Combo Meter.
   */
  readonly gapMs: number | null;
  /** A Move that fills a Path hole a Wind chain of the plan stops at (#308). */
  readonly fillsPathHole?: boolean;
};

/** A partial plan as the objective sees it. */
export type PlanNode = {
  readonly board: Board;
  readonly context: SushiContext;
  readonly steps: readonly PlanStep[];
  /** Progress the steps add: each Wind lift from Tier `T` adds `2^(T-1)`. */
  readonly progressGained: number;
  /** Combo score of the steps' Merges. */
  readonly comboScore: number;
  /** Merges made; each frees one Slot. */
  readonly merges: number;
};

/**
 * What the planner maximizes. `score` is compared lexicographically, higher
 * first; the plan with no steps scores too, so a plan that gains nothing is
 * empty.
 */
export type Objective = {
  readonly name: string;
  readonly score: (node: PlanNode) => readonly number[];
};

/**
 * Burst pacing (#215, #205). The Combo window is refilled by every Tier-up:
 * a Merge and each of its Wind lifts. A step takes `stepMs`, and a Merge
 * with a Wind chain is followed by its chain wait (`chainWaitMs`): the
 * Script sends nothing until the chain's lifts can have landed, as the next
 * drag would cut it. The part of the chain wait after the last lift
 * (`msSinceRefillAfterWait`) spends the window of the next Merge.
 */
export type BurstTiming = {
  readonly comboWindowMs: number;
  readonly replanMarginMs: number;
  readonly stepMs: number;
  /** The chain wait's fixed part, once per Merge with a Wind chain. */
  readonly chainBaseMs: number;
  /** The chain wait per Wind lift. */
  readonly liftMs: number;
};

/**
 * The Combo window (game code, docs/game-data/sushi-station.md): every
 * Tier-up sets the Combo timer to 180 and each 10 ms engine step takes 0.3
 * off it, so 600 steps. Every Tier-up refills it: a Merge and each of its
 * Wind lifts.
 */
export const COMBO_WINDOW_MS = 6000;
export const REPLAN_MARGIN_MS = 1500;
export const STEP_MS = 1250;
/**
 * The fixed part of a chain wait (guess): room for the drag's mouse-up to
 * reach the game's next engine step. The lifts' own time is `LIFT_MS` each.
 */
export const CHAIN_BASE_MS = 150;
/**
 * The chain wait per Wind lift (game code): the game lifts the head of each
 * queued chain once every 8 engine steps of 10 ms, one Slot at a time, left
 * to right; the first lands 10-80 ms after the Merge. A mouse-down on a
 * Board sushi drops every queued chain, so the next drag cuts a chain still
 * running.
 */
export const LIFT_MS = 80;

export const DEFAULT_TIMING: BurstTiming = {
  comboWindowMs: COMBO_WINDOW_MS,
  replanMarginMs: REPLAN_MARGIN_MS,
  stepMs: STEP_MS,
  chainBaseMs: CHAIN_BASE_MS,
  liftMs: LIFT_MS,
};

export type Budget = {
  /** Most steps in a plan. */
  readonly depth: number;
  /** Partial plans kept per depth. */
  readonly width: number;
  readonly timing?: BurstTiming;
  /** Defaults to `MOVE_REACH`. */
  readonly moveReach?: number;
  /**
   * Set when re-planning inside a Burst: milliseconds since its last Merge.
   * Unset, the plan starts a new Burst.
   */
  readonly msSinceLastMerge?: number;
};

/** How far apart, in row-major order, the two Slots of a planned Move or Swap may be. */
export const MOVE_REACH = 3;

/** Under 1 s on a full Board; matches an exhaustive search on the test Boards. */
export const DEFAULT_BUDGET: Budget = { depth: 8, width: 64 };

export type Plan = {
  readonly kind: "plan";
  readonly steps: readonly PlanStep[];
  readonly score: readonly number[];
  readonly progressGained: number;
  readonly comboScore: number;
};

export type BurstEnded = {
  readonly kind: "burst-ended";
  readonly reason: string;
};

/** The worth of one sushi of 1-based Tier `tier`, in Tier-1 sushi. */
export const sushiProgress = (tier: number): number => 2 ** (tier - 1);

/** Progress the steps' Wind lifts add: `2^(from-1)` each. */
export const liftProgress = (
  steps: readonly Pick<PlanStep, "lifts">[]
): number =>
  steps.reduce(
    (sum, s) => sum + s.lifts.reduce((n, l) => n + sushiProgress(l.from), 0),
    0
  );

/** The Board's Progress: `sum of 2^t` over its sushi (0-based `t`). */
export const boardProgress = (board: Board): number =>
  board.positions.reduce(
    (sum, p) =>
      p.kind === "slot" && typeof p.sushi === "number"
        ? sum + sushiProgress(p.sushi)
        : sum,
    0
  );

/**
 * Progress gained, with each Merge's freed Slot worth `slotWorth` (what a
 * Cook in it adds). Without the Wind a Merge gains no Progress, so plain
 * Merging needs a `slotWorth` above 0.
 */
export const progressObjective = ({ slotWorth = 0 } = {}): Objective => ({
  name: "progress",
  score: (node) => [node.progressGained + slotWorth * node.merges],
});

/** Push tier: the highest Tier on the Board first, then Progress. */
export const pushTierObjective = ({ slotWorth = 0 } = {}): Objective => ({
  name: "push-tier",
  score: (node) => [
    highestTier(node.board),
    node.progressGained + slotWorth * node.merges,
  ],
});

/** Combo record: the Burst's Combo score first, then Progress. */
export const comboObjective = (): Objective => ({
  name: "combo",
  score: (node) => [node.comboScore, node.progressGained],
});

/** The context for plain Merging: the same rules with the Wind off. */
export const withoutWind = (context: SushiContext): SushiContext => ({
  ...context,
  windOwned: false,
});

const highestTier = (board: Board): number =>
  board.positions.reduce(
    (best, p) =>
      p.kind === "slot" && typeof p.sushi === "number"
        ? Math.max(best, p.sushi)
        : best,
    0
  );

/**
 * How long the Script waits after an action for `lifts` predicted lifts to
 * land (a Merge's Wind chain, Salt's lifts) before it sends the next one:
 * `chainBaseMs + liftMs x lifts`, none without a lift (#205).
 */
export const chainWaitMs = (timing: BurstTiming, lifts: number): number =>
  lifts === 0 ? 0 : timing.chainBaseMs + timing.liftMs * lifts;

/**
 * How long after a Merge's drag its Wind chain refills the Combo window at
 * the latest it can be counted on: each lift is a Tier-up and refills it, and
 * the last of `lifts` lands no earlier than `liftMs x (lifts - 1)` after the
 * drag (game code). Zero without a chain.
 */
export const comboRefillMs = (timing: BurstTiming, lifts: number): number =>
  lifts <= 1 ? 0 : timing.liftMs * (lifts - 1);

/** Milliseconds since the Combo window's last refill once a Merge's chain wait is out. */
export const msSinceRefillAfterWait = (
  timing: BurstTiming,
  lifts: number
): number => chainWaitMs(timing, lifts) - comboRefillMs(timing, lifts);

/** How long a step takes, from its drag to the next one: its chain wait included. */
export const stepMs = (timing: BurstTiming, step: { lifts: readonly Lift[] }) =>
  timing.stepMs + chainWaitMs(timing, step.lifts.length);

/**
 * Milliseconds since the last Merge once `steps` are done, as the next
 * Merge's gap counts them: a Merge's chain wait, then every later step's
 * time. Null when no step is a Merge.
 */
export const msSinceMergeAfter = (
  timing: BurstTiming,
  steps: readonly { kind: PlanStep["kind"]; lifts: readonly Lift[] }[],
  since: number | null = null
): number | null => {
  let after = since;
  for (const s of steps) {
    after =
      s.kind === "merge"
        ? msSinceRefillAfterWait(timing, s.lifts.length)
        : after === null
          ? null
          : after + stepMs(timing, s);
  }
  return after;
};

type Node = PlanNode & {
  /**
   * Milliseconds since the last Merge, its chain wait included, when the
   * next step's drag starts; null before a Burst's first Merge.
   */
  readonly msSinceMerge: number | null;
};

/**
 * Plans the best sequence of Merges, Moves and Swaps for `objective`, with
 * the Prediction after each step. With a Combo Meter the sequence is one
 * Burst: every Merge lands within the Combo window of the one before. A
 * re-plan inside a Burst (`budget.msSinceLastMerge`) that cannot keep the
 * re-plan margin ends the Burst instead.
 *
 * A Path hole (#304, #308, ADR 0028): when a planned chain stops at an
 * empty Slot with sushi after it, the plan that fills the hole is tried
 * too: the steps before the hole was made (none when it was already empty),
 * a Move into it from a Slot no Wind chain passes through, then the rest
 * searched again. The search's own Moves reach `moveReach` Slots, so its
 * fill comes from a neighbour and only moves the hole along the path. The
 * fill wins when the plan with it beats as many other steps of the plan
 * without it: the step the fill takes from this plan is played in the next
 * one, as the Cook Script re-plans.
 */
export const plan = (
  board: Board,
  context: SushiContext,
  objective: Objective,
  budget: Budget = DEFAULT_BUDGET
): Plan | BurstEnded => {
  const best = searchPlan(board, context, objective, budget);
  if (best.kind !== "plan" || budget.depth < 2) {
    return best;
  }
  const fill = pathHoleFill(board, best.steps);
  if (fill === null) {
    return best;
  }
  const prefix = best.steps.slice(0, fill.after + 1);
  const at = prefix.at(-1)?.prediction ?? board;
  const ctx = prefix.at(-1)?.context ?? context;
  const moved = drag(at, ctx, fill.from, fill.to);
  if (moved.kind !== "move") {
    return best;
  }
  const move: PlanStep = {
    kind: "move",
    from: fill.from,
    to: fill.to,
    lifts: [],
    comboScore: 0,
    creations: [],
    prediction: moved.board,
    context: moved.context,
    gapMs: null,
    fillsPathHole: true,
  };
  const timing = budget.timing ?? DEFAULT_TIMING;
  const since = msSinceMergeAfter(
    timing,
    [...prefix, move],
    context.comboMeterOwned ? (budget.msSinceLastMerge ?? null) : null
  );
  const rest = searchPlan(moved.board, moved.context, objective, {
    ...budget,
    depth: budget.depth - prefix.length - 1,
    msSinceLastMerge: since === null ? undefined : since,
  });
  if (rest.kind !== "plan") {
    return best;
  }
  const filled = nodeOf(board, context, [...prefix, move, ...rest.steps]);
  const score = objective.score(filled);
  const without = objective.score(
    nodeOf(
      board,
      context,
      best.steps.slice(0, prefix.length + rest.steps.length)
    )
  );
  if (compareScores(score, without) <= 0) {
    return best;
  }
  return {
    kind: "plan",
    steps: filled.steps,
    score,
    progressGained: filled.progressGained,
    comboScore: filled.comboScore,
  };
};

/** The node `steps` lead to from `board`, as the objective scores it. */
const nodeOf = (
  board: Board,
  context: SushiContext,
  steps: readonly PlanStep[]
): PlanNode => ({
  board: steps.at(-1)?.prediction ?? board,
  context: steps.at(-1)?.context ?? context,
  steps,
  progressGained: liftProgress(steps),
  comboScore: steps.reduce((sum, s) => sum + s.comboScore, 0),
  merges: steps.filter((s) => s.kind === "merge").length,
});

/**
 * The Move that fills the first Path hole a planned Wind chain stops at:
 * an empty Slot right after the chain's end with sushi after it, empty on
 * `board` or emptied by an earlier step (`after`, the index of that step;
 * -1 when it was already empty). Its sushi comes from a Slot no Wind chain
 * passes through, on the Board after step `after`: one no chain can lift
 * (the position before it is locked or holds a sushi not higher) or the
 * last sushi before an empty Slot. Never a neighbour of the hole, never a
 * Slot the plan drags or lifts, and no higher than the chain's end ever
 * gets in the plan: the lowest Tier above the sushi after the hole, else
 * the highest at or below it; one no chain can lift before a last sushi.
 */
export const pathHoleFill = (
  board: Board,
  steps: readonly PlanStep[]
): { from: number; to: number; after: number } | null => {
  const touched = new Set<number>();
  for (const s of steps) {
    touched.add(s.from);
    touched.add(s.to);
    for (const l of s.lifts) {
      touched.add(l.position);
    }
  }
  const tried = new Set<number>();
  for (const [i, s] of steps.entries()) {
    if (s.kind !== "merge") {
      continue;
    }
    const end = s.lifts.at(-1)?.position ?? s.to;
    const hole = end + 1;
    const next = sushiAt(s.prediction, hole + 1);
    if (
      tried.has(hole) ||
      sushiAt(s.prediction, hole) !== null ||
      typeof next !== "number"
    ) {
      continue;
    }
    tried.add(hole);
    // The last step at or before this one that emptied the hole.
    let after = -1;
    for (let k = i; k >= 0; k--) {
      const before = k === 0 ? board : steps[k - 1]!.prediction;
      if (sushiAt(before, hole) !== null) {
        after = k;
        break;
      }
    }
    // No higher than the chain's end ever gets in the plan: a fill as high
    // as the end's new Tier is no lift, but it makes a pair with the end,
    // and that Merge carries the chain on (#308: Burst forecasts on full
    // Boards gain more than with a fill below the Tier the chain compares).
    const ceiling = Math.max(
      ...steps
        .flatMap((t) => [
          ...t.lifts.filter((l) => l.position === end).map((l) => l.to),
          ...(t.kind === "merge" && t.to === end
            ? [sushiAt(t.prediction, end)]
            : []),
        ])
        .filter((t): t is number => typeof t === "number")
    );
    const from = after < 0 ? board : steps[after]!.prediction;
    let pick: { at: number; rank: number[] } | null = null;
    for (let at = 0; at < from.positions.length; at++) {
      const tier = sushiAt(from, at);
      if (
        typeof tier !== "number" ||
        tier > ceiling ||
        at === hole - 1 ||
        at === hole + 1 ||
        touched.has(at)
      ) {
        continue;
      }
      const left = at === 0 ? undefined : sushiAt(from, at - 1);
      const unliftable =
        left === undefined ||
        left === "unreadable" ||
        (typeof left === "number" && left <= tier);
      const last = typeof sushiAt(from, at + 1) !== "number";
      if (!unliftable && !last) {
        continue;
      }
      const rank =
        tier > next
          ? [0, tier, unliftable ? 0 : 1]
          : [1, -tier, unliftable ? 0 : 1];
      if (pick === null || compareScores(pick.rank, rank) > 0) {
        pick = { at, rank };
      }
    }
    if (pick !== null) {
      return { from: pick.at, to: hole, after };
    }
  }
  return null;
};

/** A plan's steps in the words of the Run's log, Moves and Swaps included. */
export const planStepsText = (steps: readonly PlanStep[]): string =>
  steps
    .map((s, i) => {
      const what =
        s.kind === "merge"
          ? `merge ${slotName(s.from)} onto ${slotName(s.to)}, ${s.lifts.length} lift${s.lifts.length === 1 ? "" : "s"}`
          : s.kind === "move"
            ? `move ${slotName(s.from)} onto ${slotName(s.to)}${s.fillsPathHole === true ? " (fills the Path hole a Wind chain stops at)" : ""}`
            : `swap ${slotName(s.from)} with ${slotName(s.to)}`;
      return `${i + 1}. ${what}`;
    })
    .join("; ");

/** A re-plan `since` ms after the Burst's last Merge that cannot keep the
 *  re-plan margin ends the Burst; null when it can, and with no Merge yet. */
export const burstEndedAt = (
  since: number | null,
  timing: BurstTiming
): BurstEnded | null =>
  since === null || timing.comboWindowMs - since >= timing.replanMarginMs
    ? null
    : {
        kind: "burst-ended",
        reason: `${timing.comboWindowMs - since} ms left of the Combo window, under the ${timing.replanMarginMs} ms re-plan margin`,
      };

/** The beam search alone: the best plan within `budget.depth` steps. */
export const searchPlan = (
  board: Board,
  context: SushiContext,
  objective: Objective,
  budget: Budget
): Plan | BurstEnded => {
  const timing = budget.timing ?? DEFAULT_TIMING;
  const moveReach = budget.moveReach ?? MOVE_REACH;
  const paced = context.comboMeterOwned;
  const since = paced ? (budget.msSinceLastMerge ?? null) : null;
  const ended = burstEndedAt(since, timing);
  if (ended !== null) {
    return ended;
  }

  const root: Node = {
    board,
    context,
    steps: [],
    progressGained: 0,
    comboScore: 0,
    merges: 0,
    msSinceMerge: since,
  };
  let best = { node: root, score: objective.score(root) };
  let beam: Node[] = [root];

  for (let depth = 0; depth < budget.depth && beam.length > 0; depth++) {
    const children: { node: Node; score: readonly number[] }[] = [];
    for (const parent of beam) {
      for (const child of expand(parent, paced, timing, moveReach)) {
        children.push({ node: child, score: objective.score(child) });
      }
    }
    // Stable sort: equal scores keep the deterministic generation order.
    // A Board reached twice keeps its best-scoring way there. The key is
    // made only for the children looked at, not for every child (#205: it
    // was over a third of a full Board's plan).
    children.sort((a, b) => compareScores(b.score, a.score));
    const seen = new Set<string>();
    beam = [];
    for (const { node } of children) {
      if (beam.length >= budget.width) {
        break;
      }
      const key = boardKey(node.board);
      if (!seen.has(key)) {
        seen.add(key);
        beam.push(node);
      }
    }
    const top = children[0];
    if (top !== undefined && compareScores(top.score, best.score) > 0) {
      best = top;
    }
  }

  return {
    kind: "plan",
    steps: best.node.steps,
    score: best.score,
    progressGained: best.node.progressGained,
    comboScore: best.node.comboScore,
  };
};

const compareScores = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) {
      return d;
    }
  }
  return 0;
};

/** Drags never move Plates or locks, so the sushi alone tell Boards apart. */
const boardKey = (board: Board): string => {
  let key = "";
  for (const p of board.positions) {
    key += p.kind === "slot" ? `${p.sushi},` : "#,";
  }
  return key;
};

/**
 * The drags tried from a Board, in a fixed order: Merges of every Tier below
 * the Top Tier (each target with its nearest, leftmost and rightmost partner
 * as the source), then Moves and Swaps between Slots at most `moveReach`
 * apart in row-major order, nearest first.
 */
export const candidateDrags = (
  board: Board,
  context: SushiContext,
  moveReach: number = MOVE_REACH
): [number, number][] => {
  const byTier = new Map<number, number[]>();
  board.positions.forEach((p, at) => {
    if (p.kind === "slot" && typeof p.sushi === "number") {
      if (p.sushi < context.topTier) {
        byTier.set(p.sushi, [...(byTier.get(p.sushi) ?? []), at]);
      }
    }
  });
  const drags: [number, number][] = [];
  for (const tier of [...byTier.keys()].sort((a, b) => b - a)) {
    const at = byTier.get(tier)!;
    if (at.length < 2) {
      continue;
    }
    at.forEach((to, i) => {
      const sources = new Set<number>(
        [at[i - 1], at[i + 1], at[0], at.at(-1)].filter(
          (s): s is number => s !== undefined && s !== to
        )
      );
      for (const from of sources) {
        drags.push([from, to]);
      }
    });
  }
  for (let reach = 1; reach <= moveReach; reach++) {
    for (let at = 0; at + reach < board.positions.length; at++) {
      const left = sushiAt(board, at);
      const right = sushiAt(board, at + reach);
      if (left === undefined || right === undefined || left === right) {
        continue;
      }
      if (typeof left === "number") {
        drags.push([at, at + reach]);
      } else if (typeof right === "number") {
        drags.push([at + reach, at]);
      }
    }
  }
  return drags;
};

const expand = (
  parent: Node,
  paced: boolean,
  timing: BurstTiming,
  moveReach: number
): Node[] => {
  const children: Node[] = [];
  for (const [from, to] of candidateDrags(
    parent.board,
    parent.context,
    moveReach
  )) {
    const outcome = drag(parent.board, parent.context, from, to);
    if (outcome.kind === "refused") {
      continue;
    }
    const isMerge = outcome.kind === "merge";
    const lifts = outcome.lifts;
    // A Merge's gap is the time since the last Merge plus its own drag; its
    // chain wait comes after it, so it counts against the next Merge (#205).
    const took = isMerge ? timing.stepMs : stepMs(timing, outcome);
    let msSinceMerge: number | null = null;
    if (paced) {
      const gap =
        parent.msSinceMerge === null ? null : parent.msSinceMerge + took;
      if (isMerge) {
        if (gap !== null && gap > timing.comboWindowMs) {
          continue;
        }
        msSinceMerge = msSinceRefillAfterWait(timing, lifts.length);
      } else {
        // A Move or Swap inside a Burst spends window without refilling it.
        if (gap !== null && gap >= timing.comboWindowMs) {
          continue;
        }
        msSinceMerge = gap;
      }
    }
    const step: PlanStep = {
      kind: outcome.kind,
      from,
      to,
      lifts,
      comboScore: outcome.comboScore,
      creations: outcome.creations,
      prediction: outcome.board,
      context: outcome.context,
      gapMs:
        isMerge && paced && parent.msSinceMerge !== null
          ? parent.msSinceMerge + took
          : null,
    };
    children.push({
      board: outcome.board,
      context: outcome.context,
      steps: [...parent.steps, step],
      progressGained:
        parent.progressGained +
        lifts.reduce((sum, l) => sum + sushiProgress(l.from), 0),
      comboScore: parent.comboScore + outcome.comboScore,
      merges: parent.merges + (isMerge ? 1 : 0),
      msSinceMerge,
    });
  }
  return children;
};
