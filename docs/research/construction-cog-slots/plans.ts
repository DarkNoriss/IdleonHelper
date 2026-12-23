// Plans over 30 and 90 days. bun plans.ts <save> <ms per board>
// Kept simple: the layout of day 0 stays, a day is one step, Cogs and Buildings are always handled in time, salts are free.
import { anneal } from "../construction-solver-gap/anneal";
import { hits, loadSave, makeModel, rng, smallPct, type Cog } from "../construction-solver-gap/model";
import { owned, split, today, type Own } from "./columns";
import { price } from "./state";
const file = process.argv[2]!, ms = Number(process.argv[3] ?? 4000);
const raw = JSON.parse(await Bun.file(file).text());
const T = raw.TowerInfo as number[], DB = raw.PlayerDATABASE;
const lvOf = (n: string) => { const p = DB[n]; return { L: p.Lv0[8] as number, x: p.Exp0[8] as number }; };
const expReq = (l: number) => (((10 + l ** 2.81 + 4 * l) * 1.003 ** l - 6) / 2.35) * (1 + l ** 1.72 / 300); // N.js, Construction, level 71 up
const NEED: Record<number, [number, number, number]> = { 9: [5, 1.365, 280], 10: [100, 1.33, 280], 11: [700, 1.276, 280], 12: [5000, 1.246, 280], 13: [4e4, 1.23, 280], 14: [125e3, 1.222, 280], 15: [4e5, 1.22, 280], 16: [1e6, 1.21, 280], 17: [3.5e6, 1.4, 280], 19: [250, 1.15, 310] };
const TRIM = 26.25, SLOTS = 4, GA = 2.6, GC = 2.6 * 0.85, GB = 2.6 * 0.7; // growth of a, c, b0 with the level (GA read from three Saves)

/** 1,000 Ultis by the game's rules (#465): only those with a shape and g, e or f are kept, the best of each. */
const ultis = (n: number, seed: number): Cog[] => {
  const R = rng(seed), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), out: Cog[] = [];
  for (let i = 0; i < n; i++) if (R() < 0.1) {
    const h = R() < 0.6 ? (R() < 0.25 ? "up" : R() < 0.334 ? "down" : R() < 0.5 ? "left" : "right") : R() < 0.4 ? "row" : R() < 0.8 ? "column" : "corners";
    const k = R() < 0.5 ? "e" : R() < 0.3 ? "g" : R() < 0.3 ? "f" : "j";
    if (k !== "j") out.push({ h, [k]: ri(20, 65) });
  }
  return out;
};
const boardOf = async (extra: Cog[], w: [number, number, number] | null, ten: boolean) => {
  const s = await loadSave(file), room: number[] = [];
  for (let i = 108; i < 228; i++) { const c = s.M[i] ?? {}; if (s.O[i] === "Blank" || (!s.O[i]!.startsWith("CogSm") && !c.h)) room.push(i); }
  const best = [...extra].sort((x, y) => (y.g ?? 0) * 3 + (y.e ?? 0) + (y.f ?? 0) - (x.g ?? 0) * 3 - (x.e ?? 0) - (x.f ?? 0));
  best.slice(0, room.length).forEach((c, i) => { s.O[room[i]!] = "Cog3X"; s.M[room[i]!] = c; });
  const m = makeModel(s), ref = m.rates(m.now);
  const rec = ten ? [96, 97, 99, 102, 103, 104, 105, 107] : [];
  const at = w ? anneal(m, { w: { build: w[0] + 1e-6, exp: w[1] + 1e-6, flaggy: w[2] + 1e-6 }, ref, ms, seed: 7, restarts: 40, movePlayers: true, moveSquares: true, recruits: rec }).at : m.now;
  // per character: its base numbers and the boosts of its place
  let D = 0; for (let p = 0; p < 96; p++) if (at[p]! >= 0) D += s.M[at[p]!]!.d ?? 0;
  const ch: { n: string; a: number; b: number; c: number; E: number; F: number; G: number }[] = [];
  for (let p = 0; p < 108; p++) {
    const it = at[p]!; if (it < 0 || !m.isP(it)) continue;
    let E = 0, F = 0, G = 0;
    if (p < 96) for (let q = 0; q < 96; q++) { const o = at[q]!; if (o >= 0 && s.M[o]!.h && hits(s.M[o]!.h, q, p)) { const c = s.M[o]!; E += c.e ?? 0; F += c.f ?? 0; G += c.g ?? 0; } }
    ch.push({ n: s.O[it]!.slice(7), a: p < 96 ? s.M[it]!.a! : 0, b: m.baseB.get(it)!, c: p < 96 ? s.M[it]!.c! : 0, E: 1 + E / 100, F: 1 + F / 100, G: 1 + G / 100 });
  }
  return { ch, D: 1 + D / 100, gem: 1 + 0.5 * (s.gem[118] ?? 0), O: s.O, U: s.U };
};
type Board = Awaited<ReturnType<typeof boardOf>>;
const smallNew = (R: () => number) => { let n = R() < 0.5 ? 1 : 0; while (n < 9 && R() < 0.5) n++; return smallPct("CogSm" + "_ab"[(R() * 3) | 0] + n)!; };
/** w: weights of the columns [build, exp, flaggy]; onlyC: fixed number of Flaggy cogs; null keeps today's columns. */
const run = (b: Board, w: number[] | null, onlyC: number | undefined, days: number, seed: number, cogs: boolean, given = 0) => {
  const R = rng(seed), own: Own = owned(b.O), t = today(b.O), U = b.U.slice(96, 120).map((x) => (x === -11 ? Infinity : x));
  for (let n = 19; n < 19 + given; n++) U[n] = Infinity; // places given for free, to measure what they are worth
  const lv = b.ch.map((c) => ({ ...lvOf(c.n), L0: lvOf(c.n).L }));
  const built = new Map(Object.keys(NEED).map((k) => [Number(k), T[27 + Number(k)]!])), prog = new Map([...built.keys()].map((k) => [k, T[66 + k]!]));
  let start = 0; for (const v of built.values()) start += v;
  let first = Infinity, rate0 = [0, 0, 0];
  for (let day = 0; day < days; day++) {
    const open = U.filter((x) => x === Infinity).length;
    const f = w ? split(own, open, w, onlyC).r.map((v, i) => v / t[i]!) : [1, 1, 1];
    let build = 0, flag = 0, exp = 0;
    b.ch.forEach((c, i) => {
      const g = lv[i]!.L / lv[i]!.L0;
      build += c.a * c.E * g ** GA * f[0]!; flag += c.c * c.G * g ** GC * f[2]! * b.gem;
      const x0 = c.b * c.F * b.D * g ** GB * f[1]!; exp += x0; const x = x0 * 24;
      const l = lv[i]!; l.x += x; for (let q; l.L > 70 && l.x >= (q = expReq(l.L)); ) { l.x -= q; l.L++; }
    });
    if (day === 0) rate0 = [build, exp, flag];
    // Flags: the four cheapest locked places, each at the full rate
    let k = 0; for (let n = 0; n < 24 && k < 4; n++) if (U[n] !== Infinity) { k++; U[n]! += flag * 24; if (U[n]! >= price(n)) { U[n] = Infinity; first = Math.min(first, day + 1); } }
    // Buildings: the cheapest next level in each Trimmed slot, one slot per Building
    const busy = new Map<number, number>();
    for (let sl = 0; sl < SLOTS; sl++) {
      let left = 24;
      while (left > 1e-9) {
        let bi = -1, bt = Infinity;
        for (const [i, [base, gr, cap]] of NEEDS) { if ((busy.has(i) && busy.get(i) !== sl) || built.get(i)! >= cap) continue; const h = Math.max(0, base * gr ** built.get(i)! - prog.get(i)!) / (build * TRIM); if (h < bt) { bt = h; bi = i; } }
        if (bi < 0) break;
        busy.set(bi, sl);
        if (bt <= left) { left -= bt; built.set(bi, built.get(bi)! + 1); prog.set(bi, 0); } else { prog.set(bi, prog.get(bi)! + left * build * TRIM); left = 0; }
      }
    }
    if (cogs) for (let q = 0; q < 2; q++) { const x = smallNew(R); own[x.kind].push(x.pct); own[x.kind].sort((x, y) => y - x); }
  }
  let end = 0; for (const v of built.values()) end += v;
  const open = U.filter((x) => x === Infinity).length, f = w ? split(own, open, w, onlyC).r : null;
  return { open, first, levels: end - start, best: Math.max(...lv.map((l) => l.L)), sumLv: lv.reduce((s, l) => s + l.L - l.L0, 0), f20: U[19] === Infinity ? 1 : U[19]! / price(19), rate0, lv, cols: f };
};
const NEEDS = Object.entries(NEED).map(([k, v]) => [Number(k), v] as const);
console.log("expReq check", expReq(4481), DB.NotesMiner2.ExpReq0[8], expReq(3047), DB.NotesPepega.ExpReq0[8]);
const PLANS: [string, [number, number, number] | null, number[] | null, number | undefined][] = [
  ["as today", null, null, undefined],
  ["Flags only", [0.01, 0.01, 1], [0.01, 0.01, 1], undefined],
  ["Flags first (4:1:1)", [1, 1, 4], [1, 1, 4], undefined],
  ["balanced (1:1:1)", [1, 1, 1], [1, 1, 1], undefined],
  ["build and EXP, 1 Flaggy cog", [1, 1, 0.1], [1, 1, 0], 1],
  ["build and EXP, no Flaggy cog", [1, 1, 0], [1, 1, 0], 0],
  ["build first (4:1:1)", [4, 1, 1], [4, 1, 1], undefined],
  ["EXP first (4:1:1)", [1, 4, 1], [1, 4, 1], undefined],
];
for (const [set, extra, ten] of [["Cogs owned, today's 2 characters", [], false], ["Cogs owned, 10 characters", [], true], ["1,000 Ultis collected, 10 characters", ultis(1000, 3), true]] as [string, Cog[], boolean][]) {
  console.log("##", set, "| Ultis with g:", extra.filter((c) => c.g).length);
  let ref: number[] | null = null;
  for (const [name, bw, cw, onlyC] of PLANS) {
    const b = await boardOf(extra, bw, bw ? ten : false);
    for (const days of [30, 90]) {
      const N = 20, rs = Array.from({ length: N }, (_, i) => run(b, cw, onlyC, days, 100 + i, true)), av = (g: (r: (typeof rs)[number]) => number) => rs.reduce((s, r) => s + g(r), 0) / N;
      if (days === 30) { ref ??= rs[0]!.rate0; }
      const f = rs.map((r) => r.first).sort((x, y) => x - y);
      console.log(name.padEnd(30), days, "d | start build/EXP/Flaggy x", rs[0]!.rate0.map((v, i) => (v / ref![i]!).toFixed(2)).join("/"), "| places", av((r) => r.open).toFixed(1), "20th", av((r) => r.f20 * 100).toFixed(0) + "%", "first at day", f[N / 2], "| Building levels +" + av((r) => r.levels).toFixed(1), "| best level", av((r) => r.best).toFixed(0), "levels of all +" + av((r) => r.sumLv).toFixed(0));
    }
    // long run for the 20th and later places
    const r = run(b, cw, onlyC, 1500, 100, true); console.log("   ".padEnd(30), "first place at day", r.first, "after 1500 days open", r.open, "best level", r.best);
  }
}
console.log("## what free places would be worth: 10 characters, 90 days");
for (const [name, bw, cw, onlyC] of [PLANS[3]!, PLANS[5]!]) {
  const b = await boardOf([], bw, true);
  for (const given of [0, 1, 2, 5]) { const N = 20, rs = Array.from({ length: N }, (_, i) => run(b, cw, onlyC, 90, 100 + i, true, given)); console.log(name.padEnd(30), "given", given, "Building levels +" + (rs.reduce((s, r) => s + r.levels, 0) / N).toFixed(1), "best level", (rs.reduce((s, r) => s + r.best, 0) / N).toFixed(0)); }
}
