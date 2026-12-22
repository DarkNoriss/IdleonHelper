// PROTOTYPE (#367): checks the model on the numbers #365 read on screen, then the best layouts for today.
import { bestLenses, bestShapes, cover, EXP_SQ, g, lensesNow, lvNeed, multi, now, OTHER, ownersNow, rate, raw, sets, shapesNow, show, base, kb } from "./model";
const f = (n: number) => Math.round(n).toLocaleString("en");
const T = async <X>(n: string, fn: () => X) => { const c = process.cpuUsage(), t = performance.now(); const x = fn(); console.log(`   [${n}: ${Math.round(performance.now() - t)} ms, cpu ${Math.round(process.cpuUsage(c).user / 1000)} ms]`); return x; };
const r0 = rate(now, ownersNow, lensesNow);
console.log("now", f(r0), "multi", multi(now, ownersNow).toFixed(2), "sum without the grid", OTHER.toFixed(1), show(lensesNow));
const w = (ch: Record<number, number>) => { const o = ownersNow.slice(); for (const k in ch) o[k] = ch[k]!; return o; };
const cyanAway = w({ 70: 1, 89: 1, 90: -1, 91: -1, 92: -1, 110: -1, 111: -1, 112: -1 });
console.log("cyan away", f(rate(now, cyanAway, lensesNow)), "screen 12,721,648");
console.log("cyan back without 70", f(rate(now, w({ 70: 1 }), lensesNow)), "screen 13,095,199");
console.log("green away", f(rate(now, w({ 93: -1, 94: -1 }), lensesNow)), "screen 8,922,115");
for (let s = 0; s < 4; s++) console.log("cover", s, cover(s, shapesNow[s]!, EXP_SQ).join(","), "owns", EXP_SQ.filter((i) => ownersNow[i] === s).join(","));
const best = await T("lenses, exact", () => bestLenses(now, ownersNow, [6, 4, 4]));
console.log("best Lenses, today's EXP only", f(best.v * multi(now, ownersNow)), (best.v * multi(now, ownersNow) / r0).toFixed(4), show(best.ls!), "tables", best.tables);
const cands = await T("shape sets, step 2", () => [0, 1, 2, 3].map((s) => sets(s, EXP_SQ, 2)));
console.log("sets", cands.map((c) => `${c.all}/${c.max.length}`).join(" "));
const c = cands.map((x) => x.max);
const sh = await T("shapes, exact", () => bestShapes(c, EXP_SQ, (own) => rate(now, own, lensesNow)));
const own = (o: number[]) => [0, 1, 2, 3].map((s) => `${s}:${EXP_SQ.filter((i) => o[i] === s).join("+")}`).join(" ");
console.log("best shapes", f(sh.v), (sh.v / r0).toFixed(4), own(sh.own), JSON.stringify(sh.pick), "evals", sh.evals);
// Both: the best Lenses hang only on squares 52, 72 and 93
const memo = new Map<string, number>();
const lensV = (o: number[]) => { const k = `${o[52]},${o[72]},${o[93]}`; let v = memo.get(k); if (v === undefined) memo.set(k, (v = bestLenses(now, o, [6, 4, 4]).v)); return v; };
const both = await T("both, exact", () => bestShapes(c, EXP_SQ, (o) => lensV(o) * multi(now, o)));
console.log("best both", f(both.v), (both.v / r0).toFixed(4), own(both.own), JSON.stringify(both.pick), show(bestLenses(now, both.own, [6, 4, 4]).ls!), "lens problems", memo.size);
console.log("values", [13, 14, 20, 21, 22, 23, 24, 25, 26, 27, 28].map((o) => `${o}:${Math.round(base(o))}`).join(" "), "g93", g(now, ownersNow, 93), "kb", kb(now, ownersNow), "raw", raw(now, ownersNow, lensesNow), "level left h", ((lvNeed - now.exp) / r0).toFixed(0));
console.log("best both also touches", both.pick.map((p, s) => `${s}:${cover(s, p!, [91, 92, 71, 111]).join("+")}`).join(" "));
