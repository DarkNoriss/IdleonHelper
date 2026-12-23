// fuel-cap (#361, map #323): what the fuel lost at the cap costs, and what
// uses it best. Forked from `research/next-stop/cycle.ts`; throwaway research
// code, never merged.
//
//   bun research/fuel-cap/cycle.ts <kinds,comma> [only-id-substrings,comma]
//   kind = t<Cook tier>[-option...]
//     mid      Cook into freed Slots while a held Burst's Wind chains run
//              (a batched click is 60 ms; a Cook leaves a running chain alone
//              but ends the Combo), unless the Burst to its stop is forecast
//              to beat the best Combo
//     midall   the same in every Burst
//     hi       the bank at the Burst's end and at the fill's start is spent
//              one Tier up, then the bar wraps down (WRAP_S)
//     hi1      only the fill-start bank
//     nocap    no fuel cap: the bound on what the lost fuel is worth
//     cap<x>   the cap times x
//     again    today's loop: when the Cooks after a Burst fill the Board, the
//              next Burst plays at once, not arranged and with no stop
//     cut<n>   the stop n plans earlier
//   SEED, FILL_GEN (5.5e9 at Tier 35: fills at about soak 12's 4.0e9), FUEL_CAP (4.48e10), BEST0 (42772)
//
// Time model: soak 12's phases (14 Cycles): arrange 10.1 s; a drag 0.27 s +
// 80 ms a lift (0.28 s at 2 lifts, 1.07 at 10, 1.85 at 20); a plan 0.3 s; after
// the Burst about 1 s and the Cooks the fuel then holds at 0.09 s each (0.081 s live); park,
// shop and the next Cycle's start 23.2 s; the fill at 0.09 s a Cook or the
// fuel's pace. Fuel accrues at the Board's generation at every step.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultContext, type Board } from "../../src/shared/sushi/board";
import { comboGain, comboRecordTerm, HOLD_BUDGET, MAX_BURST_PLANS } from "../../src/shared/sushi/hold";
import { DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, type Objective, plan, type PlanNode, type PlanStep } from "../../src/shared/sushi/planner";
import { consolidation } from "../../src/shared/sushi/consolidation";
import { pickArrangement } from "../../src/shared/sushi/arrange";
import { burstStop, liftProgress as stepsLift, nextBurstProgress, type PlanEnd, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { arrangementOrder } from "../../src/shared/sushi/arrange";
import { cookedFull as holdCookedFull, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective } from "../../src/shared/sushi/planner";
import { planPark } from "../../src/shared/sushi/sort";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { BONUS_HORIZON_HOURS, cookedFull, fillFuelGen, fuelCost, fuelGen, objectiveFor, parkedLayout, progressPerHour } from "../../src/shared/sushi/optimizer";
import { drag } from "../../src/shared/sushi/rules";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "../../src/parsers/sushi-station-formulas";

const stops = (process.argv[2] ?? "t34").split(",");
const COOK_TIER = 0;
const ARRANGE_S = 10.1;
const DRAG_S = 0.27;
const LIFT_S = 0.08;
const PLAN_S = 0.3;
const POST_S = 1;
const REST_S = 23.2;
const CLICK_S = 0.06;
const WRAP_S = Number(process.env.WRAP_S ?? 3);
const BEST0 = Number(process.env.BEST0 ?? 42772);
const only = process.argv[3];
const RECORD = 35373;
const MAX_ROUNDS = 60;
const HORIZON_HOURS = Number(process.env.HORIZON_HOURS ?? 1);
const COOK_S = Number(process.env.COOK_S ?? 0.09);
const FILL_GEN = Number(process.env.FILL_GEN ?? 5.5e9);
const FUEL_CAP = Number(process.env.FUEL_CAP ?? 4.48e10);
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
  const baseModel = { ...saveModel, fuelGenBase: saveModel.fuelGenBase * scale, fuelCap: FUEL_CAP ?? saveModel.fuelCap };
  const best0 = BEST0;
  const kWorth = knowledgeTerm(knowledge, REALIZED);
  const out: Record<string, unknown> = {};
  for (const stopKind of stops) {
    const opts = stopKind.split("-");
    const cookTier = Number(opts[0]!.slice(1));
    const mid = opts.includes("mid") || opts.includes("midall");
    const midAll = opts.includes("midall");
    const hi = opts.includes("hi");
    const hi1 = opts.includes("hi1");
    const capX = Number(opts.find((o) => /^cap[\d.]+$/.test(o))?.slice(3) ?? 1);
    const again = opts.includes("again");
    let chained = false;
    let againBursts = 0;
    const cutX = Number(opts.find((o) => /^cut\d+$/.test(o))?.slice(3) ?? 0);
    const model = { ...baseModel, fuelCap: opts.includes("nocap") ? 1e15 : baseModel.fuelCap * capX };
    const t0 = performance.now();
    const cost = fuelCost(cookTier);
    const genPerS = (b: Board) => fuelGen(model, b) / 3600;
    const draw = rng(Number(process.env.SEED ?? 12345));
    let board = start;
    let ctx = ctx0;
    let best = best0;
    let progress = 0;
    let knowledgeValue = 0;
    let seconds = 0;
    let fuel = Math.min(model.fuelCap, 4.48e10);
    let lost = 0;
    let midCooks = 0;
    let hiCooks = 0;
    let midBursts = 0;
    let replans = 0;
    let merges = 0;
    let cooks = 0;
    let fillSeconds = 0;
    let cappedSeconds = 0;
    const fillGens: number[] = [];
    const cycleSeconds: number[] = [];
    const combos: number[] = [];
    const lifts: number[] = [];
    const tops: number[] = [];
    const stopMs: number[] = [];
    const playS: number[] = [];
    const plansPlayed: (number | null)[] = [];
    const forecastNext: (number | null)[] = [];
    const cut: number[] = [];
    const accrue = (dt: number, g: number) => {
      const room = model.fuelCap - fuel;
      if (g * dt >= room) {
        cappedSeconds += dt - room / g;
        lost += g * dt - room;
      }
      fuel = Math.min(model.fuelCap, fuel + g * dt);
      seconds += dt;
    };
    let rounds = 0;
    let fillCooks = 0;
    for (; rounds < MAX_ROUNDS && seconds < HORIZON_HOURS * 3600; rounds++) {
      const s0 = seconds;
      const objectiveAt = (comboSoFar: number) => (b: Board): Objective => {
        const pph = progressPerHour(model, b, cookTier);
        return objectiveFor("combo-record", { board: b, model, cookTier, fuel: 0, held: true }, [knowledgeTerm(knowledge, pph), comboRecordTerm(best, pph, comboSoFar)]);
      };
      let stopAt: number | null = null;
      let forecastCombo = 0;
      let mergesToStop: number | null = null;
      if (rounds > 0 && !chained) {
        const pick = pickArrangement(board, ctx, objectiveAt(0), HOLD_BUDGET).picked;
        const tS = performance.now();
        const ends = planEndsOf(pick.forecast, ctx);
        const s = burstStop({ ends, cookTier });
        board = pick.steps.at(-1)?.prediction ?? board;
        stopMs.push(performance.now() - tS);
        forecastNext.push(s === null ? null : s.picked.next);
        if (s !== null && s.plans - cutX < s.of) {
          stopAt = Math.max(1, s.plans - cutX);
          cut.push(s.of - stopAt);
        } else cut.push(0);
        const played = pick.forecast.steps.slice(0, pick.forecast.planEnds[(stopAt ?? pick.forecast.planEnds.length) - 1]);
        forecastCombo = played.reduce((n, x) => n + x.comboScore, 0);
        mergesToStop = stopAt === null ? null : played.filter((x) => x.kind === "merge").length;
        accrue(ARRANGE_S, genPerS(board));
      }
      const steps: PlanStep[] = [];
      let combo = 0;
      let running = 0;
      let made = 0;
      let since: number | undefined;
      let cookedNow: { tier: number; position: number }[] = [];
      const cook = (tierIn: number): boolean => {
        const at = board.positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
        if (at < 0 || fuel < fuelCost(tierIn)) return false;
        fuel -= fuelCost(tierIn);
        const tier = tierIn + (draw() < bonus ? 1 : 0);
        board = { ...board, positions: board.positions.map((p, i) => (i === at ? { ...(p as Extract<typeof p, { kind: "slot" }>), sushi: tier } : p)) };
        progress += 2 ** (tier - 1);
        cookedNow.push({ tier, position: at });
        cooks++;
        return true;
      };
      const bookCooks = () => {
        if (cookedNow.length > 0) knowledgeValue += kWorth({ board, context: ctx, steps: [{ prediction: board, creations: cookedNow } as unknown as PlanStep], progressGained: 0, comboScore: 0, merges: 0 });
        cookedNow = [];
      };
      const midNow = mid && (rounds > 0 || midAll) && (midAll || forecastCombo <= best);
      if (midNow) midBursts++;
      const playFrom = seconds;
      const midCook = (room: number) => {
        let k = 0;
        while (k < room && cook(cookTier)) k++;
        if (k > 0) running = 0;
        midCooks += k;
      };
      for (let n = 0; n < 2 * MAX_BURST_PLANS; n++) {
        if (midNow ? mergesToStop !== null && made >= mergesToStop : stopAt !== null && n >= stopAt) break;
        const r = plan(board, ctx, objectiveAt(running)(board), { ...DEFAULT_BUDGET, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
        if (r.kind !== "plan") break;
        if (!r.steps.some((s) => s.kind === "merge")) break;
        accrue(PLAN_S, genPerS(board));
        if (midNow) midCook(Math.floor(PLAN_S / CLICK_S));
        let before: Board | null = null;
        const done: PlanStep[] = [];
        for (const st of r.steps) {
          const planned: Board | null = before;
          before = st.prediction;
          if (midNow) {
            // The step on the Board the Cooks changed: its two ends must be as planned.
            const f = board.positions[st.from];
            const t = board.positions[st.to];
            const fs = f?.kind === "slot" ? f.sushi : undefined;
            const ts = t?.kind === "slot" ? t.sushi : undefined;
            if (st.kind === "move" && ts !== null) continue; // a Cook filled the Path hole
            if (planned !== null) {
              const pf = planned.positions[st.from];
              if (pf?.kind === "slot" && pf.sushi !== fs) { replans++; break; }
            }
            if (st.kind === "merge" && fs !== ts) { replans++; break; }
            const d = drag(board, ctx, st.from, st.to);
            if (d.kind === "refused" || d.kind !== st.kind) { replans++; break; }
            board = d.board;
            ctx = d.context;
            const step = { ...st, lifts: d.lifts, comboScore: d.comboScore, creations: d.creations, prediction: d.board, context: d.context } as PlanStep;
            done.push(step);
          } else {
            board = st.prediction;
            ctx = st.context;
            done.push(st);
          }
          const last = done.at(-1)!;
          running += last.comboScore;
          combo = Math.max(combo, running);
          accrue(DRAG_S + LIFT_S * last.lifts.length, genPerS(board));
          if (last.kind === "merge") {
            made++;
            if (midNow) midCook(Math.floor((LIFT_S * last.lifts.length) / CLICK_S));
          }
        }
        steps.push(...done);
        since = msSinceMergeAfter(DEFAULT_BUDGET.timing ?? DEFAULT_TIMING, r.steps) ?? 0;
        if (midNow && done.length === 0) since = undefined;
      }
      if (made === 0) break;
      playS.push(seconds - playFrom);
      bookCooks();
      const c = consolidation(board, ctx);
      const lp = liftProgress(steps);
      plansPlayed.push(stopAt);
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
      accrue(POST_S + 0.5 * c.steps.length, genPerS(board));
      // The Cooks the fuel then holds, with no wait.
      while (cook(hi ? cookTier + 1 : cookTier)) {
        if (hi) hiCooks++;
        accrue(COOK_S, genPerS(board));
      }
      chained = again && !chained && !board.positions.some((p) => p.kind === "slot" && p.sushi === null);
      if (chained) {
        againBursts++;
        bookCooks();
        cycleSeconds.push(seconds - s0);
        continue;
      }
      board = parkedLayout(board, model).board;
      accrue(REST_S, genPerS(board));
      fillGens.push(fillFuelGen(fuelGen(model, board), fuelGen(model, holdCookedFull(board, cookTier))) / 3600);
      const f0 = seconds;
      const c0 = cooks;
      if (hi || hi1) {
        while (cook(cookTier + 1)) {
          hiCooks++;
          accrue(COOK_S, genPerS(board));
        }
        accrue(WRAP_S, genPerS(board));
      }
      while (board.positions.some((p) => p.kind === "slot" && p.sushi === null)) {
        const g = genPerS(board);
        accrue(Math.max(COOK_S, fuel >= cost ? 0 : (cost - fuel) / g + 1e-6), g);
        if (!cook(cookTier)) throw new Error(`no Cook at ${fuel} of ${cost}`);
      }
      fillCooks += cooks - c0;
      bookCooks();
      fillSeconds += seconds - f0;
      cycleSeconds.push(seconds - s0);
    }
    const hours = seconds / 3600;
    const bestCombo = Math.max(0, ...combos);
    const recordValue = comboGain(best0, bestCombo) * REALIZED * BONUS_HORIZON_HOURS;
    const total = progress + knowledgeValue + recordValue;
    const sorted = [...fillGens].sort((a, b) => a - b);
    out[stopKind] = {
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
      fillSecondsPerCook: fillSeconds / Math.max(1, fillCooks),
      lostPerCycle: lost / rounds,
      midCooksPerCycle: midCooks / rounds,
      hiCooksPerCycle: hiCooks / rounds,
      midBursts,
      againBursts,
      replans,
      fillCooksPerCycle: fillCooks / rounds,
      playSMean: playS.reduce((a, b) => a + b, 0) / playS.length,
      cooksPerCycle: cooks / rounds,
      cappedShare: cappedSeconds / seconds,
      fillGenMedian: sorted[Math.floor(sorted.length / 2)],
      bestCombo,
      lowBursts: tops.slice(2).filter((t) => t < 56).length,
      combos,
      lifts,
      tops,
      cut,
      stopMs,
      playS,
      plansPlayed,
      forecastNext,
      scale,
      ms: Math.round(performance.now() - t0),
    };
    const o = out[stopKind] as Record<string, number>;
    console.error(rb.id.slice(11, 19), stopKind, `stop ms/cycle ${(stopMs.reduce((a, b) => a + b, 0) / Math.max(1, stopMs.length)).toFixed(0)}`, `cycles ${rounds} s/cycle ${o.cycleSecondsMean!.toFixed(0)} fill ${o.fillSecondsMean!.toFixed(0)}s ${o.fillSecondsPerCook!.toFixed(2)}s/Cook cooks ${o.cooksPerCycle!.toFixed(0)} P/h ${o.progressPerHour!.toExponential(2)} yard/h ${o.totalPerHour!.toExponential(2)} gen ${o.fillGenMedian!.toExponential(2)} capped ${(o.cappedShare! * 100).toFixed(0)}% lost/cycle ${o.lostPerCycle!.toExponential(1)} mid ${o.midCooksPerCycle!.toFixed(0)} (${midBursts} Bursts, ${replans} replans) hi ${o.hiCooksPerCycle!.toFixed(1)} play ${o.playSMean!.toFixed(0)}s combo ${(combos.reduce((a, b) => a + b, 0) / combos.length).toFixed(0)}/${bestCombo} noRec ${((total - recordValue) / hours).toExponential(3)} low ${o.lowBursts} ms ${o.ms}`);
  }
  rows.push({ id: rb.id, options: out });
}
const tag = `${stops.join("+")}${process.env.SEED ? `-seed${process.env.SEED}` : ""}${process.env.FILL_GEN ? `-g${FILL_GEN}` : ""}${`-w${COOK_S}`}${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}`;
await Bun.write(new URL(`./cycle-${tag}.json`, import.meta.url), JSON.stringify(rows, null, 2));
