// PROTOTYPE, throwaway (#781): Grid shapes over 7 days with and without the measured Additive part.
import { KNOWN, MULTIPLIER, RESEARCH, SCREEN_RATE } from "./testing/known-account";
import { assumedMultiplier } from "./lens-plan";
import { planShapes } from "./shape-plan";
import { lensSum, playForward, type OutsideMultiplier, type ResearchAccount } from "./rules";
const { counted: _, ...a } = KNOWN as ResearchAccount;
const shapes = RESEARCH.shapes.slice(0, 1 + Math.max(...a.squares.map((s) => s.shape ?? -1)));
const e = (sq: ResearchAccount["squares"], m: OutsideMultiplier) => playForward({ ...a, squares: sq }, m, 168).value.earned;
const g = (sq: ResearchAccount["squares"], m: OutsideMultiplier) => (100 * (e(sq, m) / e(a.squares, m) - 1)).toFixed(2);
const guess = assumedMultiplier(a, null), scaled = assumedMultiplier(a, SCREEN_RATE / lensSum(a).value);
// Every shape's squares unboosted: how much the boosts weigh by each multiplier.
const bare = a.squares.map((s) => ({ ...s, shape: null }));
for (const [n, m] of [["measured", MULTIPLIER], ["assumed", guess], ["assumed+rate", scaled]] as const) {
  console.log(n, "no boost at all:", g(bare, m), "%");
  for (const goal of ["30 days", "today"] as const) {
    const t = performance.now(); const p = planShapes({ account: a, multiplier: m, shapes }, goal);
    const t2 = Math.round(performance.now() - t);
    const back = planShapes({ account: { ...a, squares: p.squares }, multiplier: MULTIPLIER, shapes: p.shapes }, goal);
    console.log("  ", goal, "moves", p.moves.length, "7d by itself", g(p.squares, m), "by measured", g(p.squares, MULTIPLIER), "ms", t2, "| planned again from there with the measured part: moves", back.moves.length);
  }
}
