// PROTOTYPE (#547), throwaway: works out what the page prototype shows, with the model of #541 and #544.
// bun gen.ts <out.json>. The account is the Local save of 2026-12-24 06:38, after the buys of #539.
import { writeFileSync } from "node:fs";
import { type Account, baseDamage, cost, hp, income, NAME, researchLevel } from "./model/account";
import { bestAgainst, kitOf, marks, Rng } from "./model/game";
import { choose, start, turn, type R, type St } from "./model/live";
import { canBuy, chargesNext, gain, bestValue, measured, spend, withLevels, type Purse } from "./model/plan";

const levels = [102, 7, 7, 72, 89, 75, 2, 77, 4, 26, 1, 9, 1, 3, 1, 0, 1, ...Array(12).fill(0)] as number[];
const HOURS_TO_RESET = 20.5, OPEN = 11_541, LATELY = OPEN / 3.7;
const a: Account = { levels, currency: 53_504 + Math.round(HOURS_TO_RESET * LATELY), coral: 50, damageRest: 9522 / (384 * 5.45), chargeCut: 3, discount: 0.5, perHourOpen: OPEN, perHourLately: LATELY, beaten: 13, researchLevel: 58, tries: 3 };
const M = chargesNext(a.beaten, a), strength = (u: readonly number[], m = M) => measured(u, m).power * baseDamage(u, a);
// The rule that is best against this HP, not the one Strength is measured with: 96% against 89% for the 13th after the buys.
const p1 = (u: readonly number[], i = a.beaten, m = chargesNext(i, a)) => bestAgainst(kitOf(u, m), hp(i) / baseDamage(u, a), 8000).p;
const out: Record<string, unknown> = {}, log = (k: string, v: unknown) => { out[k] = v; console.log(k, JSON.stringify(v)); };
const lines = (from: Purse, to: Purse) => to.bought.map((n, i) => ({ i, n })).filter((x) => x.n).map(({ i, n }) => { let sum = 0; for (let l = 0; l < n; l++) sum += cost(i, from.u[i]! + l, a); return { name: NAME[i], from: from.u[i], to: from.u[i]! + n, cost: Math.round(sum) }; });

log("now", { currency: Math.round(a.currency), perHour: Math.round(LATELY), perHourOpen: OPEN, base: Math.round(baseDamage(levels, a)), strength: Math.round(strength(levels)), charges: M, hp: Math.round(hp(13)), p: p1(levels), check539: baseDamage([96, 6, 5, 56, 66, 75, 2, 51, 2, 13, 1, 5, ...Array(17).fill(0)], a) });
// 1. today's list, and what it is saving up for
let purse: Purse = { u: levels, currency: a.currency, guideAt: 0, bought: [] };
const day0 = spend(purse, "best value", M, a, LATELY, 720);
const wish = bestValue(day0.u, M, a);
log("today", { buys: lines(purse, day0), left: Math.round(day0.currency), p: p1(day0.u), strength: Math.round(strength(day0.u)), base: Math.round(baseDamage(day0.u, a)) });
log("wish", { name: NAME[wish.i], to: day0.u[wish.i]! + 1, cost: Math.round(cost(wish.i, day0.u[wish.i]!, a)), missing: Math.round(cost(wish.i, day0.u[wish.i]!, a) - day0.currency) });
log("values", NAME.map((n, i) => ({ n, i, level: day0.u[i], cost: Math.round(cost(i, day0.u[i]!, a)), ok: canBuy(day0.u, i, a), rl: researchLevel(i), gain: i === 5 ? null : canBuy(day0.u, i, a) ? +(100 * (Math.exp(gain(day0.u, i, M, a)) - 1)).toFixed(2) : null })));
// 2. day by day, until the Opponent has probably fallen
const days: unknown[] = []; let alive = 1, at = day0;
for (let d = 0; d <= 30; d++) {
  if (d) { const before = { ...at, bought: [] as number[], currency: at.currency + 24 * income(at.u, a, LATELY) }; at = spend(before, "best value", M, a, LATELY, 720); const p = p1(at.u); alive *= (1 - p) ** 3; days.push({ d, buys: lines(before, at), left: Math.round(at.currency), p: +p.toFixed(4), fallen: +(1 - alive).toFixed(3) }); }
  else { const p = p1(at.u); alive *= (1 - p) ** 3; days.push({ d, buys: lines(purse, at), left: Math.round(at.currency), p: +p.toFixed(4), fallen: +(1 - alive).toFixed(3) }); }
}
log("days", days);
log("after", [14, 15].map((i) => ({ i, hp: Math.round(hp(i)), charges: chargesNext(i, a), p: p1(at.u, i) })));
// 3. one Depth Charge fewer
log("cut", { p: p1(day0.u, 13, M - 1), p2: p1(day0.u, 13, M - 2) });
// 4. Doublers: each scored doubled against not doubled
const can = [0, 3, 4, 7, 8, 9, 10, 11, 13, 14, 16];
const dbl = (u: readonly number[], i: number) => { const v = u.slice(); v[i] = v[i]! * 2; return v; };
const base = strength(day0.u), fut = (perHour: number) => { let p: Purse = { ...day0, bought: [] }; for (let d = 0; d < 30; d++) p = spend({ ...p, currency: p.currency + 24 * perHour }, "best value", M, a, perHour, 0); return strength(p.u); };
const plain30 = fut(income(day0.u, a, LATELY));
log("doublers", [...can.filter((i) => day0.u[i]! > 0).map((i) => ({ i, name: NAME[i], x: +(strength(dbl(day0.u, i)) / base).toFixed(3) })), { i: 5, name: NAME[5], x: +(fut(income(dbl(day0.u, 5), a, LATELY)) / plain30).toFixed(3) }].sort((x, y) => y.x - x.x));
// 5. play by hand: when to attack
const k = kitOf(day0.u, M), need = hp(13) / baseDamage(day0.u, a);
const state = (share: number, lives: number, blocks: number): St => ({ ...start(k, need * share), lives, blocks, golden: k.golden, uses: lives === k.lives ? k.uses : 0 });
const vote = (s: St) => { const c = new Map<string, { r: R; n: number }>(); for (let i = 0; i < 9; i++) { const r = choose(k, s, 1, 77 + 1000 * i, 1, false), key = JSON.stringify([r.stop, r.gold, r.btn, r.spend]); c.set(key, { r, n: (c.get(key)?.n ?? 0) + 1 }); } return [...c.values()].sort((x, y) => y.n - x.n)[0]!.r; };
log("hand", [5, 3, 2, 1].map((lives) => ({ lives, cells: [1, 0.75, 0.5, 0.25, 0.1].map((share) => { const r = vote(state(share, lives, lives === 5 ? 1 : 0)); return { share, stop: r.stop, gold: r.gold, btn: r.btn, spend: r.spend }; }) })));
log("kit", k);
{ // the same before the buys of #539: the 13th Opponent, 3 Depth Charges
  const old = [96, 6, 5, 56, 66, 75, 2, 51, 2, 13, 1, 5, ...Array(17).fill(0)] as number[];
  const bought = [102, 6, 7, 72, 89, 75, 2, 77, 4, 26, 1, 9, 1, 3, 1, 0, 1, ...Array(12).fill(0)] as number[];
  const kb = kitOf(bought, 3), nb = hp(12) / baseDamage(bought, a);
  const v = (share: number, lives: number) => { const s: St = { ...start(kb, nb * share), lives, blocks: lives === 5 ? 1 : 0, golden: kb.golden, uses: lives === 5 ? kb.uses : 0 }; return choose(kb, s, 1, 77, 1, false); };
  log("bank", { p0: p1(old, 12), p1: p1(bought, 12), s0: Math.round(strength(old, 3)), s1: Math.round(strength(bought, 3)), hand: [5, 3, 2, 1].map((lives) => ({ lives, cells: [1, 0.75, 0.5, 0.25, 0.1].map((share) => { const r = v(share, lives); return { share, stop: r.stop, gold: r.gold, btn: r.btn, spend: r.spend }; }) })) });
}
// 6. two simulated games, Turn by Turn: one lost, one won
const sim = (seed: number) => { const r = new Rng(seed), s = start(k, need), turns: unknown[] = []; while (s.hp > 0 && s.lives > 0 && turns.length < 60) { const gm = marks(k, s.golden, r), rule = choose(k, s, gm, seed * 100 + turns.length, 0.5, false), h = s.hp, l = s.lives; turn(k, s, gm, rule, r); turns.push({ stop: rule.stop, hit: Math.round((h - s.hp) * baseDamage(day0.u, a)), left: Math.max(0, Math.round(s.hp * baseDamage(day0.u, a))), lost: s.lives < l, lives: s.lives }); } return { won: s.hp <= 0, turns }; };
let won = null, lost = null, tried = 0; for (let i = 1; i < 200 && !(won && lost); i++) { const g = sim(i); tried++; if (g.won) won ??= g; else lost ??= g; }
log("games", { won, lost, tried });
writeFileSync(process.argv[2]!, JSON.stringify(out));
