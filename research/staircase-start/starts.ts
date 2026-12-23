// #397 prototype: the staircase starts of a held Burst, compared by the whole Burst.
import { type Board, type SushiContext, slotName, sushiAt, tierLimit } from "../../src/shared/sushi/board";
import { type BurstForecast, planBurst } from "../../src/shared/sushi/hold";
import { burstStop, liftProgress, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { type Budget, DEFAULT_TIMING, msSinceMergeAfter, type Objective, type PlanStep } from "../../src/shared/sushi/planner";
import { drag } from "../../src/shared/sushi/rules";

export const mergeStep = (b: Board, c: SushiContext, from: number, to: number): PlanStep | null => {
  const o = drag(b, c, from, to);
  return o.kind !== "merge" ? null : { kind: "merge", from, to, lifts: o.lifts, comboScore: o.comboScore, creations: o.creations, prediction: o.board, context: o.context, gapMs: null };
};
/** The first Merge that starts a staircase in the Cook band after the first one climbed. */
export const secondStart = (steps: readonly PlanStep[], start: Board, cookTier: number): number => {
  const first = steps[0]?.to;
  return steps.findIndex((s, i) => {
    if (i === 0 || s.kind !== "merge" || s.to === first) return false;
    const before = steps[i - 1]!.prediction;
    const t = sushiAt(before, s.to);
    return typeof t === "number" && t <= cookTier + 1;
  });
};
/** Merges onto `x`: a Cook-band pair, then the rungs before `x`, nearest first. */
export const climb = (b: Board, c: SushiContext, x: number, src: number, after = -1): PlanStep[] | null => {
  let s = mergeStep(b, c, src, x);
  if (s === null) return null;
  const out = [s];
  for (;;) {
    const t = sushiAt(s.prediction, x);
    let from = -1;
    if (t !== undefined && typeof t === "number" && t > tierLimit(c)) return out;
    for (let i = x - 1; i > after; i--) if (sushiAt(s.prediction, i) === t) { from = i; break; }
    if (from < 0) return out;
    const n = mergeStep(s.prediction, s.context, from, x);
    if (n === null) return out;
    s = n;
    out.push(n);
  }
};
/** `head` steps, then the planner to the Burst's end; plan ends every 8 steps of the head. */
export const playOn = (head: readonly PlanStep[], objective: (b: Board) => Objective, budget: Budget): BurstForecast => {
  const last = head.at(-1)!;
  const since = msSinceMergeAfter(budget.timing ?? DEFAULT_TIMING, head) ?? 0;
  const r = planBurst(last.prediction, last.context, objective, { ...budget, msSinceLastMerge: since });
  const ends: number[] = [];
  for (let e = 8; e < head.length; e += 8) ends.push(e);
  ends.push(head.length);
  const steps = [...head, ...r.steps];
  return { steps, board: r.board, comboScore: steps.reduce((n, s) => n + s.comboScore, 0), merges: steps.filter((s) => s.kind === "merge").length, planEnds: [...ends, ...r.planEnds.map((e) => e + head.length)] };
};

/** The owned Slots' last position holding a sushi. */
const lastSushi = (b: Board): number => b.positions.findLastIndex((p) => p.kind === "slot" && typeof p.sushi === "number");
/** The first `x` from `from` on whose neighbour before it is a Cook-band pair. */
const pairFrom = (b: Board, from: number, to: number, cookTier: number): number | null => {
  for (let x = Math.max(1, from); x <= to; x++) {
    const t = sushiAt(b, x);
    if (typeof t === "number" && t <= cookTier + 1 && sushiAt(b, x - 1) === t) return x;
  }
  return null;
};
/**
 * The forecast with its second staircase moved, when a whole Burst with it
 * scores more: starts tried are the first Cook-band pair after the first
 * staircase, and the one whose longest chain ends at the last sushi.
 */
export const chooseStart = (f: BurstForecast, start: Board, ctx: SushiContext, cookTier: number, objective: (b: Board) => Objective, budget: Budget, score: "combo" | "two" | "prog", wide = false) => {
  const t0 = performance.now();
  const none = { forecast: f, moved: null as string | null, head: 0, ms: 0 };
  const at = secondStart(f.steps, start, cookTier);
  if (at < 1) return { ...none, ms: performance.now() - t0 };
  const pre = f.steps.slice(0, at);
  const { prediction: b, context: c } = pre.at(-1)!;
  const last = lastSushi(b);
  const first = pairFrom(b, pre[0]!.to + 1, last, cookTier);
  const end = pairFrom(b, last - c.windCap, last, cookTier);
  const xs = new Set([first, end, ...(wide && first !== null ? Array.from({ length: 8 }, (_, i) => pairFrom(b, first + Math.round(((last - first) * (i + 1)) / 9), last, cookTier)) : [])].filter((x): x is number => x !== null && x !== f.steps[at]!.to));
  const worth = (g: BurstForecast): number => {
    if (score === "combo") return g.comboScore;
    if (score === "prog") return liftProgress(g.steps);
    const s = burstStop({ ends: planEndsOf(g, ctx), cookTier });
    return s === null ? 0 : s.picked.now + s.picked.next;
  };
  let best = none;
  let bestV = worth(f);
  for (const x of xs) {
    const h = climb(b, c, x, x - 1);
    if (h === null) continue;
    const g = playOn([...pre, ...h], objective, budget);
    const v = worth(g);
    if (v > bestV) {
      bestV = v;
      best = { forecast: g, moved: `${slotName(f.steps[at]!.to)}>${slotName(x)}:${f.comboScore}>${g.comboScore}`, head: at + h.length, ms: 0 };
    }
  }
  return { ...best, ms: performance.now() - t0 };
};
