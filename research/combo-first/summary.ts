// #334: sums the per-Board lines cycle.ts prints (stderr), per option, by ADR 0038's yardstick.
//   bun research/combo-first/summary.ts [REALIZED] t-rec-live.txt t-rec-combo.txt ...
// The Knowledge and record terms scale with REALIZED (the bench scored them at 4.33e18).
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const realized = /^[0-9.e+]+$/.test(args[0]!) ? Number(args.shift()) : 4.33e18;
const k = realized / 4.33e18;
const by = new Map<string, Map<string, Record<string, number>>>();
for (const f of args) {
  for (const l of readFileSync(f, "utf8").trim().split("\n")) {
    if (!l.trim()) continue;
    const [id, opt, ...j] = l.split(" ");
    const tag = f.includes("-t33") ? `${opt}@T33` : opt!;
    const m = by.get(tag) ?? new Map();
    m.set(id!, JSON.parse(j.join(" ")));
    by.set(tag, m);
  }
}
const total = (x: Record<string, number>) => x.progressPerHour! + k * (x.knowledgePerHour! + x.recordPerHour!);
const opts = [...by.keys()];
const ids = [...by.get(opts[0]!)!.keys()].filter((id) => opts.every((o) => by.get(o)!.has(id)));
const base = opts[0]!;
console.log(`realized ${realized.toExponential(2)}/h; Boards every option has: ${ids.length}`);
console.log("option | Cycles | Merges | Progress/h | Knowledge/h | record/h | yardstick/h (sum) | geo-mean vs first | wins/ties/losses vs first | best Combo, mean | Boards past 35,373 | Cycles' mean Combo | Cook band left/Burst | under Tier limit left/Burst");
for (const o of opts) {
  const rs = ids.map((id) => by.get(o)!.get(id)!);
  const s = (f: (x: Record<string, number>) => number) => rs.reduce((n, x) => n + f(x), 0);
  const ratios = ids.map((id) => total(by.get(o)!.get(id)!) / total(by.get(base)!.get(id)!));
  const geo = Math.exp(ratios.reduce((n, r) => n + Math.log(r), 0) / ratios.length);
  const combos = rs.flatMap((x) => x.combos as unknown as number[]);
  console.log(
    [
      o,
      s((x) => x.rounds!),
      s((x) => x.merges!),
      (s((x) => x.progressPerHour!) / rs.length).toExponential(2),
      ((k * s((x) => x.knowledgePerHour!)) / rs.length).toExponential(2),
      ((k * s((x) => x.recordPerHour!)) / rs.length).toExponential(2),
      (s(total) / rs.length).toExponential(2),
      `${geo.toFixed(2)}x`,
      `${ratios.filter((r) => r > 1.02).length}/${ratios.filter((r) => r >= 0.98 && r <= 1.02).length}/${ratios.filter((r) => r < 0.98).length}`,
      Math.round(s((x) => x.bestCombo!) / rs.length),
      rs.filter((x) => x.bestCombo! > 35373).length,
      Math.round(combos.reduce((a, b) => a + b, 0) / combos.length),
      (s((x) => x.cookBandLeftPerBurst!) / rs.length).toFixed(1),
      (s((x) => x.underLimitLeftPerBurst!) / rs.length).toFixed(1),
    ].join(" | ")
  );
}
console.log("\nper Board: yardstick/h, best Combo, Cycles, Bursts past 26k");
for (const id of ids)
  console.log(
    id,
    opts
      .map((o) => {
        const x = by.get(o)!.get(id)!;
        const c = x.combos as unknown as number[];
        return `${o} ${total(x).toExponential(2)} best ${x.bestCombo} c${x.rounds} >26k ${c.filter((v) => v > 26000).length}`;
      })
      .join(" | ")
  );
