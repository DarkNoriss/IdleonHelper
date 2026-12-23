// #397: Progress/h and yardstick/h per option against `built`, geo-means over the Boards run both ways.
import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("./out/", import.meta.url);
const by = new Map<string, Record<string, any>>();
const seeds = process.argv[2] ?? "";
for (const f of readdirSync(new URL(".", import.meta.url)).filter((f) => /^cycle-.*\.json$/.test(f) && (seeds ? f.includes(`-seed${seeds}-`) : !f.includes("-seed"))))
  for (const r of JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"))) for (const [k, o] of Object.entries(r.options)) if ((o as any).hours > 0.9) by.set(r.id.slice(11, 16), { ...by.get(r.id.slice(11, 16)), [k]: o });
void dir;
const geo = (v: number[]) => Math.exp(v.reduce((a, x) => a + Math.log(x), 0) / v.length);
const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / Math.max(1, v.length);
const opts = [...new Set([...by.values()].flatMap((o) => Object.keys(o)))].sort();
for (const k of opts) {
  const rows = [...by].filter(([, o]) => o[k] && o.built); if (rows.length === 0) continue;
  const rat = (f: string) => rows.map(([, o]) => o[k][f] / o.built[f]);
  const m = (f: string) => mean(rows.map(([, o]) => o[k][f]));
  console.log(`${k.padEnd(20)} n${rows.length} P/h ${m("progressPerHour").toExponential(2)} ${geo(rat("progressPerHour")).toFixed(3)}x wins ${rat("progressPerHour").filter((x) => x > 1).length} [${rat("progressPerHour").map((x) => x.toFixed(2)).join(" ")}] | K/h ${geo(rat("knowledgePerHour")).toFixed(2)}x | yard/h ${m("totalPerHour").toExponential(2)} ${geo(rat("totalPerHour")).toFixed(3)}x [${rat("totalPerHour").map((x) => x.toFixed(2)).join(" ")}] | best ${m("bestCombo").toFixed(0)} low ${rows.reduce((a, [, o]) => a + o[k].lowBursts, 0)}/${rows.reduce((a, [, o]) => a + o[k].rounds, 0)} moved ${rows.reduce((a, [, o]) => a + (o[k].moved ?? []).filter((x: any) => x).length, 0)} startms ${mean(rows.flatMap(([, o]) => o[k].startMs ?? [])).toFixed(0)}`);
}
