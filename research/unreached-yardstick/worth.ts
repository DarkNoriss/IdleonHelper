// #330 (map #323): what yardstick says an unlifted sushi costs nothing?
// Throwaway research code on `research/unreached-yardstick`, never merged.
//
//   bun research/unreached-yardstick/worth.ts [only-id-substring]
//
// On each complete recorded held Burst (#324), with the Save of its Recording
// and Priority Auto's objective as main builds it for a held Burst (ADR 0035):
//   1. what one Wind lift of a sushi of each Tier is worth in that objective,
//      term by term: Progress (2^(T-1)), Knowledge (EXP x worth of T+1 at
//      Progress/h x Bonus horizon), and the Combo (T+1 points) at the record
//      margin, i.e. when the Burst is already past the best Combo; under it the
//      Combo term is 0 by the Priority's own rule (ADR 0013);
//   2. the whole Burst as main plays it (`planBurst`, DEFAULT_BUDGET) from the
//      Board of its first Merge: its Combo against the record, and the sushi
//      it left at or under the Tier limit (Unreached, approx.) by Tier band,
//      with what lifting each would have added under the three yardsticks:
//        - Progress only (ADR 0032's),
//        - the Priority's objective (Progress + Knowledge + Combo past the record),
//        - Combo as if past the record (an upper bound on the Combo's claim).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isComplete, loadCorpus } from "../burst-corpus/load";
import { type Board, defaultContext, tierLimit } from "../../src/shared/sushi/board";
import { comboGain, MAX_BURST_PLANS } from "../../src/shared/sushi/hold";
import { DEFAULT_BUDGET, DEFAULT_TIMING, msSinceMergeAfter, plan, type PlanStep } from "../../src/shared/sushi/planner";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave, knowledgeRateFromSave } from "../../src/shared/sushi/knowledge-rate";
import { objectiveOnBoard } from "../../src/shared/sushi/planning";
import { progressPerHour, BONUS_HORIZON_HOURS } from "../../src/shared/sushi/optimizer";

const only = process.argv[2] && process.argv[2] !== "all" ? process.argv[2] : undefined;
const RECORD = 35373;
const corpus = loadCorpus();

const bands = (cook: number, limit: number) => [
  { name: `Cook band T${cook}-${cook + 1}`, lo: 1, hi: cook + 1 },
  { name: `T${cook + 2}-45`, lo: cook + 2, hi: 45 },
  { name: "T46-55", lo: 46, hi: 55 },
  { name: `T56-${limit}`, lo: 56, hi: limit },
];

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
  const start: Board = { ...(rb.boardAtFirstMerge ?? rb.boardBefore), fires: [...save.fires] };
  const best = rb.context.bestCombo ?? RECORD;
  const pph = progressPerHour(model, start, cookTier);
  const scale = pph * BONUS_HORIZON_HOURS;
  const exp = knowledge.expPerCreation(false);
  const expLi = knowledge.expPerCreation(true);

  // 1. One lift of a sushi of Tier T, term by term.
  const marginal = comboGain(best, best + 1) * scale; // one Combo point past the record
  const unit = (t: number) => ({
    progress: 2 ** (t - 1),
    knowledge: exp * knowledge.worth(t + 1) * scale,
    knowledgeLithium: expLi * knowledge.worth(t + 1) * scale,
    comboPastRecord: (t + 1) * marginal,
  });
  const units: Record<number, ReturnType<typeof unit>> = {};
  for (const t of [cookTier, cookTier + 1, 40, 45, 50, 55, 60, limit]) units[t] = unit(t);

  // 2. The Burst main plays, and what it left.
  const t0 = performance.now();
  // planBurst with the running Combo in each plan's objective, as live (auto.ts).
  const timing = DEFAULT_BUDGET.timing ?? DEFAULT_TIMING;
  const steps: PlanStep[] = [];
  let at = start;
  let c = ctx;
  let combo = 0;
  let merges = 0;
  let since: number | undefined;
  for (let n = 0; n < MAX_BURST_PLANS; n++) {
    const o = objectiveOnBoard({
      kind: "priority",
      priority: "auto",
      board: at,
      model,
      cookTier,
      fuel: 0,
      held: true,
      knowledge: { station, cycles },
      comboRecord: { best, comboSoFar: combo },
    })();
    const r = plan(at, c, o, { ...DEFAULT_BUDGET, ...(since === undefined ? {} : { msSinceLastMerge: since }) });
    if (r.kind !== "plan") break;
    const made = r.steps.filter((s) => s.kind === "merge").length;
    if (made === 0) break;
    steps.push(...r.steps);
    combo += r.comboScore;
    merges += made;
    at = r.steps.at(-1)!.prediction;
    c = r.steps.at(-1)!.context;
    since = msSinceMergeAfter(timing, r.steps) ?? 0;
  }
  const burst = { steps, comboScore: combo, merges, board: at };
  const ms = Math.round(performance.now() - t0);
  const pastRecord = burst.comboScore > best;
  const left = bands(cookTier, limit).map((band) => {
    let n = 0;
    let progress = 0;
    let know = 0;
    let comboIfPast = 0;
    for (const p of burst.board.positions) {
      if (p.kind !== "slot" || typeof p.sushi !== "number") continue;
      const t = p.sushi;
      if (t < band.lo || t > band.hi) continue;
      n++;
      progress += 2 ** (t - 1);
      know += exp * knowledge.worth(t + 1) * scale;
      comboIfPast += (t + 1) * marginal;
    }
    return { band: band.name, n, progress, knowledge: know, comboIfPast };
  });
  const sum = (k: "progress" | "knowledge" | "comboIfPast") => left.reduce((s, b) => s + b[k], 0);
  // The Burst's own gain under the objective's terms, for shares.
  const liftProgress = burst.steps.reduce((n, s) => n + s.lifts.reduce((m, l) => m + 2 ** (l.from - 1), 0), 0);
  const row = {
    id: rb.id,
    cookTier,
    limit,
    best,
    pph,
    scale,
    marginalComboPoint: marginal,
    units,
    burst: { combo: burst.comboScore, merges: burst.merges, pastRecord, liftProgress, ms },
    recordGain: comboGain(best, burst.comboScore) * scale,
    left,
    leftShare: {
      progressOfBurst: sum("progress") / liftProgress,
      knowledgeOfBurst: sum("knowledge") / liftProgress,
      comboIfPastOfBurst: sum("comboIfPast") / liftProgress,
    },
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
await Bun.write(new URL(`./worth${only ? "-" + only.replace(/[^0-9A-Za-z-]/g, "") : ""}.json`, import.meta.url), JSON.stringify(rows, null, 2));
