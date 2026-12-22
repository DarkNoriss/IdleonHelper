// next-stop (#359): each stop's yardstick/h against `built` on the Boards run
// both ways, by geo-mean; the stop's planning a Cycle against the Burst's play;
// the next Burst's realized lift against the stop's forecast of it.
// `bun research/next-stop/summary.ts`
import { readdirSync, readFileSync } from "node:fs";

type Out = { rounds: number; hours: number; progressPerHour: number; knowledgePerHour: number; recordPerHour: number; totalPerHour: number; lowBursts: number; bestCombo: number; lifts: number[]; tops: number[]; cut: number[]; stopMs: number[]; playS: number[]; forecastNext: (number | null)[] };
const dir = new URL(".", import.meta.url);
const boards = new Map<string, Record<string, Out>>();
for (const f of readdirSync(dir).filter((f) => f.startsWith("cycle-") && f.endsWith(".json") && !f.includes("smoke"))) {
  for (const r of JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { id: string; options: Record<string, Out> }[]) {
    const seed = /-seed(\d+)-/.exec(f)?.[1];
    const options = seed === undefined ? r.options : Object.fromEntries(Object.entries(r.options).map(([k, o]) => [`${k}@${seed}`, o]));
    boards.set(r.id.slice(11, 16), { ...boards.get(r.id.slice(11, 16)), ...options });
  }
}
const geo = (xs: number[]) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const kinds = [...new Set([...boards.values()].flatMap((o) => Object.keys(o)))];
console.log("| stop | Boards | Cycles/h | Progress/h | yardstick/h | vs built (geo) | without record vs built | wins | per Board vs built | best Combo | low Bursts | plans cut / Burst | stop planning s / Cycle (mean, max) | Burst play s (mean, min) | realized next / forecast next |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const k of kinds) {
  const rows = [...boards].filter(([, o]) => o[k] !== undefined);
  const mean = (f: (o: Out) => number) => sum(rows.map(([, o]) => f(o[k]!))) / rows.length;
  const paired = rows.filter(([, o]) => o.built !== undefined);
  const vs = geo(paired.map(([, o]) => o[k]!.totalPerHour / o.built!.totalPerHour));
  const vsNoRec = geo(paired.map(([, o]) => (o[k]!.totalPerHour - o[k]!.recordPerHour) / (o.built!.totalPerHour - o.built!.recordPerHour)));
  const wins = paired.filter(([, o]) => o[k]!.totalPerHour > o.built!.totalPerHour).length;
  const per = paired.map(([b, o]) => `${b} ${(o[k]!.totalPerHour / o.built!.totalPerHour).toFixed(3)}`).join(", ");
  const ms = rows.flatMap(([, o]) => o[k]!.stopMs);
  const play = rows.flatMap(([, o]) => o[k]!.playS);
  const cut = rows.flatMap(([, o]) => o[k]!.cut);
  let real = 0;
  let fc = 0;
  for (const [, o] of rows) {
    o[k]!.forecastNext.forEach((f, i) => {
      const r = o[k]!.lifts[i + 2];
      if (f !== null && r !== undefined) {
        real += r;
        fc += f;
      }
    });
  }
  console.log(`| ${k} | ${rows.map(([b]) => b).join(" ")} | ${mean((o) => o.rounds / o.hours).toFixed(1)} | ${mean((o) => o.progressPerHour).toExponential(2)} | ${mean((o) => o.totalPerHour).toExponential(2)} | ${k === "built" ? "-" : `${vs.toFixed(3)}x`} | ${k === "built" ? "-" : `${vsNoRec.toFixed(3)}x`} | ${k === "built" ? "-" : `${wins}/${paired.length}`} | ${k === "built" ? "-" : per} | ${mean((o) => o.bestCombo).toFixed(0)} | ${sum(rows.map(([, o]) => o[k]!.lowBursts))} of ${sum(rows.map(([, o]) => Math.max(0, o[k]!.tops.length - 2)))} | ${(sum(cut) / cut.length).toFixed(1)} | ${(sum(ms) / ms.length / 1000).toFixed(1)}, ${(Math.max(...ms) / 1000).toFixed(1)} | ${(sum(play) / play.length).toFixed(0)}, ${Math.min(...play).toFixed(0)} | ${(real / fc).toFixed(2)} |`);
}
