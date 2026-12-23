// PROTOTYPE (#478), throwaway: works out what the page prototype shows. bun gen.ts <Save in the game's shape> <out.json>
// Formulas and search are those of #463, #468, #469 and #474. No character name reaches the output.
import { anneal, drags } from "./model/anneal";
import { owned, split, today } from "./model/columns";
import { hits, loadSave, makeModel, type Cog, type Rates } from "./model/model";
import { price } from "./model/state";

const file = process.argv[2]!,
  s = await loadSave(file),
  raw = JSON.parse(await Bun.file(file).text());
const m = makeModel(s),
  ref = m.rates(m.now),
  W: Rates = { build: 1, exp: 1, flaggy: 4 };

// 1. the board: search, then take back what adds under 0.05% per drag (ADR 0063)
const rec = [96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 107].filter((i) =>
  m.isP(i)
); // 106 stays at the best maker
const fix = (at: Int32Array) => {
  const f = new Int32Array(at);
  for (let p = 96; p < 108; p++) if (f[p]! >= 0 && !m.isP(f[p]!)) f[p] = -1;
  return f;
};
const val = (at: Int32Array) => {
  const r = m.rates(fix(at));
  return (
    (Math.log(r.build / ref.build) +
      Math.log(r.exp / ref.exp) +
      4 * Math.log(r.flaggy / ref.flaggy)) /
    6
  );
};
/** Excogia squares that are whole: a piece alone boosts nothing, but its saved numbers still count in the model. */
const whole = (at: ArrayLike<number>) => {
  const n = (p: number) => (at[p]! >= 0 ? s.O[at[p]!] : "");
  let k = 0;
  for (let p = 0; p < 84; p++)
    if (
      p % 12 < 11 &&
      n(p) === "CogZA00" &&
      n(p + 1) === "CogZA01" &&
      n(p + 12) === "CogZA02" &&
      n(p + 13) === "CogZA03"
    )
      k++;
  return k;
};
const squares = whole(m.now);
const prune = (at0: Int32Array, limit: number, guard = true) => {
  let at = new Int32Array(at0),
    v = val(at),
    n = drags(m, at);
  for (;;) {
    let bi: Int32Array | null = null,
      bl = Infinity,
      bv = v,
      bn = n;
    const where = new Map<number, number>();
    for (let p = 0; p < 228; p++) if (at[p]! >= 0) where.set(at[p]!, p);
    const back = (places: number[]) => {
      const c = new Int32Array(at),
        w = new Map(where);
      for (const p of places) {
        const home = m.now[p]!,
          q = w.get(home)!,
          x = c[p]!;
        if (x === home || home < 0) continue;
        c[p] = home;
        c[q] = x;
        w.set(home, p);
        if (x >= 0) w.set(x, q);
        if (q >= 108 && x >= 0 && m.isP(x)) return;
      }
      if (guard && whole(c) < squares) return;
      const cn = drags(m, c);
      if (cn >= n) return;
      const cv = val(c),
        l = (v - cv) / (n - cn);
      if (l < bl) {
        bl = l;
        bi = c;
        bv = cv;
        bn = cn;
      }
    };
    for (let p = 0; p < 228; p++) if (at[p] !== m.now[p]) back([p]);
    for (let p = 0; p < 84; p++)
      if (m.now[p]! >= 0 && s.O[m.now[p]!] === "CogZA00")
        back([p, p + 1, p + 12, p + 13]);
    if (!bi || bl > limit) break;
    at = bi;
    v = bv;
    n = bn;
  }
  return { at, v, n };
};
let best: ReturnType<typeof prune> | null = null;
for (const moveSquares of [true, false])
  for (const seed of [1, 2, 3]) {
    const a = anneal(m, {
      w: W,
      ref,
      ms: 5000,
      seed,
      restarts: 40,
      movePlayers: true,
      moveSquares,
      recruits: rec,
    }).at;
    const old = prune(a, 0.0005, false),
      p = prune(a, 0.0005);
    const pc = (v: number) => `${((Math.exp(v) - 1) * 100).toFixed(1)}%`;
    console.log(
      "squares move",
      moveSquares,
      "seed",
      seed,
      "raw",
      pc(val(a)),
      drags(m, a),
      "whole",
      whole(a),
      "| pruned as in #474",
      pc(old.v),
      old.n,
      "whole",
      whole(old.at),
      "| guarded",
      pc(p.v),
      p.n,
      "whole",
      whole(p.at)
    );
    if (!best || p.v - 0.0005 * p.n > best.v - 0.0005 * best.n) best = p;
  }
const plan = best!,
  after = m.rates(fix(plan.at));

// 2. the Side columns
const open = s.U.slice(96, 120).filter((x) => x === -11).length,
  own = owned(s.O),
  t = today(s.O),
  sp = split(own, open, [1, 1, 4]);
const f = sp.r.map((v, i) => v / t[i]!);
const small = (n: string) => ({
  kind: n[5] === "_" ? "flaggy" : n[5] === "a" ? "build" : "exp",
  tier: Number(n.slice(6)) + 1,
});
const colNow = Array.from({ length: 24 }, (_, k) =>
  s.O[228 + k]!.startsWith("CogSm") ? small(s.O[228 + k]!) : null
);
const want: { kind: string; tier: number }[] = [];
{
  const all = s.O.slice(108, 252)
    .filter((n) => n.startsWith("CogSm"))
    .map(small);
  for (const [i, k] of (["build", "exp", "flaggy"] as const).entries())
    want.push(
      ...all
        .filter((x) => x.kind === k)
        .sort((a, b) => b.tier - a.tier)
        .slice(0, sp.n[i])
    );
}
const colAfter = colNow.map((c) => {
  if (!c) return null;
  const i = want.findIndex((w) => w.kind === c.kind && w.tier === c.tier);
  return i < 0 ? null : want.splice(i, 1)[0]!;
});
for (let k = 0; k < 24; k++)
  if (s.U[96 + k] === -11 && !colAfter[k]) colAfter[k] = want.shift() ?? null;
const colDrags = colNow.filter(
  (c, k) => JSON.stringify(c) !== JSON.stringify(colAfter[k])
).length;

// 3. Surplus Cogs (ADR 0062, 0063)
type Sp = { i: number; c: Cog; o: string };
const spare: Sp[] = [];
for (let i = 108; i < 228; i++)
  if (s.O[i] !== "Blank" && !/^(CogSm|CogY|CogZ|Player)/.test(s.O[i]!))
    spare.push({ i, c: s.M[i]!, o: s.O[i]! });
const board: Sp[] = [];
for (let i = 0; i < 96; i++)
  if (!/^(CogY|CogZ|Player)/.test(s.O[i]!))
    board.push({ i, c: s.M[i]!, o: s.O[i]! });
const used = new Set([...plan.at.slice(0, 96)]);
let stay = [...spare, ...board];
const surplus: Sp[] = [],
  K = ["e", "f", "g"] as const;
for (const x of [...spare].sort((a, b) => (a.c.d ?? 0) - (b.c.d ?? 0))) {
  if (
    used.has(x.i) ||
    stay.filter((y) => y !== x && (y.c.d ?? 0) >= (x.c.d ?? 0)).length < 96
  )
    continue;
  if (
    x.c.h &&
    stay.filter(
      (y) =>
        y !== x &&
        y.c.h === x.c.h &&
        K.every((k) => (y.c[k] ?? 0) >= (x.c[k] ?? 0))
    ).length < (x.c.h === "row" || x.c.h === "column" ? 8 : 4)
  )
    continue;
  surplus.push(x);
  stay = stay.filter((y) => y !== x);
}

// 4. what a Cog is, for the page
let chars = 0;
const charNo = new Map<number, number>();
for (let i = 0; i < 108; i++) if (m.isP(i)) charNo.set(i, ++chars);
const JEWEL = ["Topaz", "Ruby", "Amethyst", "Garnet", "Emerald", "Bluegem"],
  MADE = ["Nooby", "Decent", "Superb", "Ulti"];
const cog = (i: number) => {
  const o = s.O[i]!,
    c = s.M[i]!;
  const [kind, name] = o.startsWith("Player")
    ? ["player", `Character ${charNo.get(i)}`]
    : o.startsWith("CogCry")
      ? ["jewel", `${JEWEL[Number(o[6])]} Jewel Cog`]
      : o === "CogY"
        ? ["yang", "Yang Cog"]
        : o.startsWith("CogZ")
          ? ["excogia", "Excogia piece"]
          : [MADE[Number(o[3])]!.toLowerCase(), `${MADE[Number(o[3])]} Cog`];
  return {
    id: i,
    kind,
    name,
    h: c.h ?? null,
    a: c.a ?? 0,
    c: c.c ?? 0,
    d: c.d ?? 0,
    e: c.e ?? 0,
    f: c.f ?? 0,
    g: c.g ?? 0,
    j: (c as { j?: number }).j ?? 0,
  };
};
const ids = new Set<number>(
  [
    ...m.now.slice(0, 108),
    ...plan.at.slice(0, 108),
    ...surplus.map((x) => x.i),
  ].filter((x) => x >= 0)
);

// 5. the Buildings
const T = raw.TowerInfo as number[];
const NEED: Record<number, [string, number, number, number, number, number]> = {
  // base, growth, cap, salt, salt x
  9: ["Pulse Mage", 5, 1.365, 280, 1, 2],
  10: ["Fireball Lobber", 100, 1.33, 280, 1, 4],
  11: ["Boulder Roller", 700, 1.276, 280, 2, 4],
  12: ["Frozone Malone", 5000, 1.246, 280, 2, 7],
  13: ["Stormcaller", 4e4, 1.23, 280, 3, 5],
  14: ["Party Starter", 125e3, 1.222, 280, 3, 9],
  15: ["Kraken Cosplayer", 4e5, 1.22, 280, 4, 7],
  16: ["Poisonic Elder", 1e6, 1.21, 280, 5, 10],
  17: ["Voidinator", 3.5e6, 1.4, 280, 6, 20],
  19: ["Isaccian Shrine", 250, 1.15, 310, 1, 5],
};
const SALTS = [77, 10088508, 0, 21, 1542656, 441079],
  TRIM = 26.25,
  slots = T.slice(54, 62);
const buildings = Object.entries(NEED).map(
  ([k, [name, base, gr, cap, salt, x]]) => {
    const i = Number(k),
      lv = T[i]!,
      unpaid = T[27 + i] === lv + 1,
      prog = T[66 + i]!,
      slot = slots.indexOf(i),
      need = base * gr ** T[27 + i]!;
    const cost = Math.floor(0.31 * x * (lv + 1)),
      rate = ref.build * TRIM;
    const full = !unpaid && prog >= need,
      nextNeed = full ? need * gr : need;
    return {
      i,
      name,
      level: lv,
      cap,
      unpaid,
      slot,
      full,
      progress: Math.min(1, prog / need),
      salt,
      cost,
      have: SALTS[salt - 1]!,
      hours: Math.max(0, nextNeed - (full ? 0 : prog)) / rate,
    };
  }
);
const pg = (b: number, g: number, P: number) => {
  let n = 0;
  while (b * g ** n <= P && n < 100) n++;
  return n;
};
const makers = [
  [30, 2],
  [200, 3],
  [1500, 4],
  [1e4, 5],
].map(([b, g], k) => ({ name: MADE[k], waiting: pg(b!, g!, T[62 + k]!) }));
const slotsUsable = Math.min(120, 23 + 4 * s.gem[116]! + 16 + 120),
  free = s.O.slice(108, 108 + slotsUsable).filter((x) => x === "Blank").length;

// 6. the Flags
const fl = (rate: number) => {
  // hours to each locked place, always on the four cheapest
  const U = s.U.slice(96, 120).map((x) => (x === -11 ? Infinity : x)),
    out: Record<number, number> = {};
  let h = 0;
  while (U.some((x) => x !== Infinity)) {
    const on = U.map((_, n) => n)
        .filter((n) => U[n] !== Infinity)
        .slice(0, 4),
      dt = Math.min(...on.map((n) => (price(n) - U[n]!) / rate));
    h += dt;
    for (const n of on) {
      U[n]! += dt * rate;
      if (U[n]! >= price(n) * (1 - 1e-12)) {
        U[n] = Infinity;
        out[n] = h;
      }
    }
  }
  return out;
};
const hNow = fl(ref.flaggy),
  hAfter = fl(after.flaggy * f[2]!);
const flags = Object.keys(hNow)
  .map(Number)
  .map((n) => ({
    n,
    price: price(n),
    done: s.U[96 + n]! / price(n),
    flagged: s.P.slice(0, 4).includes(96 + n),
    days: hNow[n]! / 24,
    daysAfter: hAfter[n]! / 24,
  }));

const opt = raw.OptionsListAccount as number[];
const gain =
  Math.exp(
    (Math.log((after.build * f[0]!) / ref.build) +
      Math.log((after.exp * f[1]!) / ref.exp) +
      4 * Math.log((after.flaggy * f[2]!) / ref.flaggy)) /
      6
  ) - 1;
const out = {
  cogs: Object.fromEntries([...ids].map((i) => [i, cog(i)])),
  now: [...m.now.slice(0, 96)],
  after: [...plan.at.slice(0, 96)],
  makersNow: [...m.now.slice(96, 108)],
  makersAfter: [...fix(plan.at).slice(96, 108)],
  colNow,
  colAfter,
  colLocked: s.U.slice(96, 120).map((x) => x !== -11),
  rates: ref,
  ratesAfter: {
    build: after.build * f[0]!,
    exp: after.exp * f[1]!,
    flaggy: after.flaggy * f[2]!,
  },
  boardOnly: {
    build: after.build / ref.build,
    exp: after.exp / ref.exp,
    flaggy: after.flaggy / ref.flaggy,
  },
  colOnly: { build: f[0], exp: f[1], flaggy: f[2] },
  gain,
  drags: plan.n,
  colDrags,
  split: sp.n,
  flags,
  buildings,
  slots,
  trimmed: 6,
  makers,
  free,
  spareTotal: slotsUsable,
  jewelsLeft: 1 + 2 * raw.Spelunk[18][18] - opt[414]!,
  surplus: surplus.map((x) => x.i),
};
await Bun.write(process.argv[3]!, JSON.stringify(out));
console.log({
  gain,
  drags: plan.n,
  colDrags,
  split: sp.n,
  f,
  board: out.boardOnly,
  surplus: surplus.length,
  boosted: surplus.filter((x) => x.c.h).length,
  free,
  jewels: out.jewelsLeft,
  makers,
  moved: out.now.filter((x, i) => x !== out.after[i]).length,
});
console.log(
  buildings
    .map(
      (b) =>
        `${b.name} ${b.level} ${b.full ? "full" : b.unpaid ? "unpaid" : ""} slot ${b.slot} ${b.hours.toFixed(1)}h salt${b.salt} ${b.cost}/${b.have}`
    )
    .join("\n")
);
console.log(flags);
