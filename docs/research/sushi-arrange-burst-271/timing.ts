// How long one full-Board Burst forecast takes (HOLD_BUDGET), per arrangement. Run: bun docs/research/sushi-arrange-burst-271/timing.ts
import { SHAPES, descending, sawtooth } from "./sim";
import { cookedFull, HOLD_BUDGET, planBurst } from "@/shared/sushi/hold";
import { objectiveFor, pickCookTier } from "@/shared/sushi/optimizer";
import { boardProgress } from "@/shared/sushi/planner";
import { planPark } from "@/shared/sushi/sort";
import type { Board } from "@/shared/sushi/board";

for (const name of ["sample", "late", "early"]) {
  const s = SHAPES[name]!();
  const c = pickCookTier(s.model) - 4;
  const full = cookedFull(s.board, c);
  const slots = full.positions.flatMap((p, at) => (p.kind === "slot" && typeof p.sushi === "number" ? [at] : []));
  const tiers = slots.map((at) => (full.positions[at] as { sushi: number }).sushi);
  for (const [label, f] of [["as is", (t: number[]) => t], ["descending", descending], ["sawtooth", sawtooth]] as const) {
    const want = f(tiers);
    const order = slots.map((at, i) => ({ at, t: want[i]!, i })).sort((x, y) => y.t - x.t || x.i - y.i).map((x) => x.at);
    const steps = planPark(full, s.ctx, order);
    const board: Board = steps.at(-1)?.prediction ?? full;
    const t0 = performance.now();
    const fc = planBurst(board, s.ctx, (b) => objectiveFor("auto", { board: b, model: s.model, cookTier: c + 4, fuel: 0 }), HOLD_BUDGET);
    const ms = performance.now() - t0;
    console.log(`${name} ${label}: ${steps.length} drags, forecast ${ms.toFixed(0)} ms, ${fc.merges} Merges, Progress x${(boardProgress(fc.board) / boardProgress(board)).toFixed(3)}`);
  }
}
