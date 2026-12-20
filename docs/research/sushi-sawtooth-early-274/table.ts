/** #274: one table of every run in runs/, each against "hold, Cook c*-4" (policy 6) on its shape. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dir, "runs");
const rows = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => {
    try {
      return [JSON.parse(readFileSync(join(dir, f), "utf8"))];
    } catch {
      return [];
    }
  });
const base = new Map(rows.filter((r) => r.index === 6).map((r) => [r.shape, r.perFuelMedian]));
const n = (x: number) => (Math.abs(x) >= 1e4 ? x.toExponential(1) : x.toFixed(2));
console.log("| shape | policy | Progress / fuel | x policy 6 | highest at 24 h | Merges / Burst | lifts / Merge | arrange drags / Burst | consolidate Merges / Burst | picks (as is, desc, saw) |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
rows
  .sort((a, b) => a.shape.localeCompare(b.shape) || a.index - b.index)
  .forEach((r) => {
    const picks = r.picks?.some((p: number[]) => p.length)
      ? [0, 1, 2].map((i) => r.picks.reduce((s: number, p: number[]) => s + (p[i] ?? 0), 0)).join("/")
      : "";
    console.log(
      `| ${r.shape} | ${r.policy} | ${n(r.perFuelMedian)} | ${(r.perFuelMedian / (base.get(r.shape) ?? NaN)).toFixed(2)}x | ${r.highestEnd} | ${r.heldMergesPerBurst.toFixed(1)} | ${r.heldLiftsPerMerge.toFixed(2)} | ${r.arrangeDragsPerBurst.toFixed(1)} | ${(r.consolidateMergesPerBurst ?? 0).toFixed(1)} | ${picks} |`
    );
  });
