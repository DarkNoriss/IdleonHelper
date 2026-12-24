// PROTOTYPE (#541): what each upgrade adds, and ways of spending. "Power" = the HP a game beats with chance 0.3, in base damages.
import { type Account, baseDamage, CAP, charges, cost, income, researchLevel } from "./account";
import { type Best, bestRule, kitOf, type Levels, planRules, steady } from "./game";

export const P = 0.3;
export const TILES = [1, 2, 3, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
/** Upgrades whose one level is lost in the noise: measured 10 levels at a time. */
const SMOOTH = new Set([3, 9, 11, 13, 14, 15, 18]);
export let GAMES = 2000;
export const setGames = (n: number): void => { GAMES = n; };
const memo = new Map<string, Best & { power: number }>();
export const measured = (u: Levels, M: number): Best & { power: number } => {
  const key = TILES.map((i) => u[i]).join() + "/" + M;
  let b = memo.get(key);
  if (!b) {
    const k = kitOf(u, M), r = bestRule(k, P, GAMES, 1, planRules(k)); memo.set(key, (b = { ...r, power: steady(r.reach) })); }
  return b;
};
export const evals = (): number => memo.size;
export const withLevels = (u: Levels, i: number, n: number): number[] => { const v = u.slice(); v[i] = Math.min(CAP[i]!, v[i]! + n); return v; };
export const canBuy = (u: Levels, i: number, a: Account): boolean => i < 20 && u[i]! < CAP[i]! && researchLevel(i) <= a.researchLevel;

/** ln of the damage gain that one more level is worth, for the next Opponent's charges. */
export const gain = (u: Levels, i: number, M: number, a: Account): number => {
  if (i === 5) return 0;
  if (!TILES.includes(i)) return Math.log(baseDamage(withLevels(u, i, 1), a) / baseDamage(u, a));
  const n = SMOOTH.has(i) ? Math.min(10, CAP[i]! - u[i]!) : 1;
  return Math.log(measured(withLevels(u, i, n), M).power / measured(u, M).power) / n;
};
/** The upgrade with the most gain per cost. */
export const bestValue = (u: Levels, M: number, a: Account, only: (i: number) => boolean = () => true): { i: number; ratio: number } => {
  let b = { i: -1, ratio: 0 };
  for (let i = 0; i < 20; i++) if (i !== 5 && canBuy(u, i, a) && only(i)) { const ratio = gain(u, i, M, a) / cost(i, u[i]!, a); if (ratio > b.ratio) b = { i, ratio }; }
  return b;
};

export type Way = "nothing" | "currency first" | "damage only" | "best value" | "guide";
/** Games Finder's order, one level each in turn; then damage. */
const GUIDE = [5, 10, 2, 8, 1, 3, 14, 16, 6, 7, 0, 4];
export type Purse = { u: number[]; currency: number; guideAt: number; bought: number[] };
/** Buys what `way` buys today, with `hours` of income left in the plan. Returns the purse. */
export const spend = (p: Purse, way: Way, M: number, a: Account, perHour: number, hours: number): Purse => {
  if (way === "nothing") return p;
  let { u, currency, guideAt } = p; const bought = p.bought.slice();
  const pay = (i: number) => { currency -= cost(i, u[i]!, a); u = withLevels(u, i, 1); bought[i] = (bought[i] ?? 0) + 1; };
  if (way === "guide") {
    // One level each in turn. What the purse cannot pay today is passed over.
    for (let missed = 0; missed < GUIDE.length; ) { const i = GUIDE[guideAt % GUIDE.length]!; guideAt++; if (canBuy(u, i, a) && cost(i, u[i]!, a) <= currency) { pay(i); missed = 0; } else missed++; }
    return { u, currency, guideAt, bought };
  }
  const factor = way === "currency first" ? 1 : way === "best value" ? 2 : Number.POSITIVE_INFINITY;
  for (;;) { const c = cost(5, u[5]!, a); if (c > currency || (income(withLevels(u, 5, 1), a, perHour) - income(u, a, perHour)) * hours < factor * c) break; pay(5); }
  for (let n = 0; n < 3000; n++) {
    // Saves up for the best one, unless something that costs under 2% of it is there to take meanwhile.
    const { i } = bestValue(u, M, a);
    if (i < 0) break;
    if (cost(i, u[i]!, a) <= currency) { pay(i); continue; }
    const small = bestValue(u, M, a, (j) => cost(j, u[j]!, a) <= Math.min(currency, 0.02 * cost(i, u[i]!, a)));
    if (small.i < 0) break;
    pay(small.i);
  }
  return { u, currency, guideAt, bought };
};
export const chargesNext = (beaten: number, a: Account): number => charges(Math.min(31, beaten), a);
