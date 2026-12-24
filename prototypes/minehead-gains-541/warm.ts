// PROTOTYPE (#544): the bank spent by best value, each neighbour measured with all rules, or only with the rules that did best before it.
import { type Account, baseDamage, cost, CAP } from "./account";
import { reaches, kitOf, planRules, steady, ruleName, type Rule, type Levels } from "./game";
import { TILES, withLevels, canBuy } from "./plan";
const L = JSON.parse(await Bun.file("levels.json").text()) as number[];
const a: Account = { levels: L, currency: 6089279, coral: 0, damageRest: 1, chargeCut: 3, discount: 0.5, perHourOpen: 0, perHourLately: 0, beaten: 12, researchLevel: +(process.argv[4] ?? 58), tries: 3 };
const mode = process.argv[2]!, N = +(process.argv[3] ?? 2000), M = 3, SM = new Set([3, 9, 11, 13, 14, 15, 18]);
let sims = 0; type E = { p: number; top: Rule[] }; const memo = new Map<string, E>();
const race = (u: Levels, rules: Rule[]): E => { const k = kitOf(u, M); let f = rules.map((rule) => ({ rule, v: 0 }));
  const go = (g: number, keep: number) => { for (const x of f) { x.v = steady(reaches(k, x.rule, g, 1)); sims += g; } f = f.sort((p, q) => q.v - p.v).slice(0, keep); };
  if (!f.length) return race(u, planRules(k)); if (f.length > 8) { go(N / 20, 16); go(N / 4, 4); } go(N, 4); return { p: f[0]!.v, top: f.map((x) => x.rule) }; };
const same = (r: Rule) => (q: Rule) => q.spendBlock === r.spendBlock && q.button === r.button && q.quiet === r.quiet && Math.abs(q.stop - r.stop) <= 2;
const m = (u: Levels, from?: E): E => { const key = TILES.map((i) => u[i]).join(); let e = memo.get(key); if (!e) { const all = planRules(kitOf(u, M)); let rs = all; if (mode === "warm" && from) { const near = all.filter(same(from.top[0]!)); const tops = from.top.slice(0, 3).filter((r) => all.some((q) => JSON.stringify(q) === JSON.stringify(r))); rs = [...new Map([...near, ...tops].map((r) => [JSON.stringify(r), r])).values()]; } memo.set(key, (e = race(u, rs))); } return e; };
let u = L.slice(), cur = a.currency; const t = performance.now(), bought: number[] = [];
for (let n = 0; n < 3000; n++) {
  const here = m(u); const val = (max: number) => { let b = { i: -1, r: 0 }; for (let i = 0; i < 20; i++) if (i !== 5 && canBuy(u, i, a) && cost(i, u[i]!, a) <= max) { let g: number; if (!TILES.includes(i)) g = Math.log(baseDamage(withLevels(u, i, 1), a) / baseDamage(u, a)); else { const s = SM.has(i) ? Math.min(10, CAP[i]! - u[i]!) : 1; g = Math.log(m(withLevels(u, i, s), here).p / here.p) / s; } const r = g / cost(i, u[i]!, a); if (r > b.r) b = { i, r }; } return b.i; };
  let i = val(Infinity); if (i < 0) break; if (cost(i, u[i]!, a) > cur) { i = val(Math.min(cur, 0.02 * cost(i, u[i]!, a))); if (i < 0) break; }
  cur -= cost(i, u[i]!, a); u = withLevels(u, i, 1); bought[i] = (bought[i] ?? 0) + 1;
}
const s = (performance.now() - t) / 1000, k = kitOf(u, M), f = Math.max(...planRules(k).map((r) => steady(reaches(k, r, 20000, 77))));
console.log(mode, N, "s", s.toFixed(1), "kits", memo.size, "games", sims, "Strength", (f * baseDamage(u, a)).toFixed(0), "left", (cur / a.currency).toFixed(3), JSON.stringify(bought));
