import { hits, type Model, type Rates, rng } from "./model";
export type Weights = Rates;
export type Opts = {
  w: Weights;
  ref: Rates;
  ms: number;
  seed: number;
  /** items at the makers that may come onto the board */ recruits?: number[];
  /** may the two characters and the Excogia squares move? */ movePlayers?: boolean;
  moveSquares?: boolean;
  t0?: number;
  t1?: number;
  start?: Int32Array;
  restarts?: number;
};
/** Annealing over swaps. The score is the weighted sum of ln(rate / ref); only the characters' sums are kept,
 * so a swap costs a few additions. The other Cogs' own build rate is left out of it (1e-11 of a character here). */
export const anneal = (m: Model, o: Opts) => {
  const { M, O } = m.s;
  const shapeId = new Map<string, number>();
  const H: Uint8Array[] = [];
  const sh = (h?: string) => {
    if (!h) return -1;
    if (!shapeId.has(h)) {
      const t = new Uint8Array(9216);
      for (let p = 0; p < 96; p++)
        for (let q = 0; q < 96; q++) t[p * 96 + q] = hits(h, p, q) ? 1 : 0;
      shapeId.set(h, H.length);
      H.push(t);
    }
    return shapeId.get(h)!;
  };
  const N = 228;
  const S = new Int8Array(N).fill(-1),
    e = new Float64Array(N),
    f = new Float64Array(N),
    g = new Float64Array(N),
    d = new Float64Array(N);
  const A = new Float64Array(N),
    B = new Float64Array(N),
    C = new Float64Array(N),
    sq = new Uint8Array(N),
    pl = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (m.now[i]! < 0) continue;
    const c = M[i]!;
    S[i] = sh(c.h);
    e[i] = (c.e ?? 0) / 100;
    f[i] = (c.f ?? 0) / 100;
    g[i] = (c.g ?? 0) / 100;
    d[i] = (c.d ?? 0) / 100;
    if (O[i]!.startsWith("CogZA")) sq[i] = 1;
    if (m.isP(i)) {
      pl[i] = 1;
      A[i] = c.a!;
      C[i] = c.c!;
      B[i] = m.baseB.get(i)!;
    }
  }
  const gem = 1 + 0.5 * (m.s.gem[118] ?? 0);
  const R = rng(o.seed),
    ri = (n: number) => (R() * n) | 0;
  const rec = o.recruits ?? [];
  // places: 0..95 board, then a pool of items that may come in
  const init = (from?: Int32Array) => {
    const at = new Int32Array(from ?? m.now);
    return at;
  };
  let at = init(o.start);
  const pool: number[] = [];
  for (let i = 108; i < N; i++) if (m.now[i]! >= -1) pool.push(i);
  const makers = rec.map((r) => r);
  const E = new Float64Array(N),
    F = new Float64Array(N),
    G = new Float64Array(N);
  let on: number[] = [],
    pos = new Int32Array(N),
    D = 0,
    mk = 0;
  const sumAt = (it: number, q: number) => {
    let x = 0,
      y = 0,
      z = 0;
    for (let p = 0; p < 96; p++) {
      const c = at[p]!;
      if (c >= 0 && S[c]! >= 0 && H[S[c]!]![p * 96 + q]) {
        x += e[c]!;
        y += f[c]!;
        z += g[c]!;
      }
    }
    E[it] = x;
    F[it] = y;
    G[it] = z;
  };
  const full = () => {
    on = [];
    D = 0;
    mk = 0;
    for (let p = 0; p < 96; p++) {
      const c = at[p]!;
      if (c < 0) continue;
      D += d[c]!;
      if (pl[c]) {
        on.push(c);
        pos[c] = p;
      }
    }
    for (let p = 96; p < 108; p++) if (at[p]! >= 0) mk += B[at[p]!]!;
    for (const c of on) sumAt(c, pos[c]!);
  };
  const score = () => {
    let b = 0,
      x = mk,
      z = 0;
    for (let k = 0; k < on.length; k++) {
      const c = on[k]!;
      b += A[c]! * (1 + E[c]!);
      x += B[c]! * (1 + F[c]!);
      z += C[c]! * (1 + G[c]!);
    }
    let s = 0;
    if (o.w.build) s += o.w.build * Math.log(b / o.ref.build);
    if (o.w.exp) s += o.w.exp * Math.log((x * (1 + D)) / o.ref.exp);
    if (o.w.flaggy) s += o.w.flaggy * Math.log((z * gem) / o.ref.flaggy);
    return s;
  };
  const place = (p: number, c: number, sign: number) => {
    if (c < 0) return;
    D += sign * d[c]!;
    const s = S[c]!;
    if (s < 0) return;
    const h = H[s]!;
    for (let k = 0; k < on.length; k++) {
      const q = on[k]!;
      if (h[p * 96 + pos[q]!]) {
        E[q]! += sign * e[c]!;
        F[q]! += sign * f[c]!;
        G[q]! += sign * g[c]!;
      }
    }
  };
  const swap = (p: number, q: number) => {
    const x = at[p]!,
      y = at[q]!;
    const special = (x >= 0 && pl[x]) || (y >= 0 && pl[y]);
    if (special) {
      at[p] = y;
      at[q] = x;
      full();
      return;
    }
    if (p < 96) place(p, x, -1);
    if (q < 96) place(q, y, -1);
    at[p] = y;
    at[q] = x;
    if (p < 96) place(p, y, 1);
    if (q < 96) place(q, x, 1);
  };
  const legal = (p: number, q: number) => {
    // a maker holds characters only: a recruit goes to its place, the Cog there to the recruit's place, which stands for a spare place
    const x = at[p]!,
      y = at[q]!;
    if (x === y) return false;
    if ((x >= 0 && sq[x]) || (y >= 0 && sq[y])) return false;
    if (!o.movePlayers && ((x >= 0 && pl[x]) || (y >= 0 && pl[y])))
      return false;
    if (q >= 108 && x >= 0 && pl[x]) return false;
    return true;
  };
  const corners = () => {
    const out: number[] = [];
    for (let p = 0; p < 96; p++)
      if (at[p]! >= 0 && O[at[p]!] === "CogZA00") out.push(p);
    return out;
  };
  let best = new Int32Array(at),
    bestS = -Infinity,
    steps = 0;
  const nR = o.restarts ?? 1,
    t0 = o.t0 ?? 0.03,
    t1 = o.t1 ?? 1e-5;
  const startAll = performance.now();
  for (let r = 0; r < nR; r++) {
    at = init(o.start);
    full();
    let cur = score();
    if (cur > bestS) {
      bestS = cur;
      best = new Int32Array(at);
    }
    const begin = performance.now(),
      ms = o.ms / nR;
    let T = t0,
      n = 0;
    while (true) {
      if ((n++ & 1023) === 0) {
        const u = (performance.now() - begin) / ms;
        if (u >= 1) break;
        T = t0 * (t1 / t0) ** u;
        full();
        cur = score();
      }
      const roll = R();
      let undo: () => void;
      if (o.moveSquares && roll < 0.01) {
        const cs = corners(),
          a = cs[ri(cs.length)]!;
        const b = ri(7) * 12 + ri(11),
          off = [0, 1, 12, 13];
        const src = off.map((k) => a + k),
          dst = off.map((k) => b + k);
        if (dst.some((k) => src.includes(k) || (at[k]! >= 0 && sq[at[k]!])))
          continue;
        const go = () => {
          for (let k = 0; k < 4; k++) {
            const x = at[src[k]!]!;
            at[src[k]!] = at[dst[k]!]!;
            at[dst[k]!] = x;
          }
          full();
        };
        go();
        undo = go;
      } else {
        let p: number, q: number;
        if (o.movePlayers && roll < 0.05) {
          const cand =
            makers.length && R() < 0.4
              ? makers[ri(makers.length)]!
              : pos[on[ri(on.length)]!]!;
          p = ri(96);
          q = cand;
        } else {
          p = ri(96);
          q = R() < 0.6 ? pool[ri(pool.length)]! : ri(96);
        }
        if (p === q || !legal(p, q)) continue;
        swap(p, q);
        undo = () => swap(p, q);
      }
      const nx = score();
      if (nx >= cur || R() < Math.exp((nx - cur) / T)) {
        cur = nx;
        if (cur > bestS + 1e-12) {
          bestS = cur;
          best = new Int32Array(at);
        }
      } else undo();
    }
    steps += n;
  }
  // a recruit's old place may now hold a normal Cog: that Cog is a spare
  const fin = new Int32Array(best);
  for (let p = 96; p < 108; p++) if (fin[p]! >= 0 && !pl[fin[p]!]) fin[p] = -1;
  return {
    at: best,
    rates: m.rates(fin),
    score: bestS,
    steps,
    ms: performance.now() - startAll,
  };
};
/** drags: a cycle of n places takes n - 1. A recruit costs one more, as its Cog must first go to a spare place. */
export const drags = (m: Model, at: Int32Array): number => {
  const same = (p: number) => at[p] === m.now[p];
  const where = new Map<number, number>();
  for (let p = 0; p < 228; p++) if (m.now[p]! >= 0) where.set(m.now[p]!, p);
  let n = 0;
  const seen = new Set<number>();
  for (let p = 0; p < 228; p++) {
    if (same(p) || seen.has(p)) continue;
    let q = p,
      len = 0,
      open = false;
    while (!seen.has(q)) {
      seen.add(q);
      len++;
      const it = at[q]!;
      if (it < 0) {
        open = true;
        break;
      }
      q = where.get(it)!;
    }
    n += open ? len - 1 : len - 1;
  }
  for (let p = 96; p < 108; p++) if (at[p]! >= 0 && !m.isP(at[p]!)) n++;
  return n;
};
