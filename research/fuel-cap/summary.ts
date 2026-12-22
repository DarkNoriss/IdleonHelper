// fuel-cap (#361): each option against today's `t34` on the Boards run both
// ways, by geo-mean. `bun research/fuel-cap/summary.ts [pace, default 0.09]`
import { readdirSync, readFileSync } from "node:fs";
type Out = Record<string, number> & { combos: number[]; tops: number[] };
const pace = process.argv[2] ?? "0.09";
const dir = new URL(".", import.meta.url);
const boards = new Map<string, Record<string, Out>>();
for (const f of readdirSync(dir).filter((f) => f.startsWith("cycle-") && (pace === "0.3" ? !f.includes("-w") : f.includes(`-w${pace}-`)))) {
  const tag = (/-seed(\d+)/.exec(f)?.[1] ? `@${/-seed(\d+)/.exec(f)![1]}` : "") + (/-g([\d.e]+)-/.exec(f) ? ` g${Number(/-g([\d.e]+)-/.exec(f)![1]).toExponential(1)}` : "");
  for (const r of JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { id: string; options: Record<string, Out> }[]) {
    const b = r.id.slice(11, 16);
    boards.set(b, { ...boards.get(b), ...Object.fromEntries(Object.entries(r.options).map(([k, o]) => [k + tag, o])) });
  }
}
const geo = (xs: number[]) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);
const kinds = [...new Set([...boards.values()].flatMap((o) => Object.keys(o)))];
console.log("| option | Boards | s a Cycle | fill s | Cooks a Cycle | fuel lost a Cycle | at the cap | Progress/h | yardstick/h | vs t34 | without record | Progress vs t34 | wins | per Board | Combo mean | low Bursts |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const k of kinds) {
  const base = k.includes(" g") ? `t34 g${k.split(" g")[1]}` : "t34";
  const rows = [...boards].filter(([, o]) => o[k]);
  const m = (f: (o: Out) => number) => rows.reduce((a, [, o]) => a + f(o[k]!), 0) / rows.length;
  const p = rows.filter(([, o]) => o[base]);
  const r = (f: (o: Out) => number) => p.map(([, o]) => f(o[k]!) / f(o[base]!));
  const y = r((o) => o.totalPerHour!);
  console.log(`| ${k} | ${rows.length} | ${m((o) => o.cycleSecondsMean!).toFixed(0)} | ${m((o) => o.fillSecondsMean!).toFixed(0)} | ${m((o) => o.cooksPerCycle!).toFixed(0)} | ${m((o) => o.lostPerCycle!).toExponential(1)} | ${(100 * m((o) => o.cappedShare!)).toFixed(0)} % | ${m((o) => o.progressPerHour!).toExponential(2)} | ${m((o) => o.totalPerHour!).toExponential(2)} | ${geo(y).toFixed(2)}x | ${geo(r((o) => o.totalPerHour! - o.recordPerHour!)).toFixed(2)}x | ${geo(r((o) => o.progressPerHour!)).toFixed(2)}x | ${y.filter((x) => x > 1).length}/${p.length} | ${p.map(([b], i) => `${b} ${y[i]!.toFixed(2)}`).join(", ")} | ${m((o) => o.combos.reduce((a, x) => a + x, 0) / o.combos.length).toFixed(0)} | ${rows.reduce((a, [, o]) => a + o[k]!.lowBursts!, 0)} |`);
}
