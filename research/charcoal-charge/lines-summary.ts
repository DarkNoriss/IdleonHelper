// #333: sums the per-Board lines cycle.ts prints (stderr), per option, over the Boards every option has.
//   bun research/charcoal-charge/lines-summary.ts arr-live.txt arr-nocharge.txt arr-combo.txt
import { readFileSync } from "node:fs";

const RECORD = 35373;
const by = new Map<string, Map<string, Record<string, number>>>();
for (const f of process.argv.slice(2)) {
  for (const l of readFileSync(f, "utf8").trim().split("\n")) {
    if (!l.trim()) continue;
    const [id, opt, ...j] = l.split(" ");
    const m = by.get(opt!) ?? new Map();
    m.set(id!, JSON.parse(j.join(" ")));
    by.set(opt!, m);
  }
}
const opts = [...by.keys()];
const ids = [...by.get(opts[0]!)!.keys()].filter((id) => opts.every((o) => by.get(o)!.has(id)));
const mult = (c: number) => 1 + Math.max(c, RECORD) ** 0.3;
console.log(`Boards every option has: ${ids.length} (${ids.join(", ")})`);
console.log("option | Cycles | Merges | Progress/h (sum/sum) | geo-mean Progress/h vs first | Cycles' mean Combo | best Combo, mean of Boards | Boards over the record | bucks multi for good (mean) | Cook band left per Burst | under Tier limit left per Burst | parked Cooks/h");
const base = opts[0]!;
for (const o of opts) {
  const rs = ids.map((id) => by.get(o)!.get(id)!);
  const s = (k: string) => rs.reduce((n, x) => n + x[k]!, 0);
  const geo = Math.exp(ids.reduce((n, id) => n + Math.log(by.get(o)!.get(id)!.progressPerHour! / by.get(base)!.get(id)!.progressPerHour!), 0) / ids.length);
  const combos = rs.flatMap((x) => x.combos as unknown as number[]);
  console.log(
    [
      o,
      s("rounds"),
      s("merges"),
      (s("progress") / s("hours")).toExponential(3),
      `${geo.toFixed(2)}x`,
      Math.round(combos.reduce((a, b) => a + b, 0) / combos.length),
      Math.round(s("bestCombo") / rs.length),
      rs.filter((x) => x.bestCombo! > RECORD).length,
      (rs.reduce((n, x) => n + mult(x.bestCombo!) / mult(RECORD), 0) / rs.length).toFixed(4),
      (s("cookBandLeftPerBurst") / rs.length).toFixed(1),
      (s("underLimitLeftPerBurst") / rs.length).toFixed(1),
      Math.round(s("parkedCooksPerHour") / rs.length),
    ].join(" | ")
  );
}
console.log("\nper Board: Progress/h, best Combo, Cycles");
for (const id of ids) console.log(id, opts.map((o) => { const x = by.get(o)!.get(id)!; return `${o} ${x.progressPerHour!.toExponential(2)} best ${x.bestCombo} c${x.rounds}`; }).join(" | "));
