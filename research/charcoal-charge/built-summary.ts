// #335: the hour of arranged held Cycles, today against no charge and the built code.
//   bun research/charcoal-charge/built-summary.ts
import { readFileSync } from "node:fs";

const RECORD = 35373;
const load = (o: string) =>
  JSON.parse(readFileSync(new URL(`./cycle-arranged-actions0.82-${o}.json`, import.meta.url), "utf8")) as {
    id: string;
    options: Record<string, Record<string, number> & { combos: number[] }>;
  }[];
const live = new Map(load("live").map((r) => [r.id, r.options.live!]));
const mult = (c: number) => 1 + Math.max(c, RECORD) ** 0.3;
console.log("option | Cycles | Merges | Progress/h | geo-mean vs today | mean Combo of a Cycle | best Combo (mean) | past the record | bucks multi | Cook-band left per Burst | under Tier limit left per Burst");
for (const o of ["live", "nocharge", "built"]) {
  const rs = load(o).map((r) => ({ id: r.id, x: r.options[o]! }));
  const s = (k: string) => rs.reduce((n, r) => n + (r.x[k] as number), 0);
  const geo = Math.exp(rs.reduce((n, r) => n + Math.log(r.x.progressPerHour! / live.get(r.id)!.progressPerHour!), 0) / rs.length);
  const combos = rs.flatMap((r) => r.x.combos);
  const best = rs.map((r) => r.x.bestCombo!);
  const perBurst = (k: string) => rs.reduce((n, r) => n + r.x[k]! * r.x.rounds!, 0) / s("rounds");
  console.log(
    [
      o,
      s("rounds"),
      s("merges"),
      (s("progress") / s("hours")).toExponential(2),
      `${geo.toFixed(2)}x`,
      Math.round(combos.reduce((a, b) => a + b, 0) / combos.length),
      Math.round(best.reduce((a, b) => a + b, 0) / best.length),
      `${best.filter((c) => c > RECORD).length} of ${rs.length}`,
      (best.reduce((n, c) => n + mult(c) / mult(RECORD), 0) / best.length).toFixed(3),
      perBurst("cookBandLeftPerBurst").toFixed(1),
      perBurst("underLimitLeftPerBurst").toFixed(1),
    ].join(" | ")
  );
}
console.log("\nper Board: built vs today, built = no charge?");
const nc = new Map(load("nocharge").map((r) => [r.id, r.options.nocharge!]));
for (const r of load("built")) {
  const x = r.options.built!;
  console.log(r.id.slice(11, 19), `${(x.progressPerHour! / live.get(r.id)!.progressPerHour!).toFixed(2)}x`, `best ${x.bestCombo}`, `same as no charge: ${JSON.stringify(x.combos) === JSON.stringify(nc.get(r.id)!.combos) && x.progress === nc.get(r.id)!.progress}`);
}
