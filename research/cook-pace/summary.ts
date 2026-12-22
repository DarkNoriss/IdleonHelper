// cook-pace (#329): per fuel level, each Tier's yardstick/h against Tier 34's
// on the Boards run at that fuel, by geo-mean. `bun research/cook-pace/summary.ts`
import { readdirSync, readFileSync } from "node:fs";

type Out = { rounds: number; hours: number; progressPerHour: number; knowledgePerHour: number; recordPerHour: number; totalPerHour: number; fillSecondsPerCook: number; cycleSecondsMean: number; fillGenMedian: number; lowBursts: number; bestCombo: number };
const dir = new URL(".", import.meta.url);
const byGen = new Map<string, Map<string, Record<string, Out>>>();
for (const f of readdirSync(dir).filter((f) => f.startsWith("cycle-") && f.endsWith(".json"))) {
  const gen = /-g(\d+)-/.exec(f)![1]!;
  const g = byGen.get(gen) ?? new Map();
  byGen.set(gen, g);
  for (const r of JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { id: string; options: Record<string, Out> }[]) {
    g.set(r.id.slice(11, 16), { ...g.get(r.id.slice(11, 16)), ...r.options });
  }
}
const geo = (xs: number[]) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);
for (const [gen, boards] of [...byGen].sort()) {
  const tiers = [...new Set([...boards.values()].flatMap((o) => Object.keys(o)))].sort();
  console.log(`\nFILL_GEN ${Number(gen).toExponential(1)} (${boards.size} Boards)`);
  console.log("| Tier | Boards | s a Cook | s a Cycle | Cycles/h | Progress/h | Knowledge/h | record/h | yardstick/h | yardstick vs 34 (geo) | without record vs 34 | wins vs 34 | fill gen |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const t of tiers) {
    const rows = [...boards].filter(([, o]) => o[t] !== undefined);
    const mean = (k: keyof Out) => rows.reduce((a, [, o]) => a + (o[t]![k] as number), 0) / rows.length;
    const paired = rows.filter(([, o]) => o["34"] !== undefined);
    const vs = paired.length ? geo(paired.map(([, o]) => o[t]!.totalPerHour / o["34"]!.totalPerHour)) : NaN;
    const vsNoRec = paired.length ? geo(paired.map(([, o]) => (o[t]!.totalPerHour - o[t]!.recordPerHour) / (o["34"]!.totalPerHour - o["34"]!.recordPerHour))) : NaN;
    const wins = paired.filter(([, o]) => o[t]!.totalPerHour > o["34"]!.totalPerHour).length;
    console.log(`| ${t} | ${rows.map(([b]) => b).join(" ")} | ${mean("fillSecondsPerCook").toFixed(2)} | ${mean("cycleSecondsMean").toFixed(0)} | ${(rows.reduce((a, [, o]) => a + o[t]!.rounds / o[t]!.hours, 0) / rows.length).toFixed(1)} | ${mean("progressPerHour").toExponential(2)} | ${mean("knowledgePerHour").toExponential(2)} | ${mean("recordPerHour").toExponential(2)} | ${mean("totalPerHour").toExponential(2)} | ${vs.toFixed(2)}x | ${vsNoRec.toFixed(2)}x | ${t === "34" ? "-" : `${wins}/${paired.length}`} | ${mean("fillGenMedian").toExponential(2)} |`);
  }
}
