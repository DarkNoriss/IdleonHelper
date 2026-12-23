// What a Side column place is worth, and what the Flaggy cogs in the columns cost. bun columns.ts <save>
import { loadSave, smallPct } from "./model";
import { price } from "./state";
export type Own = { a: number[]; b: number[]; c: number[] };
export const owned = (O: string[]): Own => {
  const o: Own = { a: [], b: [], c: [] };
  for (let i = 108; i < 252; i++) {
    const x = smallPct(O[i]!);
    if (x) o[x.kind].push(x.pct);
  }
  for (const k of ["a", "b", "c"] as const) o[k].sort((x, y) => y - x);
  return o;
};
const cum = (v: number[]) => {
  const r = [1];
  for (const x of v) r.push(r[r.length - 1]! + x / 100);
  return r;
};
export type Split = {
  n: [number, number, number];
  r: [number, number, number];
}; // build, exp, flaggy factors
/** Best split for ln weights [build, exp, flaggy]; onlyC fixes the number of Flaggy cogs. */
export const split = (
  o: Own,
  open: number,
  w: number[],
  onlyC?: number
): Split => {
  const A = cum(o.a),
    B = cum(o.b),
    C = cum(o.c);
  let best: Split | null = null,
    bs = -Infinity;
  for (let a = 0; a < A.length && a <= open; a++)
    for (let b = 0; b < B.length && a + b <= open; b++) {
      const c = Math.min(open - a - b, C.length - 1);
      if (onlyC !== undefined && c !== onlyC) continue;
      const s =
        w[0]! * Math.log(A[a]!) +
        w[1]! * Math.log(B[b]!) +
        w[2]! * Math.log(C[c]!);
      if (s > bs) {
        bs = s;
        best = { n: [a, b, c], r: [A[a]!, B[b]!, C[c]!] };
      }
    }
  return best!;
};
export const today = (O: string[]) => {
  const r = { a: 1, b: 1, c: 1 };
  for (let i = 228; i < 252; i++) {
    const x = smallPct(O[i]!);
    if (x) r[x.kind] += x.pct / 100;
  }
  return [r.a, r.b, r.c] as const;
};
if (import.meta.main) {
  const s = await loadSave(process.argv[2]!),
    o = owned(s.O),
    t = today(s.O),
    rel = (x: Split) => x.r.map((v, i) => (v / t[i]!).toFixed(3)).join(" / ");
  console.log("owned", o);
  console.log(
    "== Flaggy cogs in 19 places, the rest best for build x EXP; factors against today"
  );
  for (let c = 0; c <= 12; c++) {
    const x = split(o, 19, [1, 1, 0], c);
    console.log(
      c,
      x.n.join("/"),
      rel(x),
      "build x EXP",
      ((x.r[0] * x.r[1]) / t[0] / t[1]).toFixed(3)
    );
  }
  for (const [name, w] of [
    ["equal", [1, 1, 1]],
    ["build+EXP", [1, 1, 1e-9]],
    ["build", [1, 1e-9, 1e-9]],
    ["EXP", [1e-9, 1, 1e-9]],
    ["Flaggy", [1e-9, 1e-9, 1]],
  ] as [string, number[]][]) {
    console.log("== more places,", name);
    let p = split(o, 19, w);
    for (let n = 19; n <= 24; n++) {
      const x = split(o, n, w),
        g = x.r.map((v, i) => v / p.r[i]!);
      console.log(
        n,
        x.n.join("/"),
        rel(x),
        "this place x",
        w.reduce((q, v, i) => q * (v > 0.5 ? g[i]! : 1), 1).toFixed(4),
        "price",
        price(n - 1).toExponential(2)
      );
      p = x;
    }
  }
}
