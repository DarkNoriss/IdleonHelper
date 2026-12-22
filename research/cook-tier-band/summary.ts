// #348: sums cycle.ts's per-Board lines (stderr) per Cook tier, by ADR 0038's
// yardstick, against Tier 34.
//   bun research/cook-tier-band/summary.ts g28-*.txt
import { readFileSync } from "node:fs";

const by = new Map<string, Map<string, Record<string, number>>>();
for (const f of process.argv.slice(2)) {
  for (const l of readFileSync(f, "utf8").trim().split("\n")) {
    if (!l.trim()) continue;
    const [id, tier, ...j] = l.split(" ");
    const m = by.get(tier!) ?? new Map();
    m.set(id!, JSON.parse(j.join(" ")));
    by.set(tier!, m);
  }
}
const tiers = [...by.keys()].sort();
const base = by.has("T34") ? "T34" : tiers[0]!;
const ids = [...by.get(base)!.keys()].filter((id) => tiers.every((t) => by.get(t)!.has(id)));
console.log(`Boards every Tier has: ${ids.length} (${ids.join(", ")}); ratios against ${base}`);
console.log("Tier | Cycles/h | s a Cycle | s a Cook in the fill | fuel wait share | Progress/h | Knowledge/h | record/h | yardstick/h | geo-mean | wins/ties/losses | geo-mean without the record | Progress/h geo-mean | mean Combo | Bursts past 26k | fill gen /s");
for (const t of tiers) {
  const rs = ids.map((id) => by.get(t)!.get(id)!);
  const mean = (f: (x: Record<string, number>) => number) => rs.reduce((n, x) => n + f(x), 0) / rs.length;
  const ratios = ids.map((id) => by.get(t)!.get(id)!.totalPerHour! / by.get(base)!.get(id)!.totalPerHour!);
  const geo = Math.exp(ratios.reduce((n, r) => n + Math.log(r), 0) / ratios.length);
  const geoOf = (f: (x: Record<string, number>) => number) =>
    Math.exp(ids.reduce((n, id) => n + Math.log(f(by.get(t)!.get(id)!) / f(by.get(base)!.get(id)!)), 0) / ids.length);
  const noRecord = geoOf((x) => x.progressPerHour! + x.knowledgePerHour!);
  const prog = geoOf((x) => x.progressPerHour!);
  const combos = rs.flatMap((x) => x.combos as unknown as number[]);
  const gens = rs.flatMap((x) => x.fillGenRange as unknown as number[]);
  console.log(
    [
      t,
      mean((x) => x.rounds! / x.hours!).toFixed(1),
      Math.round(mean((x) => x.cycleSecondsMean!)),
      mean((x) => x.fillSecondsPerCook!).toFixed(2),
      `${(mean((x) => x.fuelWaitShare!) * 100).toFixed(0)} %`,
      mean((x) => x.progressPerHour!).toExponential(2),
      mean((x) => x.knowledgePerHour!).toExponential(2),
      mean((x) => x.recordPerHour!).toExponential(2),
      mean((x) => x.totalPerHour!).toExponential(2),
      `${geo.toFixed(2)}x`,
      `${ratios.filter((r) => r > 1.02).length}/${ratios.filter((r) => r >= 0.98 && r <= 1.02).length}/${ratios.filter((r) => r < 0.98).length}`,
      `${noRecord.toFixed(2)}x`,
      `${prog.toFixed(2)}x`,
      Math.round(combos.reduce((a, b) => a + b, 0) / combos.length),
      `${combos.filter((c) => c > 26000).length} of ${combos.length}`,
      `${Math.min(...gens).toExponential(2)}-${Math.max(...gens).toExponential(2)}`,
    ].join(" | ")
  );
}
console.log("\nper Board: yardstick/h by Tier");
for (const id of ids) console.log(id, tiers.map((t) => `${t} ${by.get(t)!.get(id)!.totalPerHour!.toExponential(2)}`).join(" | "));
