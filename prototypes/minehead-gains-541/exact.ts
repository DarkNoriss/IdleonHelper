// PROTOTYPE (#541): `bun exact.ts <account.json> <now|after> <best|turn|fixed|mc>`: the best play there is, by working back from the end.
// State: HP left (in steps, interpolated), lives, Blocks, Golden Tiles, the button; in a Turn also what is revealed.
// Exact but for the HP steps, for kits without additives and Blue Crowns, one kind of multiplier and at most one button use.
import { charges, readAccount, baseDamage, hp } from "./account";
import { bestAgainst, chance, type Kit, kitOf, reaches, ruleName } from "./game";
const a = readAccount(), after = process.argv[3] === "after", mode = process.argv[4]!;
const lv = a.levels.slice();
// About what the unspent currency buys, from value.ts
if (after) for (const [i, n] of [[0, 5], [1, 1], [2, 2], [3, 16], [4, 23], [7, 25], [8, 2], [9, 13], [11, 4], [12, 1], [13, 3], [16, 1]] as const) lv[i]! += n;
const opp = after ? a.beaten + 1 : a.beaten, k: Kit = kitOf(lv, charges(opp, a));
const H = Math.ceil((hp(opp) / baseDamage(lv, a)) * 1.02), STEP = after ? 4 : 1, NH = Math.ceil(H / STEP) + 1, NMAX = Math.min(k.T - k.M, after ? 24 : 17);
const G = k.golden, U = k.uses, B = k.blocks, J = k.mult ? 3 : 0;
// Numbers: chance of each value, and the chance of a multiplier tile
const pm = k.mult ? 0.05 + (0.08 * k.u13) / (k.u13 + 1000) : 0, val: number[] = [];
{ const x = Math.min(12, k.u3 / 150), up = 0.14 + Math.min(0.06, k.u3 / 2000) + (0.5 * k.u3) / (k.u3 + 1500); const f = x - Math.floor(x), lo = Math.floor(1 + Math.min(x, k.top)), hi = Math.floor(1 + Math.min(x + 1, k.top));
  const go = (v: number, p: number) => { if (v <= k.top) { val[v] = (val[v] ?? 0) + p * (1 - up); go(v + 1, p * up); } else val[v] = (val[v] ?? 0) + p; }; go(lo, 1 - f); go(hi, f); }
const VS = Object.keys(val).map(Number), VP = VS.map((v) => val[v]!), vmin = VS[0]!, vmax = VS.at(-1)!;
// How many Golden Tiles a Turn marks with g left
const markP = (g: number): number[] => { let d = [1]; const q = Math.max(2, 0.26 * G) / k.T; for (let i = 0; i < k.T - k.M; i++) { const e = Array(g + 1).fill(0); d.forEach((p, n) => { if (n < g) { e[n + 1] += p * q; e[n] += p * (1 - q); } else e[n] += p; }); d = e; } return d; };
const MP = Array.from({ length: G + 1 }, (_, g) => markP(g));
const W = new Float64Array((k.lives + 1) * (B + 1) * (G + 1) * (U + 1) * NH);
const at = (l: number, b: number, g: number, u: number) => (((l * (B + 1) + b) * (G + 1) + g) * (U + 1) + u) * NH;
const look = (o: number, h: number): number => { if (h <= 0) return 1; const x = h / STEP, i = x | 0, f = x - i; return W[o + i]! * (1 - f) + (f ? W[o + i + 1]! * f : 0); };
type Force = { stop: number; button: boolean; spend: boolean; golden: boolean };
const SM = vmax * (NMAX + 1) + 1, size = (G + 1) * (B + 1) * (U + 1) * (J + 1) * SM;
let cur = new Float64Array(size), next = new Float64Array(size);
const pow12 = [1, 1.2, 1.44, 1.728, 2.0736];
/** The value of a Turn with `m0` marked tiles. */
const turn = (h: number, l: number, b0: number, g0: number, u0: number, m0: number, F: Force | null): number => {
  const last = l === 1 ? k.last : 1;
  for (let n = NMAX; n >= 0; n--) {
    const combo = (1 + n * k.combo) * last;
    for (let gu = 0; gu <= Math.min(m0, n); gu++) for (let bu = 0; bu <= b0; bu++) for (let uu = 0; uu <= u0; uu++) {
      const safe = n - bu - uu; if (safe < gu) continue;
      const mines = k.M - bu - uu, plain = k.T - m0 - (n - gu); if (plain < mines || mines < 0) continue;
      const pMine = mines / plain, o = at(l, b0 - bu, g0 - gu, u0 - uu), dead = l === 1 ? -1 : at(l - 1, b0 - bu, g0 - gu, u0 - uu), lost = dead < 0 ? 0 : look(dead, h);
      const ix = (g: number, b: number, u: number) => ((g * (B + 1) + b) * (U + 1) + u) * (J + 1) * SM, me = ix(gu, bu, uu);
      for (let j = 0; j <= Math.min(J, safe); j++) for (let s = (safe - j) * vmin; s <= (safe - j) * vmax; s++) {
        const hit = s * pow12[j]! * combo, hitV = s > 0 ? look(o, h - hit) : 0;
        if (hit >= h || n === NMAX) { cur[me + j * SM + s] = s > 0 ? hitV : lost; continue; }
        const see = (x: number): number => { let v = 0; for (let i = 0; i < VS.length; i++) v += VP[i]! * next[x + j * SM + s + VS[i]!]!; return pm ? v * (1 - pm) + pm * (j < J ? next[x + (j + 1) * SM + s]! : next[x + j * SM + s + vmin]!) : v; };
        const golden = () => see(ix(gu + 1, bu, uu));
        const guess = () => (1 - pMine) * see(me) + (pMine > 0 ? pMine * (bu < b0 ? next[ix(gu, bu + 1, uu) + j * SM + s]! : lost) : 0);
        const button = () => next[ix(gu, bu, uu + 1) + j * SM + s]!;
        let v: number;
        if (!F) { v = hitV; if (gu < m0) v = Math.max(v, golden()); if (plain > 0) v = Math.max(v, guess()); if (uu < u0 && mines > 0) v = Math.max(v, button()); }
        else if (n === 0 && F.button && u0 > 0) v = button();
        else if (safe >= F.stop && s > 0 && !(F.spend && bu < b0)) v = hitV;
        else if (gu < m0 && (F.golden || safe + m0 - gu >= F.stop || pMine === 1)) v = golden();
        else v = plain > 0 ? guess() : hitV;
        cur[me + j * SM + s] = v;
      }
    }
    [cur, next] = [next, cur];
  }
  return next[0]!;
};
const solve = (rules: (Force | null)[]): void => {
  W.fill(0);
  for (let l = 1; l <= k.lives; l++) for (let i = 0; i < NH; i++) for (let b = 0; b <= B; b++) for (let g = 0; g <= G; g++) for (let u = 0; u <= U; u++) {
    if (i === 0) { W[at(l, b, g, u)] = 1; continue; }
    let v = 0; for (let m = 0; m <= g; m++) { let x = 0; for (const F of rules) x = Math.max(x, turn(i * STEP, l, b, g, u, m, F)); v += MP[g]![m]! * x; }
    W[at(l, b, g, u) + i] = v;
  }
};
const top = () => { const o = at(k.lives, B, G, U); return Array.from({ length: 21 }, (_, i) => look(o, Math.min((NH - 1) * STEP, (H / 1.02) * (i + 1) / 21)).toFixed(4)); };
const t = performance.now(), stops = after ? [4, 7, 10, 13, 16, 20] : [1, 2, 3, 4, 5, 6, 7, 8, 10, 12];
const all = stops.flatMap((stop) => [false, true].flatMap((spend) => (U ? [true, false] : [false]).map((button) => ({ stop, spend, button, golden: false }))));
console.log(mode, process.argv[3], "HP steps of", STEP, "tiles", k.T, "charges", k.M, "chances at 1/21 .. 21/21 of the HP");
if (mode === "best") { solve([null]); console.log(top().join(" ")); }
else if (mode === "turn") { solve(all); console.log(top().join(" ")); }
else if (mode === "mc") {
  // The best fixed rule by simulated games, quiet phases too, and one tile a Turn
  const hps = Array.from({ length: 21 }, (_, i) => ((H / 1.02) * (i + 1)) / 21), one = reaches(k, { stop: 1, quiet: 0, goldenFirst: false, button: 1, spendBlock: false }, 20000, 9);
  console.log("one tile", hps.map((h) => chance(one, h).toFixed(4)).join(" "));
  for (const i of [5, 8, 11, 14, 17, 20]) { const b = bestAgainst(k, hps[i]!, 20000); console.log(i + 1, b.p.toFixed(4), ruleName(b.rule)); }
} else { let env: string[] = []; for (const F of all.filter((f) => f.button || !U)) for (const golden of [false, true]) { solve([{ ...F, golden }]); const x = top(); env = x.map((v, i) => (Number(v) > Number(env[i] ?? 0) ? v : env[i]!)); if (F.stop === 1 || F.stop === stops[0]) console.log(JSON.stringify({ ...F, golden }), x.join(" ")); } console.log("best fixed rule for each HP", env.join(" ")); }
console.log("s", ((performance.now() - t) / 1000).toFixed(1));
