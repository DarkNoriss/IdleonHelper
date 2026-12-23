// PROTOTYPE (#373), throwaway: works out what the page prototype shows, from the 2026-12-22 Save,
// with the model of #367/#371. argv: save json, research.json, squares json, observations json, out file.
import { readFileSync, writeFileSync } from "node:fs";
import {
  bestLenses,
  bestShapes,
  cap,
  cover,
  DIM,
  EXP_SQ,
  g,
  insReq,
  kals,
  kb,
  lensesNow,
  lvNeed,
  lvReq,
  monoRate,
  multi,
  NEED,
  now,
  open,
  ownersNow,
  POLY,
  rate,
  sets,
  shapesNow,
  base,
  type Lens,
  type State,
} from "./model";
import { clone, worth } from "./sim";
const read = (i: number) => JSON.parse(readFileSync(process.argv[i]!, "utf8"));
const save = read(2),
  squares = read(4),
  occ = read(5);
const N = [6, 4, 4],
  own = ownersNow;
const score = (st: State, ls: Lens[], w: number[]) => {
  const K = kals(ls),
    b = kb(st, own),
    mr = monoRate(st, own);
  let v = rate(st, own, ls);
  for (const l of ls) if (l.t === 1) v += mr * w[l.o]! * (1 + K[l.o]! * b);
  return v;
};
const plan = (st: State, ls: Lens[]) => {
  const w = worth(st, own, 720, 24),
    cur = score(st, ls, w);
  const p = bestLenses(st, own, N, (o) => w[o]!, multi(st, own), cur * 1.001);
  return { ls: p.ls ?? ls, gain: (p.ls ? p.v : cur) / cur - 1 };
};
/** One day (24 hours of the game's clock) with a fixed layout. */
const day = (st: State, ls: Lens[], need: number) => {
  let t = 0,
    sum = 0;
  while (t < 24 - 1e-9) {
    const r = rate(st, own, ls),
      K = kals(ls),
      b = kb(st, own),
      mr = monoRate(st, own),
      ir = new Map<number, number>();
    for (const l of ls)
      if (l.t === 1) ir.set(l.o, (ir.get(l.o) ?? 0) + mr * (1 + K[l.o]! * b));
    let dt = Math.min(24 - t, (need - st.exp) / r);
    for (const [o, v] of ir)
      dt = Math.min(dt, (insReq(o, st.ins[o]!) - st.insx[o]!) / v);
    dt = Math.max(dt, 1e-7);
    t += dt;
    sum += r * dt;
    st.exp += r * dt;
    for (const [o, v] of ir) {
      st.insx[o]! += v * dt;
      if (st.insx[o]! >= insReq(o, st.ins[o]!) - 1e-6) {
        st.insx[o]! -= insReq(o, st.ins[o]!);
        st.ins[o]!++;
      }
    }
    if (st.exp >= need - 1) {
      st.exp -= need;
      st.lv++;
      need = lvReq(st.lv);
    }
  }
  return { sum, need };
};
type Snap = {
  lv: number;
  exp: number;
  need: number;
  rate: number;
  planRate: number;
  gain: number;
  ins: number[];
  insPct: number[];
  lenses: Lens[];
  proposed: Lens[];
};
const snap = (
  st: State,
  need: number,
  ls: Lens[],
  p: { ls: Lens[]; gain: number }
): Snap => ({
  lv: st.lv,
  exp: st.exp,
  need,
  rate: rate(st, own, ls),
  planRate: rate(st, own, p.ls),
  gain: p.gain,
  ins: st.ins.slice(),
  insPct: st.ins.map((l, o) => Math.min(1, st.insx[o]! / insReq(o, l))),
  lenses: ls,
  proposed: p.ls,
});
const st = clone(now),
  kept = clone(now),
  snaps: Snap[] = [],
  curve = [{ d: 0, plan: 0, kept: 0, rate: rate(now, own, lensesNow) }];
let ls = lensesNow,
  need = lvNeed,
  need2 = lvNeed,
  sum = 0,
  sum2 = 0;
for (let d = 0; d < 30; d++) {
  const p = plan(st, ls);
  if (d <= 8) snaps.push(snap(st, need, ls, p));
  ls = p.ls;
  const a = day(st, ls, need),
    b = day(kept, lensesNow, need2);
  need = a.need;
  need2 = b.need;
  sum += a.sum;
  sum2 += b.sum;
  curve.push({ d: d + 1, plan: sum, kept: sum2, rate: rate(st, own, ls) });
}
// The one-use `lenses` rule: today's rate first, the Monocles by worth
const w0 = worth(now, own, 720, 24);
const once = bestLenses(now, own, N, (o) => w0[o]!, multi(now, own) * 1000);
// Shapes, as #367
const cands = [0, 1, 2, 3].map((s) => sets(s, EXP_SQ, 2).max);
const sh = bestShapes(cands, EXP_SQ, (o) => rate(now, o, lensesNow));
const all = squares
  .map((_: unknown, i: number) => i)
  .filter((i: number) => squares[i].name !== "Name");
const shape = (s: number, p: { x: number; y: number; r: number }) => ({
  s,
  ...p,
  w: DIM[s]![0],
  h: DIM[s]![1],
  poly: POLY[s],
  touches: cover(s, p, all),
});
const text = (t: string) => t.replaceAll("_", " ").replace(/\s*@\s*/g, " ");
const out = {
  seen: save.seen,
  open: open(now.lv),
  perObservation: cap(now.lv),
  points: 11,
  rolls: save.R[7][2],
  observations: occ.slice(0, 43).map((o: string[], i: number) => ({
    o: i,
    name: text(o[0]!),
    need: NEED[i],
    map: +o[2]!,
    roll: +o[6]!,
    found: now.found[i],
    base: base(i),
  })),
  squares: all.map((i: number) => ({
    i,
    name: text(squares[i].name),
    max: squares[i].maxLv,
    lv: save.R[0][i],
    owner: own[i],
    exp: EXP_SQ.includes(i) || i === 91 || i === 92,
    text: text(squares[i].description).replace(
      /[{}$^|]/,
      String(squares[i].baseBonus)
    ),
  })),
  shapes: shapesNow.map((p, s) => shape(s, p)),
  proposedShapes: sh.pick.map((p, s) => shape(s, p ?? shapesNow[s]!)),
  shapeGain: sh.v / rate(now, own, lensesNow) - 1,
  once: { lenses: once.ls, rate: rate(now, own, once.ls!) },
  snaps,
  curve,
  g70: g(now, own, 70),
};
writeFileSync(process.argv[6]!, JSON.stringify(out));
for (const s of snaps)
  console.log(
    s.lv,
    Math.round(s.rate),
    "->",
    Math.round(s.planRate),
    s.gain.toFixed(4),
    JSON.stringify(s.proposed.map((l) => `${l.o}${"GMK"[l.t]}`))
  );
console.log(
  "shapes",
  out.shapeGain,
  JSON.stringify(sh.pick),
  "once",
  out.once.rate,
  JSON.stringify(once.ls),
  JSON.stringify(
    curve.map((c) => [
      c.d,
      +(c.plan / 1e9).toFixed(2),
      +(c.kept / 1e9).toFixed(2),
      +(c.rate / 1e6).toFixed(1),
    ])
  )
);
