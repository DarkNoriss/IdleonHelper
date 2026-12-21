// #333 (map #323): the whole held Cycle, not one Burst. Throwaway research code.
//
//   bun research/charcoal-charge/cycle.ts <options,comma> [only-id-substring]
//
// From the Board of each complete recorded Burst's first Merge, the Fill
// hold's loop as `auto.ts` plays it (MAX_ROUNDS 50): a Burst, the
// Consolidation, then Cooks into the first empty Slots (row-major, no park)
// from fuel 0 at the Board's own fuel generation (Charcoal), the Cook bonus
// drawn from a seeded RNG (the same draws for every option), until the Board
// is full; again, until a Burst makes no Merge. Then the park. Per option:
// Progress of the whole Cycle (lifts, Consolidation lifts, Cooks), the
// Cycle's time (drags as the planner's timing, Cooks by fuel), every Burst's
// Combo (the best is what a record would count), Merges, the Cook-band sushi
// and the sushi at or under the Tier limit left before the park, and the
// Charcoal / fuel generation of the parked Board the next Cycle starts on.
//
// Fuel is the clock here: with the fuel cap ~5 Cooks and a full Board making
// a Cook's fuel every few seconds, any fuel made while no Slot is empty is
// lost at the cap, so lost Charcoal costs only the time a refill takes.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board, type SushiContext, tierLimit } from "../../src/shared/sushi/board";
import { comboRecordTerm, planBurst } from "../../src/shared/sushi/hold";
import {
  type Budget,
  comboObjective,
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  msSinceMergeAfter,
  type Objective,
  plan,
  type PlanNode,
  type PlanStep,
} from "../../src/shared/sushi/planner";
import { consolidation } from "../../src/shared/sushi/consolidation";
import { pickArrangement } from "../../src/shared/sushi/arrange";
import { HOLD_BUDGET } from "../../src/shared/sushi/hold";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { charcoalSum, fuelCost, fuelGen, objectiveFor, parkedLayout, progressPerHour } from "../../src/shared/sushi/optimizer";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { objectiveOnBoard } from "../../src/shared/sushi/planning";
import { upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "../../src/parsers/sushi-station-formulas";

const options = (process.argv[2] ?? "live,nocharge").split(",");
const only = process.argv[3];
const RECORD = 35373;
const MAX_ROUNDS = 50;
/** The wall time compared: a Cycle's rounds stop once this much has passed (rates are per hour of it). */
const HORIZON_HOURS = Number(process.env.HORIZON_HOURS ?? 1);
/**
 * ARRANGE=1: each round is a real held Cycle: the Arrangement picked by
 * forecast (`pickArrangement`, HOLD_BUDGET, the option's own objective),
 * the Burst, the Consolidation, the park (`parkedLayout`), then the Cooks.
 * Unset: no Arrangement after the first Burst and no park.
 */
const ARRANGE = process.env.ARRANGE === "1";
/**
 * `fuel` (default): drags by the planner's timing, Cooks wait for the Board's fuel.
 * `actions`: the time the 64 real held Cycles of 2026-12-20/21 took, fitted
 * (least squares, rms 62 s): 64 s a Cycle + 1.76 s a Cook + MERGE_S a Merge
 * (0.82 fitted), fuel never waited for (those Cycles ended near the fuel cap,
 * Bottleneck "none", in all but the first 9).
 */
const TIME_MODEL = process.env.TIME_MODEL ?? "fuel";
const MERGE_S = Number(process.env.MERGE_S ?? 0.82);
const corpus = loadCorpus();

const nodeOf = (start: Board, ctx: SushiContext, steps: readonly PlanStep[]): PlanNode => ({
  board: steps.at(-1)?.prediction ?? start,
  context: steps.at(-1)?.context ?? ctx,
  steps,
  progressGained: steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0),
  comboScore: steps.reduce((n, s) => n + s.comboScore, 0),
  merges: steps.filter((s) => s.kind === "merge").length,
});

type Burst = { steps: PlanStep[]; combo: number; merges: number; board: Board; context: SushiContext };

const burstEndPlan = (board: Board, context: SushiContext, search: (b: Board) => Objective, accept: (b: Board) => Objective, budget: Budget): Burst => {
  const steps: PlanStep[] = [];
  let at = board;
  let ctx = context;
  let since: number | undefined;
  for (let n = 0; n < 30; n++) {
    const r = plan(at, ctx, search(at), { ...budget, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
    if (r.kind !== "plan" || r.steps.length === 0) break;
    const acc = accept(at);
    let bestK = 0;
    let best = acc.score(nodeOf(at, ctx, []))[0]!;
    for (let k = 1; k <= r.steps.length; k++) {
      const s = acc.score(nodeOf(at, ctx, r.steps.slice(0, k)))[0]!;
      if (s > best) {
        best = s;
        bestK = k;
      }
    }
    const kept = r.steps.slice(0, bestK);
    if (kept.filter((s) => s.kind === "merge").length === 0) break;
    steps.push(...kept);
    at = kept.at(-1)!.prediction;
    ctx = kept.at(-1)!.context;
    since = msSinceMergeAfter(budget.timing ?? DEFAULT_TIMING, kept) ?? 0;
  }
  const node = nodeOf(board, context, steps);
  return { steps, combo: node.comboScore, merges: node.merges, board: at, context: ctx };
};

/** A seeded RNG (mulberry32): the same Cook bonus draws for every option. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const left = (b: Board, max: number) => b.positions.filter((p) => p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= max).length;
const liftProgress = (steps: readonly { lifts: readonly { from: number }[] }[]) => steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0);

const rows: unknown[] = [];
for (const rb of process.env.REVERSE ? corpus.recorded.filter(isComplete).reverse() : corpus.recorded.filter(isComplete)) {
  if (only !== undefined && !rb.id.includes(only)) continue;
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
  const { knowledge } = knowledgeRateFromSave(station, cycles);
  const bonus = Math.min(1, (upgradeQTY(SUSHI_UPGRADE.qualityFreshness, station.upgradeLevels) + (knowledgeBonusTotals(station.rawSushiData)[2] ?? 0)) / 100);
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const best = rb.context.bestCombo ?? RECORD;
  const cost = fuelCost(cookTier);
  const priority = (horizon: number) => (board: Board): Objective => {
    const pph = progressPerHour(model, board, cookTier);
    return objectiveFor("auto", { board, model, cookTier, fuel: 0, fuelLossHorizonHours: horizon }, [
      knowledgeTerm(knowledge, pph),
      comboRecordTerm(best, pph, 0),
    ]);
  };
  // #335: the shipped path, Auto's ObjectiveSpec with held: true (no horizon given).
  const built = objectiveOnBoard({
    kind: "priority",
    priority: "auto",
    board: start,
    model,
    cookTier,
    fuel: 0,
    held: true,
    knowledge: { station, cycles },
    comboRecord: { best, comboSoFar: 0 },
  });
  const builtFn = (board: Board): Objective => built(board);
  const out: Record<string, unknown> = {};
  for (const opt of options) {
    const t0 = performance.now();
    const draw = rng(12345);
    let board = start;
    let ctx = ctx0;
    let progress = 0;
    let cookProgress = 0;
    let hours = 0;
    let refillHours = 0;
    let merges = 0;
    const combos: number[] = [];
    let rounds = 0;
    let leftAfterBurst = 0;
    let underLimitAfterBurst = 0;
    const objectiveFn = opt === "built" ? builtFn : opt === "combo" ? () => comboObjective() : priority(opt === "live" || opt === "wide" ? 1 : 0);
    for (; rounds < MAX_ROUNDS && hours < HORIZON_HOURS; rounds++) {
      if (ARRANGE && rounds > 0) {
        // The first round's Board is already the recorded Arrangement's.
        const pick = pickArrangement(board, ctx, objectiveFn, HOLD_BUDGET).picked;
        board = pick.steps.at(-1)?.prediction ?? board;
      }
      let burst: Burst;
      if (opt === "endplan") {
        burst = burstEndPlan(board, ctx, priority(0), priority(1), DEFAULT_BUDGET);
      } else {
        const f = planBurst(board, ctx, opt === "built" ? builtFn : opt === "combo" ? () => comboObjective() : priority(opt === "nocharge" ? 0 : 1), opt === "wide" ? { depth: 8, width: 256 } : DEFAULT_BUDGET);
        burst = { steps: [...f.steps], combo: f.comboScore, merges: f.merges, board: f.board, context: f.steps.at(-1)?.context ?? ctx };
      }
      if (burst.merges === 0) break;
      const lifts = burst.steps.reduce((n, s) => n + s.lifts.length, 0);
      hours +=
        TIME_MODEL === "actions"
          ? (64 + MERGE_S * burst.merges + (DEFAULT_TIMING.stepMs / 1000) * (burst.steps.length - burst.merges)) / 3600
          : (burst.steps.length * DEFAULT_TIMING.stepMs + burst.merges * DEFAULT_TIMING.chainBaseMs + lifts * DEFAULT_TIMING.liftMs) / 3.6e6;
      progress += liftProgress(burst.steps);
      combos.push(burst.combo);
      merges += burst.merges;
      board = burst.board;
      ctx = burst.context;
      const c = consolidation(board, ctx);
      if (c.steps.length > 0) {
        progress += liftProgress(c.steps);
        merges += c.steps.length;
        hours += TIME_MODEL === "actions" ? (MERGE_S * c.steps.length) / 3600 : (c.steps.length * (DEFAULT_TIMING.stepMs + DEFAULT_TIMING.chainBaseMs)) / 3.6e6;
        board = c.steps.at(-1)!.prediction;
        ctx = c.steps.at(-1)!.context;
      }
      leftAfterBurst += left(board, cookTier + 1);
      underLimitAfterBurst += left(board, tierLimit(ctx));
      if (ARRANGE) {
        board = parkedLayout(board, model).board;
      }
      // Cooks the Board full from fuel 0: first empty Slot first.
      const positions = [...board.positions];
      for (;;) {
        const at = positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
        if (at < 0) break;
        const dt = TIME_MODEL === "actions" ? 1.76 / 3600 : cost / fuelGen(model, { ...board, positions });
        hours += dt;
        refillHours += dt;
        const tier = cookTier + (draw() < bonus ? 1 : 0);
        positions[at] = { ...(positions[at] as Extract<Board["positions"][number], { kind: "slot" }>), sushi: tier };
        progress += 2 ** (tier - 1);
        cookProgress += 2 ** (tier - 1);
      }
      board = { ...board, positions };
    }
    const parked = parkedLayout(board, model).board;
    out[opt] = {
      rounds,
      merges,
      combos,
      bestCombo: Math.max(0, ...combos),
      progress,
      progressPerHour: progress / hours,
      cookProgress,
      hours,
      refillHours,
      cookBandLeftPerBurst: leftAfterBurst / Math.max(1, rounds),
      underLimitLeftPerBurst: underLimitAfterBurst / Math.max(1, rounds),
      parkedCharcoal: charcoalSum(parked, model.fireEffectBase),
      parkedCooksPerHour: fuelGen(model, parked) / cost,
      ms: Math.round(performance.now() - t0),
    };
    console.error(rb.id.slice(11, 19), opt, JSON.stringify(out[opt]));
  }
  rows.push({ id: rb.id, options: out });
}
await Bun.write(new URL(`./cycle${ARRANGE ? "-arranged" : ""}${TIME_MODEL === "actions" ? `-actions${MERGE_S}` : ""}${process.env.REVERSE ? "-rev" : ""}-${options.join("+")}${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}.json`, import.meta.url), JSON.stringify(rows, null, 2));
