// Pruning a plan: change-lists, a price per drag, repeat runs. bun drag.ts <rt> <ms>
import { anneal, drags } from "../construction-solver-gap/anneal";
import { makeModel, loadSave, type Rates } from "../construction-solver-gap/model";
const s = await loadSave(process.argv[2]!), ms = Number(process.argv[3]), m = makeModel(s), ref = m.rates(m.now);
const rec = [96, 97, 99, 102, 103, 104, 105, 107];
const fix = (at: Int32Array) => { const f = new Int32Array(at); for (let p = 96; p < 108; p++) if (f[p]! >= 0 && !m.isP(f[p]!)) f[p] = -1; return f; };
const val = (at: Int32Array, w: Rates) => { const r = m.rates(fix(at)); return (w.build * Math.log(r.build / ref.build) + w.exp * Math.log(r.exp / ref.exp) + w.flaggy * Math.log(r.flaggy / ref.flaggy)) / (w.build + w.exp + w.flaggy); };
/** Undo changes one by one: take back the change that costs least per drag, while the loss stays under `price` per drag. */
const prune = (at0: Int32Array, w: Rates, price: number) => {
  let at = new Int32Array(at0), v = val(at, w), n = drags(m, at);
  for (;;) {
    let bi: Int32Array | null = null, bl = Infinity, bv = v, bn = n;
    const where = new Map<number, number>(); for (let p = 0; p < 228; p++) if (at[p]! >= 0) where.set(at[p]!, p);
    for (let p = 0; p < 228; p++) {
      const home = m.now[p]!; if (at[p] === home || home < 0) continue;
      const q = where.get(home)!; const c = new Int32Array(at); c[p] = home; c[q] = at[p]!;
      if (q >= 108 && c[q]! >= 0 && m.isP(c[q]!)) continue;
      const cn = drags(m, c); if (cn >= n) continue;
      const cv = val(c, w), l = (v - cv) / (n - cn);
      if (l < bl) { bl = l; bi = c; bv = cv; bn = cn; }
    }
    if (!bi || bl > price) break;
    at = bi; v = bv; n = bn;
  }
  return { at, v, n };
};
for (const [name, w] of [["auto 4:1:1", { build: 1, exp: 1, flaggy: 4 }], ["b+e", { build: 1, exp: 1, flaggy: 1e-9 }], ["build", { build: 4, exp: 1, flaggy: 0.05 }], ["exp", { build: 1, exp: 4, flaggy: 0.05 }]] as [string, Rates][])
  for (const seed of [1, 2, 3]) {
    const t0 = performance.now(), a = anneal(m, { w, ref, ms, seed, restarts: 40, movePlayers: true, moveSquares: true, recruits: rec });
    const t1 = performance.now(), line = [`raw ${(100 * (Math.exp(val(a.at, w)) - 1)).toFixed(1)}%/${drags(m, a.at)}`];
    for (const price of [1e-9, 0.0005, 0.001, 0.002, 0.004]) { const p = prune(a.at, w, price); line.push(`${price}: ${(100 * (Math.exp(p.v) - 1)).toFixed(1)}%/${p.n}`); }
    console.log(name.padEnd(11), "seed", seed, line.join("  "), "prune ms", ((performance.now() - t1) / 5).toFixed(0), "search ms", (t1 - t0).toFixed(0));
  }
