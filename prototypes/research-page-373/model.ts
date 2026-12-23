// PROTOTYPE (#367), throwaway. The Research formulas of #363, written from the game's N.js, on one
// real Save, with exact searches for Lenses and Grid shapes.
import { readFileSync } from "node:fs";
import { setPriority } from "node:os";
setPriority(19);

export type Lens = { o: number; t: number }; // t: 0 Magnifying Glass, 1 Optical Monocle, 2 Kaleidoscope
export type State = {
  lv: number;
  exp: number;
  ins: number[];
  insx: number[];
  found: boolean[];
  grid: number[];
};
export type Shape = { x: number; y: number; r: number };

export const PCT = [25, 15, 50, 20, 20, 35, 25, 30, 35, 60];
export const BASE: Record<number, number> = {
  31: 5,
  50: 5,
  51: 5,
  52: 10,
  68: 1,
  70: 12,
  72: 5,
  90: 1,
  91: 1,
  92: 25,
  93: 4,
  94: 1,
  110: 50,
  112: 5,
  125: 5,
};
export const EXP_SQ = [31, 50, 51, 52, 68, 70, 72, 90, 93, 94, 110, 112, 125];
export const ALL = 1.06; // King Doot with square 173, one cloud
const START = [109, 110, 129, 130];

export const open = (L: number) =>
  Math.min(
    43,
    5 * Math.floor((L + 10) / 10) -
      Math.floor(L / 20) -
      Math.floor(L / 30) -
      Math.floor(L / 50)
  );
export const cap = (L: number) =>
  Math.min(4, 1 + +(L >= 40) + +(L >= 70) + +(L >= 120));
// Level a Lens needs on each Observation (Occurrences[o][1], #366)
export const NEED = [
  1, 3, 5, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 27, 30, 31, 34, 37, 40, 42, 45,
  48, 50, 52, 55, 57, 60, 63, 66, 70, 72, 74, 76, 78, 80, 82, 84, 87, 90, 92,
  94, 97, 100,
];
export const base = (o: number) =>
  (4 + o / 2 + Math.floor(o / 4)) * (1 + o ** (1 + (o / 15) * 0.4) / 10) +
  o ** 1.5 +
  1.5 * o;
export const insReq = (o: number, l: number) =>
  (2 + 0.7 * o) * (1.75 + o / 200) ** l * (1 + o ** 2 / 100) + l;
export const lvReq = (L: number) =>
  10 * Math.max(0, L - 1) +
  10 * (1 + L ** (1 + 0.04 * L) / 10) * 1.1 ** L * 1.01 ** Math.max(0, L - 20);
export const near = (o: number) =>
  [
    o % 8 !== 7 ? o + 1 : -1,
    o % 8 ? o - 1 : -1,
    o > 7 ? o - 8 : -1,
    o < 72 ? o + 8 : -1,
  ].filter((n) => n >= 0);

const snap = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const R = snap.R;
export const now: State = {
  lv: snap.lv,
  exp: snap.exp,
  ins: R[4].slice(0, 43),
  insx: R[3].slice(0, 43),
  found: R[2].slice(0, 43).map((v: number) => v >= 1),
  grid: R[0],
};
export const lvNeed = snap.req as number;
export const crowns = R[11].length as number;
const stickers = R[9][1] * 5;
export const ownersNow = R[1] as number[];
export const lensesNow: Lens[] = [];
for (let k = 0; k < 14; k++)
  lensesNow.push({ o: R[5][4 * k + 2], t: R[5][4 * k + 3] });
export const shapesNow: Shape[] = [0, 1, 2, 3].map((s) => ({
  x: R[6][4 * s],
  y: R[6][4 * s + 1],
  r: R[6][4 * s + 2],
}));

export const g = (st: State, own: number[], i: number) =>
  BASE[i]! *
  (st.grid[i] ?? 0) *
  (1 + (own[i]! >= 0 ? PCT[own[i]!]! : 0) / 100) *
  ALL;
const totIns = (st: State) =>
  st.ins.slice(0, open(st.lv)).reduce((a, b) => a + (b >= 1 ? b : 0), 0);
const nFound = (st: State) =>
  st.found.slice(0, open(st.lv)).filter(Boolean).length;
const gridSum = (st: State, own: number[]) =>
  stickers * (1 + (g(st, own, 68) * crowns) / 100) +
  g(st, own, 31) +
  g(st, own, 50) +
  g(st, own, 51) +
  g(st, own, 90) +
  g(st, own, 110) +
  g(st, own, 94) * totIns(st) +
  g(st, own, 112) * nFound(st);
const outer = (st: State, own: number[]) =>
  (1 + g(st, own, 70) / 100) * (1 + 0.4 * (1 + g(st, own, 125) / 100));

export const kb = (st: State, own: number[]) =>
  (36 + g(st, own, 52) + g(st, own, 72)) / 100;
export const kals = (ls: Lens[]) => {
  const k = new Array(80).fill(0);
  for (const l of ls)
    if (l.t === 2 && l.o >= 0) for (const n of near(l.o)) k[n]++;
  return k as number[];
};
export const raw = (st: State, own: number[], ls: Lens[]) => {
  const K = kals(ls),
    b = kb(st, own),
    g93 = g(st, own, 93);
  let s = 0;
  for (const l of ls)
    if (l.t === 0 && l.o >= 0 && l.o < open(st.lv))
      s += base(l.o) * (1 + (g93 * st.ins[l.o]!) / 100) * (1 + K[l.o]! * b);
  return s;
};
// Calibration (#365): the additive part is 1 + 1639/100 at the layout on screen, the whole rate 13,305,367.
export const OTHER = 1639 - gridSum(now, ownersNow);
const REST =
  13305367 /
  (raw(now, ownersNow, lensesNow) * (1 + 16.39) * outer(now, ownersNow));
export const multi = (st: State, own: number[]) =>
  (1 + (OTHER + gridSum(st, own)) / 100) * outer(st, own) * REST;
export const rate = (st: State, own: number[], ls: Lens[]) =>
  raw(st, own, ls) * multi(st, own);
export const monoRate = (st: State, own: number[]) =>
  3 * (1 + (g(st, own, 91) + g(st, own, 92)) / 100) * 1.35;

// ── Grid shapes ─────────────────────────────────────────────────────────────
const toolbox = JSON.parse(readFileSync(process.argv[3]!, "utf8")); // the game's CustomLists.Research
export const POLY = (toolbox[0] as string[]).map((p) =>
  p.split(";").map((q) => q.split(",").map(Number))
);
export const DIM = (toolbox[1] as string[]).map((p) =>
  p.split(",").map(Number)
);
const verts = (s: number, p: Shape) => {
  const [w, h] = DIM[s]!,
    cx = w! / 2,
    cy = h! / 2,
    a = 0.01745329251994278 * p.r;
  return POLY[s]!.map(([x, y]) => [
    Math.round(cx + p.x + (x! - cx) * Math.cos(a) - (y! - cy) * Math.sin(a)),
    Math.round(cy + p.y + (x! - cx) * Math.sin(a) + (y! - cy) * Math.cos(a)),
  ]);
};
const inside = (px: number, py: number, v: number[][]) => {
  let c = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++)
    if (
      v[i]![1]! > py !== v[j]![1]! > py &&
      px <
        ((v[j]![0]! - v[i]![0]!) * (py - v[i]![1]!)) / (v[j]![1]! - v[i]![1]!) +
          v[i]![0]!
    )
      c = !c;
  return c;
};
export const cover = (s: number, p: Shape, squares: number[]) => {
  const v = verts(s, p);
  return squares.filter((i) =>
    [0, 1, 2, 3].some((t) =>
      inside(
        15 + 30 * (i % 20) + 3 + 21 * (t % 2),
        24 + 30 * Math.floor(i / 20) + 3 + 21 * (t >> 1),
        v
      )
    )
  );
};
/** Every distinct set of `squares` a shape can touch, without the ones inside a bigger set. */
export const sets = (
  s: number,
  squares: number[],
  step: number,
  angles = [0]
) => {
  const seen = new Map<number, Shape>();
  const [w, h] = DIM[s]!;
  for (const r of angles)
    for (let x = 10; x + w! <= 616; x += step)
      for (let y = 20; y + h! <= 375; y += step) {
        let m = 0;
        for (const i of cover(s, { x, y, r }, squares))
          m |= 1 << squares.indexOf(i);
        if (m && !seen.has(m)) seen.set(m, { x, y, r });
      }
  const all = [...seen.keys()];
  return {
    all: all.length,
    max: all
      .filter((m) => !all.some((n) => n !== m && (n & m) === m))
      .map((m) => ({ m, p: seen.get(m)! })),
  };
};
/** The best owners over every combination of sets. A shared square goes to the stronger shape: the move order can always give it that. */
export const bestShapes = (
  cands: { m: number; p: Shape }[][],
  squares: number[],
  score: (own: number[]) => number
) => {
  const order = cands.map((_, s) => s).sort((a, b) => PCT[b]! - PCT[a]!);
  const best = { v: -1, own: [] as number[], pick: [] as (Shape | null)[] };
  const own = new Array(240).fill(-1),
    pick: (Shape | null)[] = cands.map(() => null);
  let evals = 0;
  const go = (k: number, taken: number) => {
    if (k === order.length) {
      evals++;
      const v = score(own);
      if (v > best.v)
        Object.assign(best, { v, own: own.slice(), pick: pick.slice() });
      return;
    }
    const s = order[k]!;
    const used = new Set<number>();
    for (const c of cands[s]!) {
      const m = c.m & ~taken;
      if (used.has(m)) continue;
      used.add(m);
      for (let i = 0; i < squares.length; i++)
        if ((m >> i) & 1) own[squares[i]!] = s;
      pick[s] = c.p;
      go(k + 1, taken | m);
      for (let i = 0; i < squares.length; i++)
        if ((m >> i) & 1) own[squares[i]!] = -1;
    }
  };
  go(0, 0);
  return { ...best, evals };
};

// ── Lenses ──────────────────────────────────────────────────────────────────
/**
 * The best places for a fixed number of each Lens, exact: every placement of the Kaleidoscopes, then a
 * table over the Observations for the other two kinds. `mono(o)` is what one Monocle's Insight EXP on o is worth.
 */
export const bestLenses = (
  st: State,
  own: number[],
  n: number[],
  mono: (o: number) => number = () => 0,
  wGlass = 1,
  atLeast = -1
) => {
  const obs: number[] = [];
  for (let o = 0; o < open(st.lv); o++)
    if (st.found[o] && st.lv >= NEED[o]!) obs.push(o);
  const c = cap(st.lv),
    b = kb(st, own),
    g93 = g(st, own, 93),
    mr = monoRate(st, own);
  const G = obs.map((o) => wGlass * base(o) * (1 + (g93 * st.ins[o]!) / 100)),
    M = obs.map((o) => mr * mono(o));
  const idx = new Array(80).fill(-1);
  obs.forEach((o, i) => (idx[o] = i));
  const nb = obs.map((o) =>
    near(o)
      .map((x) => idx[x]!)
      .filter((x) => x >= 0)
  );
  const K = new Int32Array(obs.length),
    own2 = new Int32Array(obs.length);
  const [ng, nm, nk] = n as [number, number, number];
  let best = atLeast,
    bestK: number[] | null = null as number[] | null;
  const useM = M.some((v) => v > 0);
  // Upper bound by filling Glasses and Monocles apart; the exact table runs only when the bound beats the best.
  const topsum = (V: number[], cnt: number) => {
    const v: number[] = [];
    for (let i = 0; i < obs.length; i++) {
      const f = c - own2[i]!;
      const w = V[i]! * (1 + K[i]! * b);
      for (let q = 0; q < f; q++) v.push(w);
    }
    v.sort((x, y) => y - x);
    let s = 0;
    for (let i = 0; i < cnt && i < v.length; i++) s += v[i]!;
    return s;
  };
  const table = (trace: boolean) => {
    const W = nm + 1,
      S = (ng + 1) * W;
    let cur = new Float64Array(S).fill(-1);
    cur[0] = 0;
    const back: Int32Array[] = [];
    for (let i = 0; i < obs.length; i++) {
      const next = cur.slice(),
        bk = new Int32Array(S).fill(0),
        f = c - own2[i]!,
        k = 1 + K[i]! * b;
      for (let a = 0; a <= f; a++)
        for (let m = 0; a + m <= f; m++)
          if (a + m > 0) {
            const v = k * (a * G[i]! + m * M[i]!);
            for (let x = a; x <= ng; x++)
              for (let y = m; y <= nm; y++) {
                const p = cur[(x - a) * W + y - m]!;
                if (p >= 0 && p + v > next[x * W + y]!) {
                  next[x * W + y] = p + v;
                  bk[x * W + y] = a * 8 + m;
                }
              }
          }
      cur = next;
      if (trace) back.push(bk);
    }
    if (!trace) return { v: cur[S - 1]!, ls: [] as Lens[] };
    const ls: Lens[] = [];
    let x = ng,
      y = nm;
    for (let i = obs.length - 1; i >= 0; i--) {
      const q = back[i]![x * W + y]!,
        a = q >> 3,
        m = q & 7;
      for (let z = 0; z < a; z++) ls.push({ o: obs[i]!, t: 0 });
      for (let z = 0; z < m; z++) ls.push({ o: obs[i]!, t: 1 });
      x -= a;
      y -= m;
    }
    return { v: cur[S - 1]!, ls };
  };
  const pick: number[] = [];
  let tables = 0;
  const go = (from: number, left: number) => {
    if (!left) {
      const ub = topsum(G, ng) + (useM ? topsum(M, nm) : 0);
      if (ub <= best) return;
      tables++;
      const v = useM ? table(false).v : ub;
      if (v > best) {
        best = v;
        bestK = pick.slice();
      }
      return;
    }
    for (let i = from; i < obs.length; i++) {
      if (own2[i]! >= c) continue;
      own2[i]!++;
      for (const x of nb[i]!) K[x]!++;
      pick.push(i);
      go(i, left - 1);
      own2[i]!--;
      for (const x of nb[i]!) K[x]!--;
      pick.pop();
    }
  };
  go(0, nk);
  if (!bestK) return { v: best, ls: null, tables };
  for (const i of bestK) {
    own2[i]!++;
    for (const x of nb[i]!) K[x]!++;
  }
  const ls = [...table(true).ls, ...bestK.map((i) => ({ o: obs[i]!, t: 2 }))];
  return { v: best, ls, tables };
};
export const show = (ls: Lens[]) =>
  ["Glass", "Monocle", "Kaleido"]
    .map(
      (n, t) =>
        `${n} ${ls
          .filter((l) => l.t === t)
          .map((l) => l.o)
          .sort((a, b) => a - b)
          .join(",")}`
    )
    .join(" | ");
