// The best board with today's two characters on it, exactly: for each pair of places the rest is an assignment problem.
// The Excogia squares may take any 8 places, also torn apart, so the result is an upper bound.
import { anneal } from "./anneal"; import { hits, loadSave, makeModel } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)), { M, O } = m.s, now = m.rates(m.now);
const on = [57, 58], pool: number[] = [];
for (let i = 0; i < 228; i++) if (m.now[i]! >= 0 && !m.isP(i) && !O[i]!.startsWith("CogZA")) pool.push(i);
const hung = (cost: Float64Array, n: number, k: number) => {
  const u = new Float64Array(n + 1), v = new Float64Array(k + 1), p = new Int32Array(k + 1), way = new Int32Array(k + 1), mv = new Float64Array(k + 1), used = new Uint8Array(k + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; mv.fill(Infinity); used.fill(0);
    do { used[j0] = 1; const i0 = p[j0]!; let dl = Infinity, j1 = 0;
      for (let j = 1; j <= k; j++) if (!used[j]) { const c = cost[(i0 - 1) * k + j - 1]! - u[i0]! - v[j]!; if (c < mv[j]!) { mv[j] = c; way[j] = j0; } if (mv[j]! < dl) { dl = mv[j]!; j1 = j; } }
      for (let j = 0; j <= k; j++) if (used[j]) { u[p[j]!]! += dl; v[j]! -= dl; } else mv[j]! -= dl;
      j0 = j1; } while (p[j0] !== 0);
    do { const j1 = way[j0]!; p[j0] = p[j1]!; j0 = j1; } while (j0);
  }
  let s = 0; for (let j = 1; j <= k; j++) if (p[j]) s += cost[(p[j]! - 1) * k + j - 1]!;
  return -s;
};
const sq = [0, 0]; let sqD = 0; for (let i = 0; i < 96; i++) if (O[i]!.startsWith("CogZA")) { sq[0] += M[i]!.e!; sq[1] += M[i]!.f!; sqD += M[i]!.d ?? 0; }
const t = performance.now();
{ // build rate: only the Cogs with e
  const bs = pool.filter((i) => M[i]!.e); let best = 0;
  for (let p1 = 0; p1 < 96; p1++) for (let p2 = 0; p2 < 96; p2++) { if (p1 === p2) continue;
    const cells: number[] = []; for (let c = 0; c < 96; c++) if (c !== p1 && c !== p2) cells.push(c);
    const cost = new Float64Array(bs.length * cells.length);
    bs.forEach((b, i) => cells.forEach((c, j) => { cost[i * cells.length + j] = -((hits(M[b]!.h, c, p1) ? M[57]!.a! : 0) + (hits(M[b]!.h, c, p2) ? M[58]!.a! : 0)) * M[b]!.e! / 100; }));
    best = Math.max(best, hung(cost, bs.length, cells.length) + (M[57]!.a! + M[58]!.a!) * (1 + sq[0]! / 100)); }
  console.log("build bound x", (best / now.build).toFixed(4), ((performance.now() - t) / 1000).toFixed(1) + "s");
}
{ // EXP is a product (sum of characters) x (1 + D): ln is bounded by its tangent at the best board found
  const x = anneal(m, { w: { build: 0, exp: 1, flaggy: 0 }, ref: now, ms: 20000, seed: 7, movePlayers: true, moveSquares: true, restarts: 5 });
  let D0 = 1; for (let i = 0; i < 96; i++) if (x.at[i]! >= 0) D0 += (M[x.at[i]!]!.d ?? 0) / 100;
  const X0 = x.rates.exp / D0; let mk = 0; for (const [q, b] of m.baseB) if (q >= 96) mk += b;
  let mu = Infinity; for (let i = 0; i < 96; i++) { const o = x.at[i]!; if (o >= 0 && !m.isP(o) && !O[o]!.startsWith("CogZA")) { let v = (M[o]!.d ?? 0) / 100 / D0; on.forEach((q) => { const p = x.at.indexOf(q); if (hits(M[o]!.h, i, p)) v += (m.baseB.get(q)! * (M[o]!.f ?? 0)) / 100 / X0; }); mu = Math.min(mu, v); } }
  const b = on.map((q) => m.baseB.get(q)!); let best = -Infinity;
  const only = pool.filter((i) => M[i]!.d || M[i]!.f), n = 94, k = only.length;
  for (let p1 = 0; p1 < 96; p1++) for (let p2 = 0; p2 < 96; p2++) { if (p1 === p2) continue;
    const cells: number[] = []; for (let c = 0; c < 96; c++) if (c !== p1 && c !== p2) cells.push(c);
    // only the 94 best by d, and all with f, can matter
    const cost = new Float64Array(n * k); // at most 86 Cogs fit beside the squares: a price mu for each place used, paid back 86 times
    cells.forEach((c, i) => only.forEach((o, j) => { cost[i * k + j] = -Math.max(0, -mu + (M[o]!.d ?? 0) / 100 / D0 + ((hits(M[o]!.h, c, p1) ? b[0]! : 0) + (hits(M[o]!.h, c, p2) ? b[1]! : 0)) * (M[o]!.f ?? 0) / 100 / X0); }));
    const v = hung(cost, n, k) + 86 * mu + (1 + sqD / 100) / D0 + (mk + (b[0]! + b[1]!) * (1 + sq[1]! / 100)) / X0 - 2;
    if (v > best) best = v; }
  console.log("exp found x", (x.rates.exp / now.exp).toFixed(4), "bound x", ((x.rates.exp / now.exp) * Math.exp(best)).toFixed(4), ((performance.now() - t) / 1000).toFixed(1) + "s");
}
