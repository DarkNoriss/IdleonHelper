// PROTOTYPE (#367): plays the account forward by the formulas, moving Lenses by different rules.
// Hours are hours of the game's clock with the game open.
import {
  base,
  bestLenses,
  cap,
  g,
  kals,
  kb,
  lensesNow,
  lvNeed,
  lvReq,
  monoRate,
  multi,
  now,
  insReq,
  NEED,
  open,
  ownersNow,
  rate,
  show,
  near,
  type Lens,
  type State,
} from "./model";
const N = [6, 4, 4];
const f = (n: number) => (n / 1e9).toFixed(2);
export const clone = (s: State): State => ({
  ...s,
  ins: s.ins.slice(),
  insx: s.insx.slice(),
  found: s.found.slice(),
});

/** Best EXP rate for given Insight levels, Lenses free: Glasses filled by value for every Kaleidoscope placement near the best Observations. */
const fast = (st: State, own: number[]) => {
  const c = cap(st.lv),
    b = kb(st, own),
    g93 = g(st, own, 93);
  const obs: number[] = [];
  for (let o = 0; o < open(st.lv); o++)
    if (st.found[o] && st.lv >= NEED[o]!) obs.push(o);
  const val = (o: number) => base(o) * (1 + (g93 * st.ins[o]!) / 100);
  const top = obs
    .slice()
    .sort((x, y) => val(y) - val(x))
    .slice(0, 10);
  const V = top.map(val),
    pos = [...new Set(top.flatMap(near))].filter((o) => obs.includes(o));
  const K = new Int32Array(80),
    U = new Int32Array(80);
  let best = 0;
  const go = (i0: number, left: number) => {
    if (!left) {
      let a = N[0]!,
        s = 0;
      const used = new Set<number>();
      while (a > 0) {
        let bi = -1,
          bv = 0;
        for (let i = 0; i < top.length; i++) {
          if (used.has(i) || U[top[i]!]! >= c) continue;
          const v = V[i]! * (1 + K[top[i]!]! * b);
          if (v > bv) {
            bv = v;
            bi = i;
          }
        }
        if (bi < 0) break;
        used.add(bi);
        const q = Math.min(a, c - U[top[bi]!]!);
        s += q * bv;
        a -= q;
      }
      if (s > best) best = s;
      return;
    }
    for (let i = i0; i < pos.length; i++) {
      const o = pos[i]!;
      if (U[o]! >= c) continue;
      U[o]!++;
      for (const x of near(o)) K[x]!++;
      go(i, left - 1);
      U[o]!--;
      for (const x of near(o)) K[x]!--;
    }
  };
  go(0, N[2]!);
  return best * multi(st, own);
};

/** What one Insight EXP on each Observation is worth in Research EXP until the end, `every` hours before the next plan. */
export const worth = (
  st: State,
  own: number[],
  left: number,
  every: number
) => {
  const b0 = fast(st, own),
    r = monoRate(st, own) * 2 * (1 + 2 * kb(st, own));
  const w = new Array(80).fill(0);
  const t = clone(st);
  for (let o = 0; o < open(st.lv); o++) {
    if (!st.found[o] || st.lv < NEED[o]!) continue;
    let cost = -st.insx[o]!;
    for (let n = 1; n <= 8; n++) {
      cost += insReq(o, st.ins[o]! + n - 1);
      const time = Math.max(cost, 0) / r;
      if (time >= left) break;
      t.ins[o] = st.ins[o]! + n;
      w[o] = Math.max(
        w[o],
        ((fast(t, own) - b0) * (left - time)) / Math.max(cost, r * every, 1)
      );
    }
    t.ins[o] = st.ins[o]!;
  }
  return w as number[];
};

type Rule = {
  name: string;
  every: number;
  plan: boolean;
  finds?: number[];
  expFirst?: boolean;
  layout?: Lens[];
  look?: "moving" | "fixed";
  least?: number;
  queue?: boolean;
};
export const run = (
  rule: Rule,
  H: number,
  own: number[],
  marks: number[],
  log = false
) => {
  const st = clone(now);
  let ls: Lens[] = rule.layout ?? lensesNow,
    t = 0,
    sum = 0,
    next = 0,
    plans = 0,
    moves = 0,
    need = lvNeed,
    planMs = 0,
    maxMs = 0;
  const left = (t: number) =>
    rule.look === "moving"
      ? 720
      : rule.look === "fixed"
        ? 720 - ((t + 1e-6) % 720)
        : H - t;
  let ready = 24 * 1.3,
    cpu = 0;
  const out: string[] = [],
    finds = (rule.finds ?? []).map((d, i) => ({ t: d * 24, o: 26 + i }));
  while (t < H - 1e-9) {
    for (const x of finds) if (x.t <= t + 1e-9) st.found[x.o] = true;
    if (rule.queue) {
      const o = st.found.findIndex((v, i) => !v && i < open(st.lv));
      if (o < 0) ready = t + 24 * 2.5;
      else if (t >= ready - 1e-9) {
        st.found[o] = true;
        ready = t + 24 * (o < 28 ? 1.3 : 2.5);
      }
    }
    if (rule.plan && t >= next - 1e-9) {
      const p0 = performance.now(),
        c0 = process.cpuUsage().user,
        k1 = rule.expFirst ? 1000 : 1;
      const w = worth(st, own, left(t), Math.min(rule.every, left(t))),
        m = multi(st, own),
        mr = monoRate(st, own),
        K = kals(ls),
        b = kb(st, own);
      let cur = rate(st, own, ls) * k1;
      for (const l of ls)
        if (l.t === 1) cur += mr * w[l.o]! * (1 + K[l.o]! * b);
      const p = bestLenses(
        st,
        own,
        N,
        (o) => w[o]!,
        m * k1,
        cur * (rule.expFirst ? 1 + 1e-9 : (rule.least ?? 1.0001))
      );
      const ms = performance.now() - p0;
      cpu = Math.max(cpu, (process.cpuUsage().user - c0) / 1000);
      planMs += ms;
      maxMs = Math.max(maxMs, ms);
      plans++;
      if (p.ls) {
        let same = 0;
        const old = ls.map((l) => `${l.o}/${l.t}`);
        for (const l of p.ls) {
          const i = old.indexOf(`${l.o}/${l.t}`);
          if (i >= 0) {
            same++;
            old.splice(i, 1);
          }
        }
        moves += ls.length - same;
        ls = p.ls;
        if (log)
          out.push(
            `    h${t.toFixed(1)} moved ${14 - same}: ${show(ls)}  rate ${(rate(st, own, ls) / 1e6).toFixed(2)}M`
          );
      }
      next = t + rule.every;
    }
    const r = rate(st, own, ls),
      K = kals(ls),
      b = kb(st, own),
      mr = monoRate(st, own);
    const ir = new Map<number, number>();
    for (const l of ls)
      if (l.t === 1) ir.set(l.o, (ir.get(l.o) ?? 0) + mr * (1 + K[l.o]! * b));
    let dt = Math.min(H - t, (need - st.exp) / r);
    if (rule.plan) dt = Math.min(dt, Math.max(next - t, 1e-6));
    for (const m of marks) if (m > t + 1e-9) dt = Math.min(dt, m - t);
    for (const x of finds) if (x.t > t + 1e-9) dt = Math.min(dt, x.t - t);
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
      if (log) out.push(`    h${t.toFixed(1)} level ${st.lv}`);
    }
    if (marks.some((m) => Math.abs(m - t) < 1e-6))
      out.push(
        `    at ${Math.round(t)} h: ${f(sum)}G, rate ${(rate(st, own, ls) / 1e6).toFixed(2)}M, level ${st.lv}`
      );
  }
  console.log(
    `${rule.name} over ${H} h: ${f(sum)}G, end rate ${(rate(st, own, ls) / 1e6).toFixed(2)}M, level ${st.lv}, Insight levels +${st.ins.reduce((a, b) => a + b, 0) - now.ins.reduce((a, b) => a + b, 0)}, plans ${plans}, Lens moves ${moves}, plan ${Math.round(planMs / Math.max(1, plans))} ms avg ${Math.round(maxMs)} max, ${Math.round(cpu)} max cpu, found ${st.found.filter(Boolean).length}`
  );
  if (out.length) console.log(out.join("\n"));
  return Object.assign(new Number(sum), { st, ls }) as unknown as number & {
    st: State;
    ls: Lens[];
  };
};
if (import.meta.main) {
  for (const [H, everys] of [
    [24, [1e9, 8, 1]],
    [168, [1e9, 24, 4]],
    [720, [1e9, 168, 24, 8]],
  ] as [number, number[]][]) {
    const a = run(
      { name: "as placed", every: 1e9, plan: false },
      H,
      ownersNow,
      []
    );
    for (const e of everys)
      console.log(
        "   gain",
        (
          (+run(
            {
              name: e > 1e6 ? "one plan" : `every ${e} h`,
              every: e,
              plan: true,
            },
            H,
            ownersNow,
            [],
            e > 100 || (H === 720 && e === 24)
          ) /
            +a -
            1) *
          100
        ).toFixed(1) + "%"
      );
  }
}
