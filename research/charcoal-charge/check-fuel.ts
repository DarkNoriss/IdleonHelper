// #333: does the fuel model's refill time match the real Cycle after the 19:53:38 Burst (85 Merges)?
// Real: the next Cycle (19:55:17) took 192 s with 101 Cooks of Tier 33 and 27 Merges, Bottleneck "none".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Board } from "../../src/shared/sushi/board";
import { loadCorpus } from "../burst-corpus/load";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { sushiSaveOf } from "../../src/bun/scripts/world7/sushi-station/board-reader";
import { fireModelFromSave } from "../../src/shared/sushi/knowledge-rate";
import { fuelCost, fuelGen, parkedLayout } from "../../src/shared/sushi/optimizer";
const corpus = loadCorpus();
for (const key of process.argv.slice(2)) {
  const rb = corpus.recorded.find((b) => b.id.includes(key))!;
  const dir = join(corpus.sources.recordings!, rb.recording);
  const rec = JSON.parse(readFileSync(join(dir, "recording.json"), "utf8"));
  const answer = rec.saves.find((s: { answer: unknown }) => s.answer !== null).answer;
  const raw = JSON.parse(readFileSync(join(dir, answer.file), "utf8"));
  const save = sushiSaveOf({ save: raw, lastUpdated: answer.lastUpdated, receivedAt: answer.receivedAt, fromCache: answer.fromCache })!;
  const model = fireModelFromSave(parseSushiStation(raw)!, { now: answer.receivedAt, summaries: [] });
  const after = rb.boardAfter ?? rb.steps.at(-1)?.after;
  if (!after) { console.log(key, "no board after"); continue; }
  for (const tier of [33, 34, 35]) {
    const parked = parkedLayout({ ...after, fires: [...save.fires] }, model).board;
    const positions = [...parked.positions];
    let t = 0, n = 0, fuel = model.fuelCap; // the Cycle starts with the fuel the cap held
    for (;;) {
      const at = positions.findIndex((p) => p.kind === "slot" && p.sushi === null);
      if (at < 0) break;
      const b: Board = { ...parked, positions };
      const need = Math.max(0, fuelCost(tier) - fuel);
      t += need / fuelGen(model, b);
      fuel = Math.max(0, fuel - fuelCost(tier));
      positions[at] = { ...(positions[at] as Extract<Board["positions"][number], { kind: "slot" }>), sushi: tier };
      n++;
    }
    console.log(key, "empty", n, "Tier", tier, "refill", Math.round(t * 3600), "s", "gen of the parked Board", Math.round(fuelGen(model, parked) / fuelCost(tier)), "Cooks/h");
  }
}
