// #333 (map #323): should a held Burst's plan charge the Charcoal a Merge frees?
// Throwaway research code on `research/charcoal-charge`, never merged.
//
//   bun research/charcoal-charge/measure.ts [only-id-substring] [options,comma]
//
// On each complete recorded held Burst (#324), from the Board of its first
// Merge, as #327's replay: the whole Burst under each option, then what it
// costs honestly after it: the park (`parkedLayout`), and the refill of every
// freed Slot by Cooks at the Cook tier from fuel 0 (the Fill hold spent it),
// with the fuel generation of the Board as it refills (Charcoal), until the
// Board is full again and the next held Burst can go. Per option:
//   - Combo, Merges, Wind lifts, Progress of the lifts;
//   - sushi left at or under the Cook band and the Tier limit (Unreached, approx.);
//   - Charcoal and fuel/h of the parked Board; hours to refill; fuel made
//     during the refill;
//   - Progress per hour over the Burst-to-Burst period: (lifts + refill Cooks) / refill hours;
//   - bucks/h (before the currency multi) of the parked Board, averaged over the refill;
//   - the Combo against the record (35,373): a record multiplies all bucks by 1 + best^0.3.
//
// Options:
//   live     today: Priority Auto, Charcoal charged per Merge at 1 h (fuel 0)
//   nocharge Priority Auto with the Charcoal charge 0 (horizon 0)
//   endplan  each plan searched with no charge, then cut to the prefix whose
//            whole-plan score WITH the charge is best (none > 0: the Burst ends)
//   wide     today's objective, beam 8 x 256 (keep the charge, widen the beam)
//   slotcook no charge, and each freed Slot worth one Cook (the Fill hold stays and
//            Cooks it full this Cycle from fuel the cap would otherwise lose)
//   combo    Combo first (reference)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board, type SushiContext, COLUMNS, tierLimit } from "../../src/shared/sushi/board";
import { planBurst } from "../../src/shared/sushi/hold";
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
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import {
  charcoalSum,
  FIRE,
  fuelCost,
  fuelGen,
  objectiveFor,
  parkedLayout,
  progressPerHour,
  slotMultiplier,
  type StationModel,
} from "../../src/shared/sushi/optimizer";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { comboRecordTerm } from "../../src/shared/sushi/hold";
import { currencyPerTier, upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "../../src/parsers/sushi-station-formulas";

const only = process.argv[2] && process.argv[2] !== "all" ? process.argv[2] : undefined;
const options = (process.argv[3] ?? "live,nocharge,endplan,wide,combo").split(",");
const RECORD = 35373;
const corpus = loadCorpus();

const boardBucks = (board: Board, model: StationModel): number =>
  board.positions.reduce(
    (sum, p, at) =>
      p.kind === "slot" && typeof p.sushi === "number"
        ? sum + currencyPerTier(p.sushi - 1) * slotMultiplier(p.plate, board.fires[at % COLUMNS] ?? FIRE.none, model)
        : sum,
    0
  );

const nodeOf = (start: Board, ctx: SushiContext, steps: readonly PlanStep[]): PlanNode => ({
  board: steps.at(-1)?.prediction ?? start,
  context: steps.at(-1)?.context ?? ctx,
  steps,
  progressGained: steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0),
  comboScore: steps.reduce((n, s) => n + s.comboScore, 0),
  merges: steps.filter((s) => s.kind === "merge").length,
});

type Burst = { steps: PlanStep[]; combo: number; merges: number; board: Board };

/** `planBurst` with each plan cut to its best prefix under `accept` (the "endplan" option). */
const burstEndPlan = (
  board: Board,
  context: SushiContext,
  search: (b: Board) => Objective,
  accept: (b: Board) => Objective,
  budget: Budget
): Burst => {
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
  return { steps, combo: node.comboScore, merges: node.merges, board: at };
};

/** Cooks every empty Slot of the parked Board full, from fuel 0, first empty first. */
const refill = (parked: Board, model: StationModel, cookTier: number, bonus: number) => {
  const cost = fuelCost(cookTier);
  const positions = [...parked.positions];
  let b: Board = { ...parked, positions };
  let t = 0;
  let fuel = 0;
  let fuelMade = 0;
  let bucksTime = 0;
  let cooks = 0;
  const g0 = fuelGen(model, b);
  for (;;) {
    const at = positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
    if (at < 0) break;
    const g = fuelGen(model, b);
    const dt = (cost - fuel) / g;
    bucksTime += boardBucks(b, model) * dt;
    t += dt;
    fuelMade += cost - fuel;
    fuel = 0;
    const p = positions[at]!;
    // The Cook bonus as its expected Tier share: a fraction `bonus` comes out one Tier higher.
    positions[at] = { ...(p as { kind: "slot"; plate: number }), kind: "slot", sushi: cookTier } as Board["positions"][number];
    b = { ...b, positions };
    cooks++;
  }
  const bonusCharcoal = 0; // the bonus Tier's Charcoal is left out (same for every option)
  return { hours: t, cooks, fuelMade, g0, gFull: fuelGen(model, b), bucksAvg: t > 0 ? bucksTime / t : boardBucks(b, model), bucksFull: boardBucks(b, model), full: b, bonusCharcoal, bonus };
};

const left = (b: Board, max: number) => b.positions.filter((p) => p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= max).length;

const rows: unknown[] = [];
for (const rb of corpus.recorded.filter(isComplete)) {
  if (only !== undefined && !rb.id.includes(only)) continue;
  const cookTier = rb.context.cookTier ?? rb.session?.cookTier ?? 35;
  const ctx = defaultContext(rb.context.highestTierEver, { wind: true, comboMeter: true });
  const limit = tierLimit(ctx);
  const dir = join(corpus.sources.recordings!, rb.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const station = parseSushiStation(raw)!;
  const cycles = { now: answer.receivedAt, summaries: [] };
  const model = fireModelFromSave(station, cycles);
  const { knowledge } = knowledgeRateFromSave(station, cycles);
  const bonusPct = upgradeQTY(SUSHI_UPGRADE.qualityFreshness, station.upgradeLevels) + (knowledgeBonusTotals(station.rawSushiData)[2] ?? 0);
  const bonusFactor = (() => {
    const p = Math.max(0, bonusPct) / 100;
    const w = Math.floor(p);
    return 2 ** w * (1 + (p - w));
  })();
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const best = rb.context.bestCombo ?? RECORD;
  const priority = (horizon: number, fuel = 0) => (board: Board): Objective => {
    const pph = progressPerHour(model, board, cookTier);
    return objectiveFor("auto", { board, model, cookTier, fuel, fuelLossHorizonHours: horizon }, [
      knowledgeTerm(knowledge, pph),
      comboRecordTerm(best, pph, 0),
    ]);
  };
  const parkedStart = parkedLayout(start, model).board;
  const base = {
    id: rb.id,
    cookTier,
    tierLimit: limit,
    bonusPct,
    fuelGenBase: model.fuelGenBase,
    fireEffectBase: model.fireEffectBase,
    fuelCap: model.fuelCap,
    cookCost: fuelCost(cookTier),
    cooksPerHourFull: fuelGen(model, parkedStart) / fuelCost(cookTier),
    charcoalFull: charcoalSum(parkedStart, model.fireEffectBase),
    cycleCombo: rb.session?.cycleCombo ?? null,
  };
  const out: Record<string, unknown> = {};
  for (const opt of options) {
    const t0 = performance.now();
    let burst: Burst;
    if (opt === "endplan") {
      burst = burstEndPlan(start, ctx, priority(0), priority(1), DEFAULT_BUDGET);
    } else {
      const f = planBurst(
        start,
        ctx,
        opt === "combo"
          ? () => comboObjective()
          : opt === "slotcook"
            ? priority(0, 1000 * fuelCost(cookTier))
            : priority(opt === "nocharge" ? 0 : 1),
        opt === "wide" ? { depth: 8, width: 256 } : DEFAULT_BUDGET
      );
      burst = { steps: [...f.steps], combo: f.comboScore, merges: f.merges, board: f.board };
    }
    const node = nodeOf(start, ctx, burst.steps);
    const lifts = burst.steps.reduce((n, s) => n + s.lifts.length, 0);
    const parked = parkedLayout(burst.board, model).board;
    const r = refill(parked, model, cookTier, bonusFactor);
    const cookProgress = r.cooks * 2 ** (cookTier - 1) * bonusFactor;
    // The Burst's own time as the planner's timing has it: a drag each step, a chain wait each Merge.
    const burstHours = (burst.steps.length * DEFAULT_TIMING.stepMs + burst.merges * DEFAULT_TIMING.chainBaseMs + lifts * DEFAULT_TIMING.liftMs) / 3.6e6;
    const fuelLost = Math.max(0, base.cooksPerHourFull * fuelCost(cookTier) * r.hours - r.fuelMade);
    out[opt] = {
      combo: burst.combo,
      merges: burst.merges,
      lifts,
      liftProgress: node.progressGained,
      cookBandLeft: left(burst.board, cookTier + 1),
      underLimitLeft: left(burst.board, limit),
      parkedCharcoal: charcoalSum(parked, model.fireEffectBase),
      parkedFuelGen: r.g0,
      refillHours: r.hours,
      refillCooks: r.cooks,
      fuelMade: r.fuelMade,
      burstHours,
      fuelLost,
      fuelLostProgress: fuelLost * (2 ** (cookTier - 1) * bonusFactor) / fuelCost(cookTier),
      cookProgress,
      progressPerActiveHour: (node.progressGained + cookProgress) / (burstHours + r.hours),
      bucksAvg: r.bucksAvg,
      bucksFull: r.bucksFull,
      beatsRecord: burst.combo > best,
      ms: Math.round(performance.now() - t0),
    };
    console.error(rb.id, opt, JSON.stringify(out[opt]));
  }
  const row = { ...base, options: out };
  rows.push(row);
  console.log(JSON.stringify(row));
}
await Bun.write(
  new URL(`./measured-${options.join("+")}${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}.json`, import.meta.url),
  JSON.stringify(rows, null, 2)
);
