import { KITS, choose, measure, table, start, name, type R } from "./live"; import { marks, Rng } from "./game";
const [, , kit, hps, pol, ns, seeds, sc] = process.argv; const { k } = KITS[kit!]!(), hp = +hps!, n = +ns!, seed = +(seeds ?? 0), scale = +(sc ?? 1);
let f: (s: any, gm: number, seed: number) => R;
if (pol === "table") { const t = performance.now(), tb = table(k, hp, 301, +(sc ?? 2000)); console.log("table s", ((performance.now() - t) / 1000).toFixed(1), "value", tb.value[300]!.toFixed(4)); f = (s) => tb.pick(s); }
else if (pol === "fixed") { const r = choose(k, start(k, hp), Math.round(marks(k, k.golden, new Rng(3))), 5, 10, false); console.log("rule", name(r)); f = () => r; }
else f = (s, gm, sd) => choose(k, s, gm, sd, scale, pol === "two");
const m = measure(k, hp, n, seed, f), p = m.won / n;
console.log(JSON.stringify({ kit, hp, pol, scale, seed, won: m.won, n, p: +p.toFixed(4), se: +Math.sqrt(p * (1 - p) / n).toFixed(4), turns: +m.turns.toFixed(1), msPerChoice: +m.ms.toFixed(1), worst: +m.worst.toFixed(0) }));
