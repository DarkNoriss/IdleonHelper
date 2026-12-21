// #335: plan time inside the Combo window, today's charged objective against
// the built held one (ADR 0035), on the 9 complete recorded Bursts' Boards.
// Each Burst is chained as planBurst chains it, with DEFAULT_BUDGET (the live
// plan), and every plan() call is timed. Run alone: timing.
//   bun research/charcoal-charge/plan-time.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board } from "../../src/shared/sushi/board";
import { DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, plan } from "../../src/shared/sushi/planner";
import { HOLD_BUDGET, MAX_BURST_PLANS } from "../../src/shared/sushi/hold";
import { pickArrangement } from "../../src/shared/sushi/arrange";
import { objectiveOnBoard } from "../../src/shared/sushi/planning";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave } from "../../src/shared/sushi/knowledge-rate";

const RECORD = 35373;
const corpus = loadCorpus();
const all: Record<string, { ms: number[]; steps: number; merges: number }> = {
  today: { ms: [], steps: 0, merges: 0 },
  held: { ms: [], steps: 0, merges: 0 },
};
for (const rb of corpus.recorded.filter(isComplete)) {
  const cookTier = rb.context.cookTier ?? rb.session?.cookTier ?? 35;
  const ctx0 = defaultContext(rb.context.highestTierEver, { wind: true, comboMeter: true });
  const dir = join(corpus.sources.recordings!, rb.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const station = parseSushiStation(raw)!;
  const cycles = { now: answer.receivedAt, summaries: [] };
  const model = fireModelFromSave(station, cycles);
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const best = rb.context.bestCombo ?? RECORD;
  const line: string[] = [];
  for (const [name, held] of [["today", false], ["held", true]] as const) {
    const objective = objectiveOnBoard({
      kind: "priority",
      priority: "auto",
      board: start,
      model,
      cookTier,
      fuel: 0,
      held,
      knowledge: { station, cycles },
      comboRecord: { best, comboSoFar: 0 },
    });
    if (process.env.ARRANGE_TIME) {
      const t0 = performance.now();
      const pick = pickArrangement(start, ctx0, (b) => objective(b), HOLD_BUDGET);
      line.push(`${name}: Arrangement ${Math.round(performance.now() - t0)} ms (${pick.picked.kind}, forecast ${pick.picked.forecast.merges} Merges)`);
      continue;
    }
    // Warm-up, so the first Board's first plan does not carry the JIT.
    plan(start, ctx0, objective(start), DEFAULT_BUDGET);
    let at = start;
    let ctx = ctx0;
    let since: number | undefined;
    const ms: number[] = [];
    let steps = 0;
    let merges = 0;
    for (let n = 0; n < MAX_BURST_PLANS; n++) {
      const t0 = performance.now();
      const r = plan(at, ctx, objective(at), { ...DEFAULT_BUDGET, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
      const t = performance.now() - t0;
      if (r.kind !== "plan") break;
      const made = r.steps.filter((s) => s.kind === "merge").length;
      if (made === 0) break;
      ms.push(t);
      steps += r.steps.length;
      merges += made;
      at = r.steps.at(-1)!.prediction;
      ctx = r.steps.at(-1)!.context;
      since = msSinceMergeAfter(DEFAULT_TIMING, r.steps) ?? 0;
    }
    all[name]!.ms.push(...ms);
    all[name]!.steps += steps;
    all[name]!.merges += merges;
    const sum = ms.reduce((a, b) => a + b, 0);
    line.push(`${name}: ${ms.length} plans, ${merges} Merges, ${steps} steps, mean ${(sum / Math.max(1, ms.length)).toFixed(0)} ms, max ${Math.max(0, ...ms).toFixed(0)} ms, ${(sum / Math.max(1, steps)).toFixed(1)} ms/step`);
  }
  console.log(rb.id.slice(11, 19), "|", line.join(" | "));
}
for (const [name, a] of process.env.ARRANGE_TIME ? [] : Object.entries(all)) {
  const sum = a.ms.reduce((x, y) => x + y, 0);
  const sorted = [...a.ms].sort((x, y) => x - y);
  console.log(
    `${name}: ${a.ms.length} plans, ${a.merges} Merges, ${a.steps} steps; per plan mean ${(sum / a.ms.length).toFixed(0)} ms, p50 ${sorted[Math.floor(sorted.length / 2)]!.toFixed(0)}, p95 ${sorted[Math.floor(sorted.length * 0.95)]!.toFixed(0)}, max ${sorted.at(-1)!.toFixed(0)} ms; ${(sum / a.steps).toFixed(1)} ms per step, ${(sum / a.merges).toFixed(1)} ms per Merge`
  );
}
