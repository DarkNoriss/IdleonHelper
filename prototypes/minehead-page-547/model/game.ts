// PROTOTYPE (#541): Minehead's rules of play, from docs/research/minehead-save-and-formulas.md (#538).
// Damage is in units of base damage. Left out: Flags, Jackpots, square 166, tile 19 (-1).
export const GRID = [9, 12, 15, 16, 18, 20, 24, 28, 30, 35, 40, 45, 50, 54, 60, 66, 72];
const MULT = [1.2, 1.4, 1.6, 2, 3, 4, 5, 6, 7, 1];
const ADD = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** Upgrade levels by index, 0 to 28. */
export type Levels = readonly number[];
export type Kit = {
  T: number; M: number; lives: number; blocks: number; golden: number; uses: number;
  top: number; u3: number; mult: number; u13: number; combo: number; crown: number; crownOdds: number;
  last: number; add: number; u18: number; overtime: number;
};
export const kitOf = (u: Levels, M: number, combo146 = 0): Kit => ({
  T: GRID[u[2]!]!, M, lives: 3 + u[6]!, blocks: u[10]!, golden: u[8]!, uses: u[16]!,
  top: u[1]!, u3: 10 * u[3]!, mult: u[12]!, u13: 6 * u[13]!, combo: (u[9]! + combo146) / 100,
  crown: 1.5 + u[14]! / 100, crownOdds: u[14]! ? Math.min(0.1, (1 + u[15]! / 100) / 15) : 0,
  last: 1 + (2 * u[11]!) / 100, add: u[17]!, u18: 5 * u[18]!, overtime: u[19]!,
});

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul(seed, 2654435761) ^ 0x9e3779b9) >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

/** A tile that is no Depth Charge: a number (the value), 100+k a multiplier, 200+k an additive. */
export const deal = (k: Kit, r: Rng): number => {
  if (k.add && r.next() < 0.07 + (0.1 * k.u18) / (k.u18 + 1000)) {
    let i = Math.floor(Math.min(3, k.u18 / 400) + r.next());
    const p = 0.14 + Math.min(0.06, k.u18 / 2000) + (0.25 * k.u18) / (k.u18 + 1200);
    for (let n = 0; n < 9 && i + 1 < k.add && r.next() < p; n++) i++;
    return 200 + Math.min(9, i);
  }
  if (k.mult && r.next() < 0.05 + (0.08 * k.u13) / (k.u13 + 1000)) {
    let i = Math.floor(Math.min(3, k.u13 / 400) + r.next());
    const p = 0.18 + Math.min(0.07, k.u13 / 2000) + (0.3 * k.u13) / (k.u13 + 1200);
    for (let n = 0; n < 9 && i + 1 < k.mult && r.next() < p; n++) i++;
    return 100 + Math.min(9, i);
  }
  let v = Math.floor(1 + Math.min(Math.min(12, k.u3 / 150) + r.next(), k.top));
  const p = 0.14 + Math.min(0.06, k.u3 / 2000) + (0.5 * k.u3) / (k.u3 + 1500);
  for (let n = 0; n < 17 && v <= k.top && r.next() < p; n++) v++;
  return v >= 10 ? v + 1 : v;
};
export const multOf = (tile: number): number => MULT[tile - 100]!;
export const addOf = (tile: number): number => ADD[tile - 200]! / 100;

/** How many Golden Tiles a Turn marks. */
export const marks = (k: Kit, left: number, r: Rng): number => {
  let n = 0;
  for (let i = k.T - k.M; i > 0 && n < left; i--)
    if (r.next() < Math.max(2, (0.12 + 0.28 * r.next()) * k.golden) / k.T) n++;
  return n;
};

export type Rule = {
  /** Attack after this many safe tiles. */ stop: number;
  /** Tiles a Turn before the last life; 0 = no quiet phase. */ quiet: number;
  goldenFirst: boolean;
  /** The button: never, from the first Turn on (not in a quiet phase), or on the last life. */ button: 0 | 1 | 2;
  /** Past the stop number, go on while a Block is left. */ spendBlock: boolean;
};
export const ruleName = (r: Rule): string =>
  `${r.stop > 90 ? "until it kills" : r.stop}${r.quiet ? ` quiet ${r.quiet}` : ""}${r.goldenFirst ? " golden first" : " plain first"}${["", " button", " button on last life"][r.button]}${r.spendBlock ? " spend Block" : ""}`;

export type Game = { reach: number; turns: number; clicks: number; best: number };

/** One game against endless HP: the most damage done up to any moment. */
export const play = (k: Kit, rule: Rule, r: Rng): Game => {
  let lives = k.lives, blocks = k.blocks, golden = k.golden, uses = k.uses, add = 1, crowns = 0;
  let done = 0, reach = 0, turns = 0, clicks = 0, best = 0;
  while (lives > 0 && turns < 2000) {
    turns++;
    const quiet = rule.quiet > 0 && lives > 1;
    let gm = marks(k, golden, r), plain = k.T - gm, mines = Math.min(k.M, plain);
    let sum = 0, prod = 1, n = 0, safe = 0, full = 1, lost = false;
    const stop = quiet ? rule.quiet : rule.stop;
    const lastMul = lives <= 1 ? k.last : 1;
    if (rule.button && !quiet && (rule.button === 1 || lives <= 1))
      for (let b = 0; uses > 0 && mines > 0; b++) {
        uses--; mines--; plain--; n++; clicks++;
        if (r.next() < Math.min(0.7, 0.2 + 0.15 * b)) break;
      }
    let hit = 0;
    for (;;) {
      if (plain + gm === 0) break;
      if (safe >= stop && hit > 0 && !(rule.spendBlock && !quiet && blocks > 0)) break;
      clicks++;
      if (gm > 0 && !quiet && (rule.goldenFirst || safe + gm >= stop || plain === mines)) { gm--; golden--; }
      else if (plain === 0) { gm--; golden--; }
      else {
        const mine = r.next() * plain < mines;
        plain--;
        if (mine) {
          mines--;
          if (blocks > 0) { blocks--; n++; hit = sum * prod * add * (1 + n * k.combo) * full * lastMul; if (done + hit > reach) reach = done + hit; continue; }
          lost = true; break;
        }
      }
      safe++; n++;
      const t = deal(k, r);
      if (t >= 200) add += addOf(t); else if (t >= 100) prod *= multOf(t); else sum += t;
      if (k.crownOdds && r.next() < k.crownOdds && ++crowns === 3) { crowns = 0; full *= k.crown; }
      hit = sum * prod * add * (1 + n * k.combo) * full * lastMul;
      if (done + hit > reach) reach = done + hit;
    }
    if (lost) { lives--; if (lives === 1 && k.overtime) blocks = 1; }
    else { done += hit; if (hit > best) best = hit; }
  }
  return { reach, turns, clicks, best };
};

export const reaches = (k: Kit, rule: Rule, games: number, seed: number): Float64Array => {
  const out = new Float64Array(games);
  for (let i = 0; i < games; i++) out[i] = play(k, rule, new Rng(seed + i)).reach;
  return out.sort();
};
/** The share of games that reach `hp`; `sorted` is ascending. */
export const chance = (sorted: Float64Array, hp: number): number => {
  let a = 0, b = sorted.length;
  while (a < b) { const m = (a + b) >> 1; if (sorted[m]! >= hp) b = m; else a = m + 1; }
  return 1 - a / sorted.length;
};

const STOPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 99];
export const rulesFor = (k: Kit): Rule[] => {
  const out: Rule[] = [];
  for (const stop of STOPS) for (const quiet of [0, 1, 2]) for (const goldenFirst of k.golden ? [true, false] : [true])
    for (const button of k.uses ? [1, 2] as const : [0] as const) for (const spendBlock of k.blocks ? [false, true] : [false])
      if (!(quiet && button === 2) && stop - 1 < k.T - k.M || (stop === 99 && !(quiet && button === 2))) out.push({ stop, quiet, goldenFirst, button, spendBlock });
  return out;
};

/** Fewer rules, for planning: the ones that ever win. */
export const planRules = (k: Kit): Rule[] => rulesFor(k).filter((r) => r.quiet < 2 && !(r.goldenFirst && k.golden) && [1, 2, 3, 4, 5, 6, 8, 10, 12, 15].includes(r.stop));
/** The mean of the middle of the good games, steadier than one quantile: chances 0.2 to 0.4. */
export const steady = (x: Float64Array): number => { let s = 0, n = 0; for (let i = Math.floor(0.6 * x.length); i < 0.8 * x.length; i++, n++) s += x[i]!; return s / n; };

export type Best = { rule: Rule; reach: Float64Array };
/** The rule whose games beat the most HP with chance `p`, by a race on the same seeds. */
export const bestRule = (k: Kit, p: number, games: number, seed = 1, rules = rulesFor(k)): Best => {
  const at = (x: Float64Array) => (p === 0.3 ? steady(x) : x[Math.floor((1 - p) * x.length)]!);
  let field = rules.map((rule) => ({ rule, v: at(reaches(k, rule, Math.ceil(games / 20), seed)) }));
  field = field.sort((a, b) => b.v - a.v).slice(0, 16).map(({ rule }) => ({ rule, v: at(reaches(k, rule, Math.ceil(games / 4), seed)) }));
  const last = field.sort((a, b) => b.v - a.v).slice(0, 4).map(({ rule }) => { const reach = reaches(k, rule, games, seed); return { rule, reach, v: at(reach) }; });
  const { rule, reach } = last.sort((a, b) => b.v - a.v)[0]!;
  return { rule, reach };
};
/** The rule with the best chance against one HP. */
export const bestAgainst = (k: Kit, hp: number, games: number, seed = 1, rules = rulesFor(k)): Best & { p: number } => {
  let field = rules.map((rule) => ({ rule, v: chance(reaches(k, rule, Math.ceil(games / 20), seed), hp) }));
  field = field.sort((a, b) => b.v - a.v).slice(0, 16).map(({ rule }) => ({ rule, v: chance(reaches(k, rule, Math.ceil(games / 4), seed), hp) }));
  const [w] = field.sort((a, b) => b.v - a.v);
  const reach = reaches(k, w!.rule, games, seed + 1e6);
  return { rule: w!.rule, reach, p: chance(reach, hp) };
};
