// PROTOTYPE (#648), throwaway: what each job of Alchemy Auto would do, from an account's numbers. Rules: #638 to #645.
import table from "./prototype-table.json";

type Row = [name: string, fn: string, a: number, b: number, mat: string, matName: string, matBase: number, liq: number, liqBase: number, active: number];
const BUBBLES = table.bubbles as unknown as (Row | null)[][];
export const VIALS = table.vials as unknown as [name: string, item: string, itemName: string, liq: number][];
export const CAULDRONS = ["Power", "Quicc", "High-IQ", "Kazam"];
export const TONES = ["text-red-300", "text-emerald-300", "text-purple-300", "text-yellow-300"];
/** Bubbles that no Particle upgrade ever opens (#633). */
const NEVER = [[20, 25, 27, 29], [20, 25, 27, 29], [20, 25, 26, 28, 29], [8, 20, 27, 28]];
export const PRISMA_START = "3-9,3-17,3-32,2-16,0-16,2-32,0-12,2-1,0-1,3-2,0-30,3-31,1-16,1-1,1-30,0-18,1-32,0-32,3-30,0-23,0-27,0-0,1-0,2-0,3-1".split(",");

export type Account = {
  key: string; levels: number[][]; vials: number[]; have: Record<string, number>;
  liquid: number[]; cap: number[]; perHour: number[]; /** level and stored progress of Cap, then of Rate */ up: number[][];
  boosts: number[][]; bars: number[]; p2w: number[][]; coins: number;
  sigils: number[][]; tierOpen: number; rate: number; lab: boolean; posts: number[];
  disc: number[]; mult: number; particles: number; left: number; aDay: number; tags: number;
  fragments: number; prisma: string; attempts: number[]; hoursToReset: number;
};
export type Settings = { goals: { id: string; to: number }[]; skip: string[]; prisma: string[]; stopAt: number; matShare: number; coinShare: number; perCauldron: number };
export const SETTINGS: Settings = { goals: [{ id: "3-9", to: 500 }], skip: [], prisma: PRISMA_START, stopAt: 0.9, matShare: 0.1, coinShare: 0.1, perCauldron: 1 };

const value = (r: Row, lv: number) => { const [, fn, a, b] = r; return fn === "decay" ? (a * lv) / (lv + b) : fn === "decayMulti" ? 1 + (a * lv) / (lv + b) : fn === "bigBase" ? a + b * lv : a * Math.min(lv, 5e4); };
const priceRaw = (r: Row, i: number, lv: number) => (r[4] === "Bits" ? r[6] * 2 ** lv : r[6] * (i < 15 ? 1.35 - (0.3 * lv) / (50 + lv) : 1.37 - (0.28 * lv) / (60 + lv)) ** lv);
const particlePrice = (cost: number, i: number) => Math.floor((Math.min(1e9, cost) / 1e9) * (i + 1) * 1.04 ** i * 100);
export const name = (id: string) => { const [c, i] = id.split("-").map(Number); return BUBBLES[c!]![i!]?.[0] ?? id; };
/** Why a bubble without a real highest value is left out of the order (#637). */
const outside = (id: string, lv: number) => (["0-3", "0-6", "1-7", "2-3"].includes(id) && lv > 300 ? "past a limit of the game: more levels do nothing" : ["0-0", "1-0", "2-0", "3-0", "0-11", "1-11", "1-2", "3-8"].includes(id) ? "rises by itself every day" : "has no highest value, so it would take everything");

export type Bubble = { id: string; c: number; i: number; name: string; lv: number; share: number | null; oneMore: number; open: boolean; why: string; spot: "goal" | "growth" | "outside" | "skipped"; goal?: number; prisma: boolean; next: number; mat: string; liq: number };
export type Pick = { id: string; name: string; c: number; from: number; to: number; ups: number; particles: number; liquid: number; liq: number; times: number; shareTo: number | null; goal: boolean };

export function plan(a: Account, s: Settings) {
  const larry = ((120 * a.levels[3]![9]!) / (a.levels[3]![9]! + 100)) * (a.prisma.includes("c9,") ? a.mult : 1);
  const perUp = 1 + larry / 100;
  const all = a.levels.flatMap((row, c) => row.flatMap((lv, i) => (BUBBLES[c]![i] && lv > 0 ? [{ c, i, id: `${c}-${i}`, r: BUBBLES[c]![i]!, lv }] : [])));
  const lvs = new Map(all.map((b) => [b.id, b.lv])), at = (id: string) => lvs.get(id) ?? 0;
  const share = (r: Row, lv: number) => (r[1].startsWith("decay") ? lv / (lv + r[3]) : null);
  const growth = (r: Row, lv: number) => Math.log(value(r, lv + perUp) / value(r, lv));
  const cost = (b: (typeof all)[number]) => priceRaw(b.r, b.i, at(b.id)) * a.disc[b.c]!;
  const isOpen = (b: (typeof all)[number]) => a.aDay > 0 && !NEVER[b.c]!.includes(b.i) && cost(b) >= 1e8;
  const goalOf = (id: string) => s.goals.findIndex((g) => g.id === id && at(id) < g.to);
  /** The Bubble order as it stands: goals, then growth. */
  const order = () => all.filter((b) => !s.skip.includes(b.id) && (goalOf(b.id) >= 0 || share(b.r, at(b.id)) !== null))
    .map((b) => ({ b, g: goalOf(b.id), gain: growth(b.r, at(b.id)) })).sort((x, y) => (x.g < 0 ? 99 : x.g) - (y.g < 0 ? 99 : y.g) || y.gain - x.gain).map((x) => x.b);
  const first = order();
  const why = (b: (typeof all)[number]) => (isOpen(b) ? "" : a.aDay === 0 ? "" : NEVER[b.c]!.includes(b.i) ? (b.i === 8 ? "paid in liquid only" : b.i === 20 ? "paid in Bits" : "paid in World 6 materials") : "normal upgrades only");
  const bubble = (b: (typeof all)[number], spot: Bubble["spot"]): Bubble => ({ id: b.id, c: b.c, i: b.i, name: b.r[0], lv: b.lv, share: share(b.r, b.lv), oneMore: Math.exp(growth(b.r, b.lv)), open: isOpen(b), why: spot === "outside" ? outside(b.id, b.lv) : why(b), spot, goal: s.goals.find((g) => g.id === b.id)?.to, prisma: a.prisma.includes(`${"_abc"[b.c]}${b.i},`), next: particlePrice(cost(b), b.i), mat: b.r[5], liq: b.r[7] });
  const bubbles = [...first.map((b) => bubble(b, goalOf(b.id) >= 0 ? "goal" : "growth")), ...all.filter((b) => s.skip.includes(b.id)).map((b) => bubble(b, "skipped")), ...all.filter((b) => !first.includes(b) && !s.skip.includes(b.id)).map((b) => bubble(b, "outside"))];

  // Particle upgrades: down the order, the dear ones only while the cheapest can still pay for the rest (#639).
  const liquid = [...a.liquid]; let particles = a.particles, used = 0, stop = ""; const picks = new Map<string, Pick>(); let gaveWay = false;
  for (let n = a.left; n > 0; n--) {
    const cand = order().filter(isOpen).map((b) => ({ b, p: particlePrice(cost(b), b.i), l: b.r[8] + Math.floor(at(b.id) / 20) }));
    const payable = cand.filter((x) => x.p <= particles && x.l <= liquid[x.b.r[7]]!);
    if (payable.length === 0) { stop = cand.length === 0 ? "no bubble dear enough" : cand.some((x) => x.p <= particles) ? "too little liquid" : "too few particles"; break; }
    const cheapest = Math.min(...payable.map((x) => x.p));
    const x = payable.find((y) => particles - y.p >= (n - 1) * cheapest) ?? payable.find((y) => y.p === cheapest)!;
    if (x !== payable[0]) gaveWay = true;
    const from = at(x.b.id), was = picks.get(x.b.id) ?? { id: x.b.id, name: x.b.r[0], c: x.b.c, from, to: from, ups: 0, particles: 0, liquid: 0, liq: x.b.r[7], times: 1, shareTo: null, goal: goalOf(x.b.id) >= 0 };
    lvs.set(x.b.id, from + perUp); particles -= x.p; liquid[x.b.r[7]]! -= x.l; used++;
    picks.set(x.b.id, { ...was, to: from + perUp, ups: was.ups + 1, particles: was.particles + x.p, liquid: was.liquid + x.l, times: value(x.b.r, from + perUp) / value(x.b.r, was.from), shareTo: share(x.b.r, from + perUp) });
  }

  // Normal upgrades: at 90% off and then under 100M, at most a share of the stock (ADR 0100).
  const SETS = [15, 65, 257, 1034], normal: (Pick & { cost: number; mat: string; held: number; tags: number })[] = [], blocked: { name: string; why: string }[] = [];
  if (a.liquid[2]! >= 0) for (const b of order()) {
    if (normal.length === 4) break;
    const off = cost(b) * 0.1, held = a.have[b.r[4]] ?? 0, sh = share(b.r, at(b.id)), tags = SETS[normal.length]!;
    if (cost(b) >= 1e9 || off >= 1e8 || (goalOf(b.id) < 0 && (sh ?? 1) >= s.stopAt)) continue;
    if (off > held * s.matShare) { if (blocked.length < 3) blocked.push({ name: b.r[0], why: `needs ${short(off)} ${b.r[5]}, more than ${Math.round(s.matShare * 100)}% of the ${short(held)} held` }); continue; }
    if (liquid[1]! < tags || liquid[2]! < tags) { if (normal.length === 0) blocked.unshift({ name: b.r[0], why: `waits: Bargain Tags take ${tags} of liquid 2 and 3 each, and the Particle upgrades need that liquid first` }); break; }
    liquid[1]! -= tags; liquid[2]! -= tags; const from = at(b.id); lvs.set(b.id, from + perUp);
    normal.push({ id: b.id, name: b.r[0], c: b.c, from, to: from + perUp, ups: 1, particles: 0, liquid: b.r[8] + Math.floor(from / 20), liq: b.r[7], times: value(b.r, from + perUp) / value(b.r, from), shareTo: share(b.r, from + perUp), goal: goalOf(b.id) >= 0, cost: off, mat: b.r[5], held, tags });
  }

  // Vials, attempts, Boosts, liquids, coins, posts.
  const PRICE = [0, 100, 1e3, 2500, 1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 25e6, 1e8, 1e9];
  const vials = a.vials.map((lv, i) => { const [n, item, itemName, liq] = VIALS[i]!; let to = lv, left = a.have[item] ?? 0; const have = left; while (lv > 0 && to < 13 && PRICE[to]! <= left && liquid[liq]! >= 3 * to) left -= PRICE[to++]!; return { n, itemName, lv, to, have, need: lv === 0 ? 1 : (PRICE[lv] ?? 0) }; });
  const boosts = a.levels.map((row, c) => {
    const n = row.filter((x) => x > 0).length, whole = BUBBLES[c]!.filter(Boolean).length, lv = a.boosts[c]!, bar = 1 + Math.max(0, 3 * (n - 3)) ** 2.2 * 1.3 ** (n - 3), chance = Math.min(1, ((139 * 0.73 ** (n + 1)) / Math.max(0.1 * n + 1, 1) / 100) * (1 + 0.05 * lv[1]!));
    const next = lv.map((l) => 1 + 2 * (1.5 * (l + 1)) ** 1.6 * 1.073 ** (l + 1)), names = ["Speed", "Luck", "Cost", "Extra"], pool = n >= whole ? [0, 1, 2, 3] : [0, 1, 3], best = pool.filter((u) => lv[u]! < 170).sort((x, y) => next[x]! - next[y]!)[0];
    const done = n >= whole && lv.every((l) => l >= 170), what = done ? "done" : best !== undefined && (n >= whole || next[best]! <= 0.03 * (bar / chance)) ? `Boost ${names[best]} ${lv[best]} → ${lv[best]! + 1}` : `a new bubble, ${pct(chance)} a bar`;
    return { c, n, whole, lv, done, what, bars: a.bars[c]! / bar };
  });
  const clicks = a.up.flatMap(([cl, cx, rl, rx], l) => (a.liquid[l]! < 0 ? [] : [["Cap", cl!, cx!], ["Rate", rl!, rx!]] as [string, number, number][])
    .map(([u, lv, x]) => { let to = lv, left = x; while (to - lv < 25 && left >= 1.6 + (1.25 * (to + 1)) ** 1.8) left -= 1.6 + (1.25 * (++to)) ** 1.8; return { l, u, lv, to }; }));
  const P2W: [string, number, number, number, number, number][] = [["Speed", 0, 150, 2500, 1.15, 0.117], ["New Bubble", 0, 125, 3200, 1.18, 0.145], ["Boost Req", 0, 100, 3750, 1.2, 0.14], ["Regen", 1, 100, 2500, 1.19, 0.135], ["Capacity", 1, 80, 3500, 1.2, 0.13]];
  let coins = a.coins * s.coinShare; const spare = coins, bought = new Map<string, [number, number]>(), p2w = a.p2w.map((x) => [...x]);
  const shop = () => P2W.flatMap(([u, g, cap, base, x, y], k) => p2w[g]!.flatMap((lv, j) => (j % (g ? 2 : 3) === (g ? k - 3 : k) && lv >= 0 && lv < cap ? [{ label: `${g ? `liquid ${Math.floor(j / 2) + 1}` : CAULDRONS[Math.floor(j / 3)]} ${u}`, g, j, lv, p: base * (x - (y * lv) / (100 + lv)) ** lv }] : [])))
    .concat(p2w[2]!.flatMap((lv, j) => (lv < [15, 45][j]! ? [{ label: ["Vial Attempts", "Vial RNG"][j]!, g: 2, j, lv, p: j ? 5000 * 1.25 ** lv : 1e4 * 2 ** lv }] : []))).sort((x, y) => x.p - y.p);
  for (let k = 0; k < 400; k++) { const n = shop()[0]; if (!n || n.p > coins) break; coins -= n.p; p2w[n.g]![n.j] = n.lv + 1; bought.set(n.label, [bought.get(n.label)?.[0] ?? n.lv, n.lv + 1]); }

  const sigils = a.sigils.map(([was, tier0], k) => { let charge = was!, tier = tier0!; const open = k === 0 || tier >= 0 || a.sigils[k - 1]![1]! >= 0; while (a.lab && open && tier < a.tierOpen && charge >= SIGILS[k]![1][tier + 1]!) { if (tier < 0) charge -= SIGILS[k]![1][0]!; tier++; } const need = SIGILS[k]!; return { k, name: need[0], tier, rises: tier > tier0!, charge, need: tier < a.tierOpen ? need[1][tier + 1]! : null, found: open }; });
  const queue = a.lab ? sigils.filter((x) => x.need !== null && x.found).sort((x, y) => x.need! - x.charge - (y.need! - y.charge)) : [];
  const chars = a.posts.length, posts = a.posts.map((now) => ({ now: post(now), to: post(now) })), free = a.posts.map((_, k) => k);
  for (const b of boosts) if (!b.done) for (let k = 0; k < s.perCauldron; k++) { const x = free.shift(); if (x !== undefined) posts[x]!.to = CAULDRONS[b.c]!; }
  const want = queue.flatMap((x) => Array.from({ length: 4 }, () => x.name)).slice(0, free.length), rest: number[] = [];
  for (const x of free) { const k = want.indexOf(posts[x]!.now); if (k >= 0) want.splice(k, 1); else rest.push(x); }
  for (const x of rest) posts[x]!.to = want.shift() ?? posts[x]!.now;
  const charging = queue.map((x) => { const n = posts.filter((p) => p.to === x.name).length; return { ...x, n, hours: n ? (x.need! - x.charge) / (a.rate * n) : null }; });
  const wanted = s.prisma.map((id) => ({ id, name: name(id), lv: a.levels[Number(id.split("-")[0])]![Number(id.split("-")[1])] ?? 0, done: a.prisma.includes(`${"_abc"[Number(id.split("-")[0])]}${id.split("-")[1]},`) }));
  const makes = wanted.filter((w) => !w.done && w.lv > 0);

  const real = all.filter((b) => share(b.r, b.lv) !== null);
  return { perUp, bubbles, used, left: a.left - used, stop, gaveWay, picks: [...picks.values()], particles: a.particles - particles, normal, blocked, vials, boosts, clicks, bought: [...bought], coinsSpent: spare - coins, coinsFree: spare, nextCoin: shop()[0], sigils, charging, posts, chars, moves: posts.filter((p) => p.now !== p.to).length, wanted, makes,
    atStop: real.filter((b) => share(b.r, b.lv)! >= s.stopAt).length, real: real.length };
}
export type Plan = ReturnType<typeof plan>;

const post = (n: number) => (n < 0 ? "none" : n < 4 ? CAULDRONS[n]! : n < 8 ? `liquid ${n - 3}` : SIGILS[Math.floor(n) - 100]![0]);
const K = 1e3, M = 1e6, B = 1e9;
export const nextTier = (tier: number) => (tier < 0 ? "is found" : `reaches ${TIERS[tier + 1]}`);
export const TIERS = ["found", "Boosted", "Jade", "Ethereal", "Eclectic"];
export const SIGILS: [string, number[]][] = [["Big Muscle", [2, 100, 50 * K, 250 * K, 10 * M]], ["Pumped Kicks", [3, 150, 60 * K, 300 * K, 20 * M]], ["Odd Litearture", [5, 200, 70 * K, 400 * K, 30 * M]], ["Good Fortune", [8, 300, 90 * K, 500 * K, 50 * M]], ["Plunging Sword", [15, 700, 100 * K, 600 * K, 60 * M]], ["Wizardly Hat", [24, 1250, 130 * K, 700 * K, 100 * M]], ["Envelope Pile", [60, 2500, 160 * K, M, 250 * M]], ["Shiny Beacon", [120, 4000, 200 * K, 1.4 * M, 70 * M]], ["Metal Exterior", [250, 7000, 240 * K, 1.7 * M, 200 * M]], ["Two Starz", [500, 10 * K, 280 * K, 2.2 * M, 300 * M]], ["Pipe Gauge", [700, 12 * K, 320 * K, 2.6 * M, 600 * M]], ["Trove", [1300, 14 * K, 400 * K, 3 * M, 1.25 * B]], ["Pea Pod", [2100, 15 * K, 420 * K, 3.5 * M, 2.5 * B]], ["Tuft Of Hair", [3000, 25 * K, 450 * K, 4.3 * M, 6 * B]], ["Emoji Veggie", [4500, 33 * K, 480 * K, 5.5 * M, 12 * B]], ["VIP Parchment", [6300, 42 * K, 520 * K, 6.7 * M, 25 * B]], ["Dream Catcher", [7000, 50 * K, 560 * K, 8.2 * M, 40 * B]], ["Duster Studs", [8000, 60 * K, 600 * K, 10 * M, 60 * B]], ["Garlic Glove", [9000, 70 * K, 650 * K, 12 * M, 100 * B]], ["Lab Tesstube", [12 * K, 80 * K, 700 * K, 14 * M, 200 * B]], ["Peculiar Vial", [17 * K, 120 * K, 750 * K, 15 * M, 350 * B]], ["Loot Pile", [23 * K, 160 * K, 900 * K, 16 * M, 500 * B]], ["Div Spiral", [26 * K, 200 * K, 1.2 * M, 17 * M, 700 * B]], ["Cool Coin", [30 * K, 250 * K, 2 * M, 20 * M, 1000 * B]]];

export const num = (n: number) => Math.floor(n + 1e-6).toLocaleString("en-US");
export const short = (n: number) => (n >= 1e15 ? n.toExponential(1).replace("+", "") : n >= 1e12 ? `${(n / 1e12).toFixed(1)}T` : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : num(n));
export const pct = (p: number) => (p < 0.001 ? "under 0.1%" : p < 0.1 ? `${(100 * p).toFixed(1)}%` : `${Math.floor(100 * p)}%`);
export const gain = (x: number) => (x < 1.0005 ? "under 0.1%" : x >= 1.5 ? `x${x.toFixed(1)}` : `+${(100 * (x - 1)).toFixed(1)}%`);
export const span = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : h < 24 * 90 ? `${Math.round(h / 24)} days` : `${Math.round(h / 24 / 30.4)} months`);
export const s = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
