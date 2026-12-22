// burst-rhythm (map #323): per-round trace of held Cycles. Throwaway
// research code, never merged.
//
//   bun research/combo-first/cycle.ts <options,comma> [only-id-substring]
//   COOK_TIER=33  the Cook tier of every refill (default: the recorded one)
//
// An hour of arranged held Cycles from each of the 9 complete recorded Boards
// (#324), as `research/charcoal-charge/cycle.ts` (ARRANGE=1,
// TIME_MODEL=actions) runs it, with main's code (ADR 0035) and two changes:
// a Burst re-plans with the Combo it has made so far (as Auto does) and the
// best Combo moves up when a Burst passes it. Scored by ADR 0038's yardstick:
// Priority Auto's objective at the station's realized Progress/h (REALIZED,
// default 4.33e18): Progress, plus the Knowledge of every Creation (Cooks
// included), plus the best Combo's gain over the hour, each permanent bonus at
// REALIZED x the Bonus horizon.
//
// Options:
//   live      main as shipped: Priority Auto's objective; the Cycle's first
//             Burst is played Combo first ("combo-record") when the Fill
//             hold's forecast (comboObjective, HOLD_BUDGET, on the full
//             Board) beats the best Combo.
//   auto      Priority Auto's objective in every Burst (no record switch).
//   combo     comboObjective in every held Burst: [Combo, Progress gained].
//   comborec  the Combo record Priority's objective in every held Burst:
//             [Combo, Priority Auto's objective] (Knowledge as tie-break).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board, type SushiContext, tierLimit } from "../../src/shared/sushi/board";
import { comboGain, comboRecordTerm, HOLD_BUDGET, MAX_BURST_PLANS, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective, DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, type Objective, plan, type PlanNode, type PlanStep } from "../../src/shared/sushi/planner";
import { consolidation } from "../../src/shared/sushi/consolidation";
import { arrangementOrder, pickArrangement } from "../../src/shared/sushi/arrange";
import { planPark } from "../../src/shared/sushi/sort";
const LOOK_LAST = Number(process.env.LOOK_LAST ?? 8);
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { BONUS_HORIZON_HOURS, objectiveFor, parkedLayout, progressPerHour } from "../../src/shared/sushi/optimizer";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "../../src/parsers/sushi-station-formulas";

const options = (process.argv[2] ?? "live,combo").split(",");
const only = process.argv[3];
const RECORD = 35373;
const MAX_ROUNDS = 50;
const HORIZON_HOURS = Number(process.env.HORIZON_HOURS ?? 1);
const MERGE_S = 0.82;
const COOK_S = 1.76;
const REALIZED = Number(process.env.REALIZED ?? 4.33e18);
const COOK_TIER = process.env.COOK_TIER === undefined ? undefined : Number(process.env.COOK_TIER);
const corpus = loadCorpus();

/** A seeded RNG (mulberry32): the same Cook bonus draws for every option. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const left = (b: Board, max: number) => b.positions.filter((p) => p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= max).length;
const liftProgress = (steps: readonly { lifts: readonly { from: number }[] }[]) => steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0);
const asNode = (steps: readonly PlanStep[]): PlanNode => ({ board: steps.at(-1)!.prediction, context: steps.at(-1)!.context, steps, progressGained: 0, comboScore: 0, merges: 0 });

const rows: unknown[] = [];
/** The Board's sushi from `lo` to `hi`, as "tier:count" for counts > 0. */
const profile = (b: Board, lo: number, hi: number) => {
  const n = new Map<number, number>();
  for (const p of b.positions) if (p.kind === "slot" && typeof p.sushi === "number" && p.sushi >= lo && p.sushi <= hi) n.set(p.sushi, (n.get(p.sushi) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[0] - a[0]).map(([t, c]) => (c === 1 ? `${t}` : `${t}x${c}`)).join(" ");
};
/** The highest Tier at or under `max` with two or more sushi on the Board. */
const highestPair = (b: Board, max: number) => {
  const n = new Map<number, number>();
  for (const p of b.positions) if (p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= max) n.set(p.sushi, (n.get(p.sushi) ?? 0) + 1);
  return Math.max(0, ...[...n.entries()].filter(([, c]) => c >= 2).map(([t]) => t));
};
const TRACE = process.env.TRACE === "1";
for (const rb of corpus.recorded.filter(isComplete)) {
  if (only !== undefined && !rb.id.includes(only)) continue;
  const recordedTier = rb.context.cookTier ?? rb.session?.cookTier ?? 35;
  const cookTier = COOK_TIER ?? recordedTier;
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
  const best0 = rb.context.bestCombo ?? RECORD;
  /** The yardstick's Knowledge: Creations at the realized rate x the Bonus horizon. */
  const kWorth = knowledgeTerm(knowledge, REALIZED);
  /** Main's held objective (ADR 0035): `priority` with the planner's own (fuel-only) scale. */
  const held = (priority: "auto" | "combo-record", best: number, comboSoFar: number) => (board: Board): Objective => {
    const pph = progressPerHour(model, board, cookTier);
    return objectiveFor(priority, { board, model, cookTier, fuel: 0, held: true }, [knowledgeTerm(knowledge, pph), comboRecordTerm(best, pph, comboSoFar)]);
  };
  const out: Record<string, unknown> = {};
  for (const opt of options) {
    const t0 = performance.now();
    const draw = rng(12345);
    let board = start;
    let ctx = ctx0;
    let best = best0;
    let progress = 0;
    let liftProg = 0;
    let knowledgeValue = 0;
    let hours = 0;
    let merges = 0;
    let cooks = 0;
    let recordBursts = 0;
    const combos: number[] = [];
    let rounds = 0;
    const trace: unknown[] = [];
    const stops: number[] = [];
    let leftAfterBurst = 0;
    let underLimitAfterBurst = 0;
    for (; rounds < MAX_ROUNDS && hours < HORIZON_HOURS; rounds++) {
      // live: the Fill hold's forecast picks the record Burst.
      const forRecord = opt === "live" && planBurst(board, ctx, () => comboObjective(), HOLD_BUDGET).comboScore > best;
      if (forRecord) recordBursts++;
      const objectiveAt = (comboSoFar: number): ((b: Board) => Objective) =>
        opt === "combo" ? () => comboObjective() : held(opt === "comborec" || opt.startsWith("look") || forRecord ? "combo-record" : "auto", best, comboSoFar);
      if (rounds > 0) {
        const pick = pickArrangement(board, ctx, objectiveAt(0), HOLD_BUDGET).picked;
        board = pick.steps.at(-1)?.prediction ?? board;
      }
      const pairAt = highestPair(board, tierLimit(ctx));
      const profAt = profile(board, 40, tierLimit(ctx) + 2);
      // The Burst: plans chained as Auto re-plans, each with the Combo so far.
      const steps: PlanStep[] = [];
      const boundaries: { steps: number; combo: number; made: number; board: Board; ctx: SushiContext }[] = [];
      let combo = 0;
      let made = 0;
      let since: number | undefined;
      for (let n = 0; n < MAX_BURST_PLANS; n++) {
        const r = plan(board, ctx, objectiveAt(combo)(board), { ...DEFAULT_BUDGET, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
        if (r.kind !== "plan") break;
        const m = r.steps.filter((s) => s.kind === "merge").length;
        if (m === 0) break;
        steps.push(...r.steps);
        combo += r.comboScore;
        made += m;
        board = r.steps.at(-1)!.prediction;
        ctx = r.steps.at(-1)!.context;
        since = msSinceMergeAfter(DEFAULT_BUDGET.timing ?? DEFAULT_TIMING, r.steps) ?? 0;
        boundaries.push({ steps: steps.length, combo, made, board, ctx });
      }
      if (made === 0) break;
      // look: a two-Burst horizon. At each plan's end, the Burst so far plus
      // the next Burst's forecast on that Board cooked full (Cook tier, no
      // bonus; the Arrangement picked as Auto picks it, Combo first). The
      // best stop wins; a tie goes to the longer Burst.
      if (opt.startsWith("look") && boundaries.length > 1) {
        let bestK = boundaries.length - 1;
        let bestV = -1;
        const vals: string[] = [];
        for (let k = boundaries.length - 1; k >= 0; k--) {
          const b = boundaries[k]!;
          const filled: Board = { ...b.board, positions: b.board.positions.map((p) => (p.kind === "slot" && p.sushi === null ? { ...p, sushi: cookTier } : p)) };
          // look1: the cheap forecast, only the last LOOK_LAST plan ends and
          // only the descending Arrangement.
          if (opt === "look1" && k < boundaries.length - LOOK_LAST) break;
          const next =
            opt === "look1"
              ? planBurst(planPark(filled, b.ctx, arrangementOrder(filled, "descending")).at(-1)?.prediction ?? filled, b.ctx, () => comboObjective(), HOLD_BUDGET)
              : pickArrangement(filled, b.ctx, () => comboObjective(), HOLD_BUDGET).picked.forecast;
          const v = liftProgress(steps.slice(0, b.steps)) + liftProgress(next.steps);
          vals.push(`${k}:${v.toExponential(2)}`);
          if (v > bestV) {
            bestV = v;
            bestK = k;
          }
        }
        if (TRACE) console.error(`    look ${vals.reverse().join(" ")} -> stop after plan ${bestK + 1} of ${boundaries.length}`);
        const b = boundaries[bestK]!;
        steps.length = b.steps;
        combo = b.combo;
        made = b.made;
        board = b.board;
        ctx = b.ctx;
        stops.push(boundaries.length - 1 - bestK);
      }
      {
        const topLift = Math.max(0, ...steps.flatMap((s) => s.lifts.map((l) => l.to)));
        const topMade = Math.max(0, ...steps.flatMap((s) => s.creations.map((c) => (c as { tier: number }).tier)));
        trace.push({ round: rounds, combo, merges: made, liftProgress: liftProgress(steps), topLift, topMade, pairBefore: pairAt, profileBefore: profAt, profileAfter: profile(board, 40, tierLimit(ctx) + 2) });
        if (TRACE) console.error(`  r${rounds} combo ${combo} top lift T${topLift} made T${topMade} lift P ${liftProgress(steps).toExponential(2)} | pair<=lim before T${pairAt} | before ${profAt} | after ${profile(board, 40, tierLimit(ctx) + 2)}`);
      }
      hours += (64 + MERGE_S * made + (DEFAULT_TIMING.stepMs / 1000) * (steps.length - made)) / 3600;
      const lp = liftProgress(steps);
      progress += lp;
      liftProg += lp;
      knowledgeValue += kWorth(asNode(steps));
      combos.push(combo);
      best = Math.max(best, combo);
      merges += made;
      const c = consolidation(board, ctx);
      if (c.steps.length > 0) {
        const cp = liftProgress(c.steps);
        progress += cp;
        liftProg += cp;
        knowledgeValue += kWorth(asNode(c.steps));
        merges += c.steps.length;
        hours += (MERGE_S * c.steps.length) / 3600;
        board = c.steps.at(-1)!.prediction;
        ctx = c.steps.at(-1)!.context;
      }
      leftAfterBurst += left(board, cookTier + 1);
      underLimitAfterBurst += left(board, tierLimit(ctx));
      board = parkedLayout(board, model).board;
      // Cooks every empty Slot, first empty first; each Cook is a Creation.
      const positions = [...board.positions];
      const cooked: { tier: number; position: number }[] = [];
      for (;;) {
        const at = positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
        if (at < 0) break;
        hours += COOK_S / 3600;
        const tier = cookTier + (draw() < bonus ? 1 : 0);
        positions[at] = { ...(positions[at] as Extract<Board["positions"][number], { kind: "slot" }>), sushi: tier };
        progress += 2 ** (tier - 1);
        cooked.push({ tier, position: at });
        cooks++;
      }
      board = { ...board, positions };
      if (cooked.length > 0) {
        knowledgeValue += kWorth({ board, context: ctx, steps: [{ prediction: board, creations: cooked } as unknown as PlanStep], progressGained: 0, comboScore: 0, merges: 0 });
      }
    }
    const bestCombo = Math.max(0, ...combos);
    const recordValue = comboGain(best0, bestCombo) * REALIZED * BONUS_HORIZON_HOURS;
    const total = progress + knowledgeValue + recordValue;
    out[opt] = {
      rounds,
      merges,
      cooks,
      recordBursts,
      combos,
      bestCombo,
      hours,
      progressPerHour: progress / hours,
      liftProgressPerHour: liftProg / hours,
      knowledgePerHour: knowledgeValue / hours,
      recordPerHour: recordValue / hours,
      totalPerHour: total / hours,
      cookBandLeftPerBurst: leftAfterBurst / Math.max(1, rounds),
      underLimitLeftPerBurst: underLimitAfterBurst / Math.max(1, rounds),
      ms: Math.round(performance.now() - t0),
      trace,
      plansCut: stops,
    };
    console.error(rb.id.slice(11, 19), opt, JSON.stringify(out[opt]));
  }
  rows.push({ id: rb.id, cookTier, options: out });
}
await Bun.write(new URL(`./rhythm-${options.join("+")}${COOK_TIER === undefined ? "" : `-t${COOK_TIER}`}${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}.json`, import.meta.url), JSON.stringify(rows, null, 2));
