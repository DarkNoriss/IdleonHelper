// PROTOTYPE (#544): the rule of play chosen anew each Turn by simulated games from the state on the screen.
// bun live.ts <now|after|rich> <hpMul> <fixed|turn|table|race> <games> <seed0> [scale of the simulation]
import { deal, kitOf, marks, multOf, addOf, Rng, type Kit } from "./game";
export type St = { hp: number; lives: number; blocks: number; golden: number; uses: number; add: number; crowns: number };
export type R = { stop: number; spend: boolean; gold: boolean; btn: 0 | 1 | 2; quiet?: number };
export const name = (r: R) => `${r.stop}${r.spend ? "b" : ""}${r.gold ? "g" : ""}${["", "B", "L"][r.btn]}${r.quiet ? "q" + r.quiet : ""}`;
/** Plays one Turn in place; true while the game goes on or is won. */
export const turn = (k: Kit, s: St, gm0: number, rule0: R, r: Rng): number => {
  const quiet = !!rule0.quiet && s.lives > 1, rule: R = quiet ? { stop: rule0.quiet!, spend: false, gold: false, btn: 0 } : rule0;
  let gm = gm0, plain = k.T - gm, mines = Math.min(k.M, plain), sum = 0, prod = 1, n = 0, safe = 0, full = 1, hit = 0;
  const last = s.lives <= 1 ? k.last : 1;
  if (rule.btn === 1 || (rule.btn === 2 && s.lives <= 1)) for (let b = 0; s.uses > 0 && mines > 0; b++) { s.uses--; mines--; plain--; n++; if (r.next() < Math.min(0.7, 0.2 + 0.15 * b)) break; }
  for (;;) {
    if (plain + gm === 0) break;
    if (safe >= rule.stop && hit > 0 && !(rule.spend && s.blocks > 0)) break;
    if (gm > 0 && !quiet && (rule.gold || safe + gm >= rule.stop || plain === mines)) { gm--; s.golden--; }
    else if (plain === 0) { gm--; s.golden--; }
    else {
      const mine = r.next() * plain < mines; plain--;
      if (mine) {
        mines--;
        if (s.blocks > 0) { s.blocks--; n++; hit = sum * prod * s.add * (1 + n * k.combo) * full * last; if (hit >= s.hp) break; continue; }
        s.lives--; if (s.lives === 1 && k.overtime) s.blocks = 1; return -1;
      }
    }
    safe++; n++;
    const t = deal(k, r);
    if (t >= 200) s.add += addOf(t); else if (t >= 100) prod *= multOf(t); else sum += t;
    if (k.crownOdds && r.next() < k.crownOdds && ++s.crowns === 3) { s.crowns = 0; full *= k.crown; }
    hit = sum * prod * s.add * (1 + n * k.combo) * full * last;
    if (hit >= s.hp) break;
  }
  s.hp -= hit; return hit;
};
/** Plays to the end: 1 if won, else a little for the share done. */
const run = (k: Kit, s0: St, gm: number, a: R, b: R, r: Rng): number => {
  const s = { ...s0 }; turn(k, s, gm, a, r); let t = 0;
  while (s.hp > 0 && s.lives > 0 && t++ < 1000) turn(k, s, marks(k, s.golden, r), b, r);
  return s.hp <= 0 ? 1 : 0.02 * Math.max(0, 1 - s.hp / s0.hp) ** 4;
};
const STOPS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 24];
export const rules = (k: Kit, s: St): R[] => STOPS.filter((x) => x <= k.T - k.M).flatMap((stop) => (s.blocks || k.overtime ? [false, true] : [false]).flatMap((spend) => (s.golden ? [false, true] : [false]).flatMap((gold) => (s.uses ? [0, 1, 2] as const : [0] as const).map((btn) => ({ stop, spend, gold, btn })))));
const race = (k: Kit, s: St, gm: number, xs: { a: R; b: R }[], sizes: number[], keep: number[], seed: number) => {
  let f = xs.map((x) => ({ ...x, v: 0 }));
  sizes.forEach((g, i) => { for (const x of f) { let v = 0; for (let n = 0; n < g; n++) v += run(k, s, gm, x.a, x.b, new Rng(seed + n)); x.v = v / g; } f = f.sort((p, q) => q.v - p.v).slice(0, keep[i]!); });
  return f[0]!;
};
/** The best rule for the rest of the game, then the best rule for this Turn if the rest goes by that one. */
export const choose = (k: Kit, s: St, gm: number, seed: number, scale = 1, two = true): R => {
  const z = (n: number) => Math.max(20, Math.round(n * scale));
  const b = race(k, s, gm, rules(k, s).flatMap((x) => (k.add && s.lives > 1 && x.btn < 2 ? [x, { ...x, quiet: 1 }, { ...x, quiet: 2 }] : [x])).map((x) => ({ a: x, b: x })), [z(60), z(250), z(1000)], [16, 5, 1], seed);
  if (!two) return b.a;
  return race(k, s, gm, rules(k, s).filter((x) => x.btn < 2).map((a) => ({ a, b: b.b })), [z(60), z(250), z(1000)], [16, 5, 1], seed + 5e5).a;
};
export const start = (k: Kit, hp: number): St => ({ hp, lives: k.lives, blocks: k.blocks, golden: k.golden, uses: k.uses, add: 1, crowns: 0 });
/** Chance by `policy` over n games, with the seconds a choice took. */
export const measure = (k: Kit, hp: number, n: number, seed0: number, policy: (s: St, gm: number, seed: number) => R) => {
  let won = 0, turns = 0, ms = 0, worst = 0;
  for (let g = 0; g < n; g++) {
    const r = new Rng(7e6 + seed0 + g), s = start(k, hp);
    while (s.hp > 0 && s.lives > 0) { const gm = marks(k, s.golden, r), t = performance.now(); const rule = policy(s, gm, (seed0 + g) * 1000 + turns); const d = performance.now() - t; ms += d; if (d > worst) worst = d; turn(k, s, gm, rule, r); turns++; }
    if (s.hp <= 0) won++;
  }
  return { won, n, turns: turns / n, ms: ms / turns, worst };
};
// ---- the table: what a Turn does is sampled once per rule, then worked back over the HP. No additives, no Blue Crowns.
export const table = (k: Kit, H: number, NH: number, samples: number) => {
  const B = Math.max(k.blocks, k.overtime), G = k.golden, U = k.uses, step = H / (NH - 1);
  const at = (l: number, b: number, g: number, u: number) => ((l * (B + 1) + b) * (G + 1) + g) * (U + 1) + u;
  const V = Array.from({ length: at(k.lives, B, G, U) + 1 }, () => new Float32Array(NH)), P = V.map(() => new Uint8Array(NH));
  const kinds: { rules: R[] }[] = [];
  for (let l = 1; l <= k.lives; l++) for (let b = 0; b <= B; b++) for (let g = 0; g <= G; g++) for (let u = 0; u <= U; u++) {
    const me = at(l, b, g, u), rs = rules(k, { hp: 0, lives: l, blocks: b, golden: g, uses: u, add: 1, crowns: 0 }).filter((x) => x.btn < 2), v = V[me]!, p = P[me]!;
    kinds[me] = { rules: rs };
    const hits: Float32Array[] = [], to: Int32Array[] = [];
    for (const rule of rs) { const h = new Float32Array(samples), t = new Int32Array(samples); for (let i = 0; i < samples; i++) { const r = new Rng(99 + i), s = { hp: 1e30, lives: l, blocks: b, golden: g, uses: u, add: 1, crowns: 0 }; h[i] = turn(k, s, marks(k, g, r), rule, r); t[i] = s.lives ? at(s.lives, s.blocks, s.golden, s.uses) : -1; } hits.push(h); to.push(t); }
    v[0] = 1;
    for (let i = 1; i < NH; i++) { let best = -1, bi = 0; for (let q = 0; q < rs.length; q++) { const h = hits[q]!, t = to[q]!; let x = 0; for (let j = 0; j < samples; j++) { if (h[j]! < 0) { if (t[j]! >= 0) x += V[t[j]!]![i]!; } else { const y = i - h[j]! / step; if (y <= 0) x++; else { const lo = y | 0; const w = V[t[j]!]!; x += w[lo]! + (y - lo) * (w[Math.min(i, lo + 1)]! - w[lo]!); } } } if (x > best) { best = x; bi = q; } } v[i] = best / samples; p[i] = bi; }
  }
  return { value: V[at(k.lives, k.blocks, G, U)]!, pick: (s: St): R => { const m = at(s.lives, s.blocks, s.golden, s.uses); return kinds[m]!.rules[P[m]![Math.max(1, Math.min(NH - 1, Math.round(s.hp / step)))]!]!; } };
};
export const KITS: Record<string, () => { k: Kit; hp: number }> = {
  now: () => ({ k: kitOf(L, 3), hp: 1 }), after: () => ({ k: kitOf(A, 4), hp: 1 }), rich: () => ({ k: kitOf(X, 5, 0), hp: 1 }),
};
const L = JSON.parse(await Bun.file("levels.json").text()) as number[];
const A = L.slice(); for (const [i, n] of [[0, 5], [1, 1], [2, 2], [3, 16], [4, 23], [7, 25], [8, 2], [9, 13], [11, 4], [12, 1], [13, 3], [16, 1]] as const) A[i]! += n;
// A later account: more of everything, with additives, Blue Crowns, two Blocks and four uses of the button
const X = A.slice(); X[1]! += 3; X[2]! += 4; X[8]! += 3; X[9]! += 15; X[10] = 2; X[12] = 4; X[13] = 30; X[14] = 40; X[15] = 20; X[16] = 4; X[17] = 3; X[18] = 30; X[19] = 1;
