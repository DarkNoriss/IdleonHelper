// How much the first k drags give: annealing over a list of swaps on today's board. bun drags.ts <save> <ms>
import { hits, loadSave, makeModel, type Rates, rng } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)), { M, O } = m.s, now = m.rates(m.now), ms = Number(process.argv[3]);
const N = 228, H = new Map<string, Uint8Array>();
for (const c of M) if (c.h && !H.has(c.h)) { const t = new Uint8Array(9216); for (let p = 0; p < 96; p++) for (let q = 0; q < 96; q++) t[p * 96 + q] = hits(c.h, p, q) ? 1 : 0; H.set(c.h, t); }
const boost: number[] = []; for (let i = 0; i < N; i++) if (m.now[i]! >= 0 && M[i]!.h) boost.push(i);
const isB = new Uint8Array(N); for (const b of boost) isB[b] = 1;
const at = new Int32Array(m.now), gem = 1 + 0.5 * (m.s.gem[118] ?? 0);
const rate = (): Rates => {
  const bp: number[] = [], pp: number[] = []; let D = 0, x = 0, b = 0, z = 0;
  for (let p = 0; p < 96; p++) { const c = at[p]!; if (c < 0) continue; D += M[c]!.d ?? 0; if (isB[c]) bp.push(p); else if (m.isP(c)) pp.push(p); }
  for (const q of pp) { const c = at[q]!; let E = 0, F = 0, G = 0; for (const p of bp) { const o = M[at[p]!]!; if (H.get(o.h!)![p * 96 + q]) { E += o.e ?? 0; F += o.f ?? 0; G += o.g ?? 0; } } b += M[c]!.a! * (1 + E / 100); z += M[c]!.c! * (1 + G / 100); x += m.baseB.get(c)! * (1 + F / 100); }
  for (let p = 96; p < 108; p++) if (at[p]! >= 0 && m.isP(at[p]!)) x += m.baseB.get(at[p]!)!;
  return { build: b, exp: x * (1 + D / 100), flaggy: z * gem };
};
const spares: number[] = []; for (let i = 108; i < N; i++) if (m.now[i]! >= 0) spares.push(i);
const chars = [57, 58, 96, 97, 99, 102, 103, 104, 105, 107];
const run = (w: Rates, k: number, recruit: boolean, seed: number) => {
  const R = rng(seed), ri = (n: number) => (R() * n) | 0;
  const pick = (): [number, number] => { const r = R(); const p = ri(96); return r < 0.15 ? [p, recruit ? chars[ri(10)]! : chars[ri(2)]!] : r < 0.65 ? [p, spares[ri(spares.length)]!] : [p, ri(96)]; };
  const cost = (s: [number, number][]) => s.reduce((n, [p, q]) => n + (p === q ? 0 : q >= 96 && q < 108 ? 2 : 1), 0);
  const val = (s: [number, number][]) => {
    const t: [number, number][] = []; let ok = true;
    for (const [p, q] of s) { const x = at[p]!, y = at[q]!;
      if (p !== q && ((x >= 0 && O[x]!.startsWith("CogZA")) || (y >= 0 && O[y]!.startsWith("CogZA")) || (q >= 108 && x >= 0 && m.isP(x)) || (q >= 96 && q < 108 && (y < 0 || !m.isP(y) || m.isP(x))))) { ok = false; break; }
      at[p] = y; at[q] = x; t.push([p, q]); }
    let v = -Infinity, r = now;
    if (ok) { r = rate(); v = w.build * Math.log(r.build / now.build) + w.exp * Math.log(r.exp / now.exp) + w.flaggy * Math.log(r.flaggy / now.flaggy); }
    for (let i = t.length - 1; i >= 0; i--) { const [p, q] = t[i]!; const x = at[p]!; at[p] = at[q]!; at[q] = x; }
    return { v, r };
  };
  let cur: [number, number][] = Array.from({ length: k }, () => [0, 0] as [number, number]), cv = val(cur).v, best = cur.map((x) => [...x] as [number, number]), bv = cv, n = 0, T = 0.05; const t0 = performance.now();
  while (true) {
    if ((n++ & 255) === 0) { const u = (performance.now() - t0) / ms; if (u >= 1) break; T = 0.05 * (2e-5 / 0.05) ** u; }
    const nx = cur.map((x) => [...x] as [number, number]); const i = ri(k), r = R();
    if (r < 0.12) nx[i] = [0, 0]; else if (r < 0.2) { const j = ri(k), y = nx[i]!; nx[i] = nx[j]!; nx[j] = y; } else if (r < 0.45) { const p = pick(); nx[i] = R() < 0.5 ? [nx[i]![0], p[1]] : [p[0], nx[i]![1]]; } else nx[i] = pick();
    if (cost(nx) > k) continue;
    const v = val(nx).v; if (v >= cv || R() < Math.exp((v - cv) / T)) { cur = nx; cv = v; if (v > bv + 1e-12) { bv = v; best = nx; } }
  }
  return { ...val(best), used: cost(best) };
};
const goals: [string, Rates, boolean][] = [["build", { build: 1, exp: 0, flaggy: 0 }, false], ["exp", { build: 0, exp: 1, flaggy: 0 }, false], ["build+exp equal", { build: 1, exp: 1, flaggy: 0 }, false], ["build, 10 chars", { build: 1, exp: 0, flaggy: 0 }, true], ["exp, 10 chars", { build: 0, exp: 1, flaggy: 0 }, true], ["flaggy, 10 chars", { build: 0, exp: 0, flaggy: 1 }, true], ["equal, 10 chars", { build: 1, exp: 1, flaggy: 1 }, true]];
for (const [t, w, rec] of goals) for (const k of [5, 10, 20, 30, 40]) { let b = run(w, k, rec, 1); for (let s = 2; s <= 3; s++) { const c = run(w, k, rec, s); if (c.v > b.v) b = c; }
  console.log(t.padEnd(18), "drags", String(k).padStart(2), "build x" + (b.r.build / now.build).toFixed(3), "exp x" + (b.r.exp / now.exp).toFixed(3), "flaggy x" + (b.r.flaggy / now.flaggy).toFixed(3), "used", b.used); }
