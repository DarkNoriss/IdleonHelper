// #330 (map #323): one held Burst per recorded Board (#324) under Priority Auto
// with the Bonus horizon scaled at the fuel-only Progress/h main uses
// (`progressPerHour`) against the station's realized Progress/h (Cycle
// summaries of 2026-12-21 12:00-19:20 UTC: 4.33e18/h). Throwaway, never merged.
//
//   bun research/unreached-yardstick/burst.ts [best=35373] [realized=4.33e18]

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { type Board, defaultContext } from "../../src/shared/sushi/board";
import { comboGain, comboRecordTerm, MAX_BURST_PLANS } from "../../src/shared/sushi/hold";
import { DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, plan, type PlanStep } from "../../src/shared/sushi/planner";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { knowledgeTerm } from "../../src/shared/sushi/knowledge";
import { objectiveFor, progressPerHour, BONUS_HORIZON_HOURS } from "../../src/shared/sushi/optimizer";

const best = Number(process.argv[2] ?? 35373);
const REALIZED = Number(process.argv[3] ?? 4.33e18);
const corpus = loadCorpus();
const out: unknown[] = [];
for (const rb of corpus.recorded.filter(isComplete)) {
  const cookTier = rb.context.cookTier ?? rb.session?.cookTier ?? 35;
  const ctx = defaultContext(rb.context.highestTierEver, { wind: true, comboMeter: true });
  const dir = join(corpus.sources.recordings!, rb.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const station = parseSushiStation(raw)!;
  const cycles = { now: answer.receivedAt, summaries: [] };
  const model = fireModelFromSave(station, cycles);
  const { knowledge } = knowledgeRateFromSave(station, cycles);
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const row: Record<string, unknown> = { id: rb.id };
  for (const opt of ["fuel", "realized"] as const) {
    const t0 = performance.now();
    const steps: PlanStep[] = [];
    let at = start;
    let c = ctx;
    let combo = 0;
    let merges = 0;
    let since: number | undefined;
    for (let n = 0; n < MAX_BURST_PLANS; n++) {
      const pph = opt === "fuel" ? progressPerHour(model, at, cookTier) : REALIZED;
      const o = objectiveFor("auto", { board: at, model, cookTier, fuel: 0, held: true }, [
        knowledgeTerm(knowledge, pph),
        comboRecordTerm(best, pph, combo),
      ]);
      const r = plan(at, c, o, { ...DEFAULT_BUDGET, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
      if (r.kind !== "plan") break;
      const made = r.steps.filter((s) => s.kind === "merge").length;
      if (made === 0) break;
      steps.push(...r.steps);
      combo += r.comboScore;
      merges += made;
      at = r.steps.at(-1)!.prediction;
      c = r.steps.at(-1)!.context;
      since = msSinceMergeAfter(DEFAULT_BUDGET.timing ?? DEFAULT_TIMING, r.steps) ?? 0;
    }
    const liftProgress = steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0);
    const lifts = steps.reduce((n, s) => n + s.lifts.length, 0);
    const cookLeft = at.positions.filter((p) => p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= cookTier + 1).length;
    const kn = knowledgeTerm(knowledge, 1)({ board: at, context: c, steps, progressGained: 0, comboScore: combo, merges });
    row[opt] = {
      combo, merges, lifts, liftProgress, cookLeft,
      recordGainLn: comboGain(best, combo),
      knowledgeLn: kn / BONUS_HORIZON_HOURS,
      ms: Math.round(performance.now() - t0),
    };
  }
  out.push(row);
  console.log(JSON.stringify(row));
}
await Bun.write(new URL(`./burst-best${best}.json`, import.meta.url), JSON.stringify(out, null, 2));
