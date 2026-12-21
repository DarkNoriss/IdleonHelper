// #327 (map #323): why the Combo a held Burst reaches falls so far from its plan.
// Throwaway research code on `research/combo-gap`, never merged.
//
//   bun research/combo-gap/measure.ts [only-id-substring]
//
// Per recorded Burst of the corpus (#324):
// - the Merges as read, their times (Frame files), the gaps between them and
//   the Combos those gaps cut (window 6000 ms as the code has it, 5600 ms as #207 measured);
// - what the Merges were: their Tier, Cook band (<= cookTier+1) or above,
//   above the Tier limit (no Wind chain), and the lifts they made;
// - whole-Burst forecasts with today's planner, `planBurst` as the hold runs it:
//   Combo first (`comboObjective`, the yardstick of `plannedCombo`) and
//   Priority Auto's Progress (approximated: Progress + each Merge's freed Slot
//   worth one Cook; the Knowledge term and the Charcoal term left out), on the
//   Board before the Arrangement and on the Board of the first Merge.

import { defaultContext, type Board, tierLimit } from "../../src/shared/sushi/board";
import { HOLD_BUDGET, planBurst } from "../../src/shared/sushi/hold";
import {
  type Budget,
  comboObjective,
  DEFAULT_BUDGET,
  progressObjective,
  sushiProgress,
} from "../../src/shared/sushi/planner";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave } from "../../src/shared/sushi/knowledge-rate";
import { objectiveOnBoard } from "../../src/shared/sushi/planning";
import { fuelCost } from "../../src/shared/sushi/optimizer";

const only = process.argv[2];
const corpus = loadCorpus();

const tierAt = (b: Board | null, at: number): number | null => {
  const p = b?.positions[at];
  return p?.kind === "slot" && typeof p.sushi === "number" ? p.sushi : null;
};

const combos = (times: { at: number; score: number }[], windowMs: number) => {
  const out: number[] = [];
  let cur = 0;
  let last: number | null = null;
  for (const m of times) {
    if (last !== null && m.at - last >= windowMs) {
      out.push(cur);
      cur = 0;
    }
    cur += m.score;
    last = m.at;
  }
  if (last !== null) out.push(cur);
  return out;
};

type Live = { objective: (b?: Board) => import("../../src/shared/sushi/planner").Objective };
const forecast = (board: Board, ctx: ReturnType<typeof defaultContext>, kind: "combo" | "auto" | Live, budget: Budget, cookTier: number) => {
  const t0 = performance.now();
  const f = planBurst(
    board,
    ctx,
    (at) =>
      kind === "combo"
        ? comboObjective()
        : kind === "auto"
          ? progressObjective({ slotWorth: sushiProgress(cookTier) })
          : kind.objective(at),
    budget
  );
  const lifts = f.steps.reduce((n, s) => n + (s.kind === "merge" ? (s as { lifts?: unknown[] }).lifts?.length ?? 0 : 0), 0);
  return { combo: f.comboScore, merges: f.merges, lifts, ms: Math.round(performance.now() - t0) };
};

const rows: unknown[] = [];
for (const b of corpus.recorded) {
  if (only !== undefined && !b.id.includes(only)) continue;
  const cookTier = b.context.cookTier ?? b.session?.cookTier ?? 35;
  const ctx = defaultContext(b.context.highestTierEver, { wind: true, comboMeter: true });
  const limit = tierLimit(ctx);
  const merges = b.steps.filter((s) => s.read?.kind === "merge");
  const times = merges.map((s) => ({ at: s.lookBeforeAt ?? NaN, score: s.read!.comboScore }));
  const gaps = times.slice(1).map((m, i) => m.at - times[i]!.at);
  const mergeInfo = merges.map((s) => {
    const tier = tierAt(s.before, s.from) ?? tierAt(s.before, s.to) ?? -1;
    return { tier, lifts: s.read!.lifts.length, score: s.read!.comboScore };
  });
  const band = (t: number) => (t <= cookTier + 1 ? "cook" : t > limit ? "aboveLimit" : "mid");
  const byBand: Record<string, { merges: number; lifts: number; score: number }> = {};
  for (const m of mergeInfo) {
    const k = band(m.tier);
    byBand[k] ??= { merges: 0, lifts: 0, score: 0 };
    byBand[k]!.merges++;
    byBand[k]!.lifts += m.lifts;
    byBand[k]!.score += m.score;
  }
  const liftTiers: Record<string, number> = {};
  for (const s of merges)
    for (const l of s.read!.lifts) {
      const k = band(l.from);
      liftTiers[k] = (liftTiers[k] ?? 0) + 1;
    }
  const notTaken = b.steps.filter((s) => s.read?.kind === "not taken").length;
  const notPredicted = b.steps.filter((s) => s.asPredicted === false && !s.batched).length;
  // The Save of the Recording: Fires (the corpus keeps none) and the station.
  const dir = join(corpus.sources.recordings!, b.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const station = parseSushiStation(raw)!;
  const cycles = { now: answer.receivedAt, summaries: [] };
  const model = fireModelFromSave(station, cycles);
  const withFires = (x: Board): Board => ({ ...x, fires: [...save.fires] });
  const start = withFires(b.boardAtFirstMerge ?? b.boardBefore);
  const before = withFires(b.boardBefore);
  const live = (fuel: number): Live => ({
    objective: objectiveOnBoard({
      kind: "priority",
      priority: "auto",
      board: start,
      model,
      cookTier,
      fuel,
      knowledge: { station, cycles },
      comboRecord: { best: b.context.bestCombo ?? 35373, comboSoFar: 0 },
    }),
  });
  const row = {
    id: b.id,
    complete: isComplete(b),
    cookTier,
    fires: save.fires.join(""),
    saveFuel: save.stats[0],
    cookCost: fuelCost(cookTier),
    tierLimit: limit,
    arrangement: b.session?.arrangement ?? null,
    swaps: b.arrangement?.swaps.length ?? 0,
    arrangeMisses: b.arrangement?.differs.length ?? 0,
    redone: b.arrangement?.redone ?? 0,
    plannedCombo: b.session?.plannedCombo ?? null,
    cycleCombo: b.session?.cycleCombo ?? null,
    readComboSum: b.totals.readComboSum,
    merges: merges.length,
    lifts: b.totals.readLifts,
    notTaken,
    notPredicted,
    maxGapMs: gaps.length ? Math.round(Math.max(...gaps)) : null,
    gapsOver5600: gaps.filter((g) => g >= 5600).length,
    combos6000: combos(times, 6000),
    combos5600: combos(times, 5600),
    byBand,
    liftTiers,
    mergeTiers: mergeInfo.map((m) => `${m.tier}:${m.lifts}`).join(" "),
    fc: {
      liveFuel0: forecast(start, ctx, live(0), DEFAULT_BUDGET, cookTier),
      liveFuel20Cooks: forecast(start, ctx, live(20 * fuelCost(cookTier)), DEFAULT_BUDGET, cookTier),
      comboBefore: forecast(before, ctx, "combo", HOLD_BUDGET, cookTier),
      comboStart: forecast(start, ctx, "combo", HOLD_BUDGET, cookTier),
      autoStartHold: forecast(start, ctx, "auto", HOLD_BUDGET, cookTier),
      autoStartLive: forecast(start, ctx, "auto", DEFAULT_BUDGET, cookTier),
      comboStartLive: forecast(start, ctx, "combo", DEFAULT_BUDGET, cookTier),
    },
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
await Bun.write(new URL("./measured.json", import.meta.url), JSON.stringify(rows, null, 2));
