// Prints the write-up's table from runs/*.json. Run: bun docs/research/sushi-arrange-burst-271/table.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dir, "runs");
const runs = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => readFileSync(join(dir, f), "utf8").trim())
  .filter((s) => s.length > 0)
  .map((s) => JSON.parse(s));
const order = ["sample", "late", "early"];
runs.sort((a, b) => order.indexOf(a.shape) - order.indexOf(b.shape) || a.index - b.index);
const f = (x: number) => (x >= 1e4 ? x.toExponential(1) : x < 10 ? x.toFixed(2) : x.toFixed(1));
console.log("| shape | policy | Progress / fuel | seeds | held lifts / Merge | Merges / Burst | Combo / Burst | arrange drags / Burst | drags / h | log2 high-lift / h |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
for (const r of runs) {
  console.log(
    `| ${r.shape} | ${r.policy} | ${f(r.perFuelMedian)} | ${r.perFuelSeeds.map(f).join(" ")} | ${r.heldLiftsPerMerge.toFixed(2)} | ${r.heldMergesPerBurst.toFixed(0)} | ${Math.round(r.heldComboPerBurst)} | ${r.arrangeDragsPerBurst.toFixed(0)} | ${Math.round(r.dragsPerHour)} | ${r.log2HighLiftProgressPerHour.toFixed(1)} |`
  );
}
