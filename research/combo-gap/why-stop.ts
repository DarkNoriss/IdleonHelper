// #327: on the Board where the live Burst stopped, why no plan gains.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, formatBoard, type Board } from "../../src/shared/sushi/board";
import { planBurst } from "../../src/shared/sushi/hold";
import { comboObjective, DEFAULT_BUDGET, plan, type PlanNode } from "../../src/shared/sushi/planner";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave } from "../../src/shared/sushi/knowledge-rate";
import { objectiveOnBoard } from "../../src/shared/sushi/planning";
import { autoProgress, progressPerHour } from "../../src/shared/sushi/optimizer";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { loadCorpus } from "../burst-corpus/load";

const corpus = loadCorpus();
const b = corpus.recorded.find((x) => x.id.includes(process.argv[2] ?? "14-57"))!;
const dir = join(corpus.sources.recordings!, b.recording);
const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
const station = parseSushiStation(raw)!;
const cycles = { now: answer.receivedAt, summaries: [] };
const model = fireModelFromSave(station, cycles);
const cookTier = b.context.cookTier ?? 35;
const ctx = defaultContext(b.context.highestTierEver, { wind: true, comboMeter: true });
const start: Board = { ...(b.boardAtFirstMerge ?? b.boardBefore), fires: [...save.fires] };
const objective = objectiveOnBoard({ kind: "priority", priority: "auto", board: start, model, cookTier, fuel: 0, knowledge: { station, cycles }, comboRecord: { best: 35373, comboSoFar: 0 } });
const live = planBurst(start, ctx, (at) => objective(at), DEFAULT_BUDGET);
const end = live.board;
console.log("live burst", live.merges, live.comboScore);
console.log(formatBoard(end).join("\n"));
const p = plan(end, ctx, objective(end), DEFAULT_BUDGET);
console.log("live re-plan on the end Board:", p.kind, p.kind === "plan" ? [p.steps.length, p.score, p.progressGained] : p.reason);
const c = plan(end, ctx, comboObjective(), DEFAULT_BUDGET);
if (c.kind === "plan") {
  console.log("combo plan on end Board:", c.steps.length, "steps, combo", c.comboScore, "progress", c.progressGained);
  // Score the combo plan's node under the live objective's parts.
  const node: PlanNode = { board: c.steps.at(-1)!.prediction, context: ctx, steps: c.steps, progressGained: c.progressGained, comboScore: c.comboScore, merges: c.steps.filter((s) => s.kind === "merge").length, msSinceMerge: null } as PlanNode;
  const ap = autoProgress({ board: end, model, cookTier, fuel: 0 })(node);
  const pph = progressPerHour(model, end, cookTier);
  const kt = knowledgeTerm(knowledgeRateFromSave(station, cycles).knowledge, pph)(node);
  console.log("live score of it", objective(end).score(node), "autoProgress", ap, "knowledge", kt, "progressGained", c.progressGained);
  console.log(c.steps.map((s) => `${s.kind} ${s.from}->${s.to} lifts ${s.lifts.length} combo ${s.comboScore}`).join("\n"));
}
console.log("fires", save.fires.join(","), "pph", progressPerHour(model, end, cookTier));

// Is it the objective or the beam? The same objective, wider and deeper.
for (const budget of [{ depth: 8, width: 256 }, { depth: 8, width: 1024 }, { depth: 12, width: 256 }]) {
  const t0 = performance.now();
  const w = plan(end, ctx, objective(end), budget);
  console.log("live objective", JSON.stringify(budget), w.kind === "plan" ? `${w.steps.filter((s) => s.kind === "merge").length} merges, score ${w.score[0]?.toExponential(3)}, combo ${w.comboScore}` : w.reason, Math.round(performance.now() - t0), "ms");
}
// Each first step alone, as the beam ranks depth 1.
const one = plan(end, ctx, objective(end), { depth: 1, width: 1000 });
console.log("depth 1 best:", one.kind === "plan" ? `${one.steps.length} steps score ${one.score[0]}` : one.reason);
// The whole rest of the Burst with a wide beam under the live objective.
const wide = planBurst(start, ctx, (at) => objective(at), { depth: 8, width: 512 });
console.log("live objective, width 512 whole Burst:", wide.merges, "merges, combo", wide.comboScore);

// The Combo-first plan's prefixes under the live objective: where the beam loses it.
if (c.kind === "plan") {
  for (let k = 1; k <= c.steps.length; k++) {
    const steps = c.steps.slice(0, k);
    const node = { board: steps.at(-1)!.prediction, context: ctx, steps, progressGained: steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.to - 1) - 2 ** (l.from - 1), 0), 0), comboScore: 0, merges: steps.filter((s) => s.kind === "merge").length, msSinceMerge: null } as PlanNode;
    console.log("prefix", k, "live score", objective(end).score(node)[0]!.toExponential(3), "progress", node.progressGained.toExponential(3));
  }
}
