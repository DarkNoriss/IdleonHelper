// cook-pace (#329, map #323): which Cook tier, under the two-Burst stop, at
// the Game window's real pace? Throwaway research code, never merged.
//
//   bun research/cook-pace/cycle.ts <tiers,comma> [only-id-substrings,comma]
//   COOK_S=0.75      the Game window's own pace, s a Cook (soak 11 C1: 0.75)
//   FILL_GEN=4.3e9   scale the Save's fuel generation so the first fill's
//                    log-mean generation (ADR 0040) at Tier 35 is this, per s
//                    (soak 11: 3.99e9-4.72e9)
//   FUEL_CAP=4.45e10 the fuel cap (soak 11: 44.5B); unset: the Save's
//   REALIZED=4.33e18 the yardstick's Progress per hour (ADR 0038)
//   HORIZON_HOURS=1
//
// `research/burst-rhythm/cycle.ts`'s arranged held Cycles from the 9 complete
// recorded Boards (#324), every held Burst played Combo first and stopped by
// the shipped two-Burst stop (ADR 0048, `built`: on the Arrangement's
// forecast). The fill is paced by fuel as in `research/cook-tier-band`: a Cook
// takes the window's COOK_S, or longer when its fuel has not come; fuel
// accrues at the Board's generation through the Cycle's 64 s, the Burst and
// the fill, and stops at the cap. Scored by ADR 0038's yardstick.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board } from "../../src/shared/sushi/board";
import { comboGain, comboRecordTerm, HOLD_BUDGET, MAX_BURST_PLANS } from "../../src/shared/sushi/hold";
import { DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, type Objective, plan, type PlanNode, type PlanStep } from "../../src/shared/sushi/planner";
import { consolidation } from "../../src/shared/sushi/consolidation";
import { pickArrangement } from "../../src/shared/sushi/arrange";
import { burstStop, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { BONUS_HORIZON_HOURS, cookedFull, fillFuelGen, fuelCost, fuelGen, objectiveFor, parkedLayout, progressPerHour } from "../../src/shared/sushi/optimizer";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "../../src/parsers/sushi-station-formulas";

const tiers = (process.argv[2] ?? "34,35").split(",").map(Number);
const only = process.argv[3];
const RECORD = 35373;
const MAX_ROUNDS = 60;
const HORIZON_HOURS = Number(process.env.HORIZON_HOURS ?? 1);
const CYCLE_S = 64;
const MERGE_S = 0.82;
const COOK_S = Number(process.env.COOK_S ?? 0.75);
const FILL_GEN = Number(process.env.FILL_GEN ?? 4.3e9);
const FUEL_CAP = process.env.FUEL_CAP === undefined ? undefined : Number(process.env.FUEL_CAP);
const REALIZED = Number(process.env.REALIZED ?? 4.33e18);
const corpus = loadCorpus();

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const liftProgress = (steps: readonly { lifts: readonly { from: number }[] }[]) => steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0);
const asNode = (steps: readonly PlanStep[]): PlanNode => ({ board: steps.at(-1)!.prediction, context: steps.at(-1)!.context, steps, progressGained: 0, comboScore: 0, merges: 0 });

const rows: unknown[] = [];
for (const rb of corpus.recorded.filter(isComplete)) {
  if (only !== undefined && !only.split(",").some((o) => rb.id.includes(o))) continue;
  const ctx0 = defaultContext(rb.context.highestTierEver, { wind: true, comboMeter: true });
  const dir = join(corpus.sources.recordings!, rb.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const station = parseSushiStation(raw)!;
  const cycles = { now: answer.receivedAt, summaries: [] };
  const saveModel = fireModelFromSave(station, cycles);
  const { knowledge } = knowledgeRateFromSave(station, cycles);
  const bonus = Math.min(1, (upgradeQTY(SUSHI_UPGRADE.qualityFreshness, station.upgradeLevels) + (knowledgeBonusTotals(station.rawSushiData)[2] ?? 0)) / 100);
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const parkedStart = parkedLayout(start, saveModel).board;
  const fill35 = fillFuelGen(fuelGen(saveModel, parkedStart), fuelGen(saveModel, cookedFull(parkedStart, 35))) / 3600;
  const scale = FILL_GEN / fill35;
  const model = { ...saveModel, fuelGenBase: saveModel.fuelGenBase * scale, fuelCap: FUEL_CAP ?? saveModel.fuelCap };
  const best0 = rb.context.bestCombo ?? RECORD;
  const kWorth = knowledgeTerm(knowledge, REALIZED);
  const out: Record<string, unknown> = {};
  for (const cookTier of tiers) {
    const t0 = performance.now();
    const cost = fuelCost(cookTier);
    const genPerS = (b: Board) => fuelGen(model, b) / 3600;
    const draw = rng(12345);
    let board = start;
    let ctx = ctx0;
    let best = best0;
    let progress = 0;
    let knowledgeValue = 0;
    let seconds = 0;
    let fuel = model.fuelCap;
    let merges = 0;
    let cooks = 0;
    let fillSeconds = 0;
    let cappedSeconds = 0;
    const fillGens: number[] = [];
    const cycleSeconds: number[] = [];
    const combos: number[] = [];
    const lifts: number[] = [];
    const tops: number[] = [];
    const cut: number[] = [];
    const accrue = (dt: number, g: number) => {
      const room = model.fuelCap - fuel;
      if (g * dt >= room) cappedSeconds += dt - room / g;
      fuel = Math.min(model.fuelCap, fuel + g * dt);
      seconds += dt;
    };
    let rounds = 0;
    for (; rounds < MAX_ROUNDS && seconds < HORIZON_HOURS * 3600; rounds++) {
      const s0 = seconds;
      const objectiveAt = (comboSoFar: number) => (b: Board): Objective => {
        const pph = progressPerHour(model, b, cookTier);
        return objectiveFor("combo-record", { board: b, model, cookTier, fuel: 0, held: true }, [knowledgeTerm(knowledge, pph), comboRecordTerm(best, pph, comboSoFar)]);
      };
      let stopAt: number | null = null;
      if (rounds > 0) {
        const pick = pickArrangement(board, ctx, objectiveAt(0), HOLD_BUDGET).picked;
        board = pick.steps.at(-1)?.prediction ?? board;
        const s = burstStop({ ends: planEndsOf(pick.forecast, ctx), cookTier });
        if (s !== null && s.plans < s.of) {
          stopAt = s.plans;
          cut.push(s.of - s.plans);
        } else cut.push(0);
      }
      const gFull = genPerS(board);
      const steps: PlanStep[] = [];
      let combo = 0;
      let made = 0;
      let since: number | undefined;
      for (let n = 0; n < MAX_BURST_PLANS; n++) {
        if (stopAt !== null && n >= stopAt) break;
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
      }
      if (made === 0) break;
      const c = consolidation(board, ctx);
      const burstS = CYCLE_S + MERGE_S * (made + c.steps.length) + (DEFAULT_TIMING.stepMs / 1000) * (steps.length - made);
      const lp = liftProgress(steps);
      progress += lp;
      lifts.push(lp);
      tops.push(Math.max(0, ...steps.flatMap((s) => s.lifts.map((l) => l.to))));
      knowledgeValue += kWorth(asNode(steps));
      combos.push(combo);
      best = Math.max(best, combo);
      merges += made;
      if (c.steps.length > 0) {
        progress += liftProgress(c.steps);
        knowledgeValue += kWorth(asNode(c.steps));
        merges += c.steps.length;
        board = c.steps.at(-1)!.prediction;
        ctx = c.steps.at(-1)!.context;
      }
      board = parkedLayout(board, model).board;
      accrue(burstS, (gFull + genPerS(board)) / 2);
      fillGens.push(fillFuelGen(fuelGen(model, board), fuelGen(model, cookedFull(board, cookTier))) / 3600);
      const positions = [...board.positions];
      const cooked: { tier: number; position: number }[] = [];
      const f0 = seconds;
      for (;;) {
        const at = positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
        if (at < 0) break;
        const g = genPerS({ ...board, positions });
        const wait = fuel >= cost ? 0 : (cost - fuel) / g;
        accrue(Math.max(COOK_S, wait), g);
        fuel -= cost;
        const tier = cookTier + (draw() < bonus ? 1 : 0);
        positions[at] = { ...(positions[at] as Extract<Board["positions"][number], { kind: "slot" }>), sushi: tier };
        progress += 2 ** (tier - 1);
        cooked.push({ tier, position: at });
        cooks++;
      }
      fillSeconds += seconds - f0;
      board = { ...board, positions };
      if (cooked.length > 0) {
        knowledgeValue += kWorth({ board, context: ctx, steps: [{ prediction: board, creations: cooked } as unknown as PlanStep], progressGained: 0, comboScore: 0, merges: 0 });
      }
      cycleSeconds.push(seconds - s0);
    }
    const hours = seconds / 3600;
    const bestCombo = Math.max(0, ...combos);
    const recordValue = comboGain(best0, bestCombo) * REALIZED * BONUS_HORIZON_HOURS;
    const total = progress + knowledgeValue + recordValue;
    const sorted = [...fillGens].sort((a, b) => a - b);
    out[cookTier] = {
      rounds,
      merges,
      cooks,
      hours,
      progressPerHour: progress / hours,
      knowledgePerHour: knowledgeValue / hours,
      recordPerHour: recordValue / hours,
      totalPerHour: total / hours,
      progressPerCycle: progress / rounds,
      totalPerCycle: total / rounds,
      cycleSecondsMean: cycleSeconds.reduce((a, b) => a + b, 0) / cycleSeconds.length,
      fillSecondsMean: fillSeconds / rounds,
      fillSecondsPerCook: fillSeconds / Math.max(1, cooks),
      cooksPerCycle: cooks / rounds,
      cappedShare: cappedSeconds / seconds,
      fillGenMedian: sorted[Math.floor(sorted.length / 2)],
      bestCombo,
      lowBursts: tops.slice(2).filter((t) => t < 56).length,
      combos,
      lifts,
      tops,
      cut,
      scale,
      ms: Math.round(performance.now() - t0),
    };
    const o = out[cookTier] as Record<string, number>;
    console.error(rb.id.slice(11, 19), `T${cookTier}`, `cycles ${rounds} s/cycle ${o.cycleSecondsMean!.toFixed(0)} fill ${o.fillSecondsMean!.toFixed(0)}s ${o.fillSecondsPerCook!.toFixed(2)}s/Cook cooks ${o.cooksPerCycle!.toFixed(0)} P/h ${o.progressPerHour!.toExponential(2)} yard/h ${o.totalPerHour!.toExponential(2)} gen ${o.fillGenMedian!.toExponential(2)} capped ${(o.cappedShare! * 100).toFixed(0)}% low ${o.lowBursts} ms ${o.ms}`);
  }
  rows.push({ id: rb.id, options: out });
}
const tag = `${tiers.join("+")}-g${FILL_GEN}-w${COOK_S}${FUEL_CAP === undefined ? "" : `-cap${FUEL_CAP}`}${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}`;
await Bun.write(new URL(`./cycle-${tag}.json`, import.meta.url), JSON.stringify(rows, null, 2));
