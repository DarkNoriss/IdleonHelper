// Does a stricter trash rule for boosted Cogs cost anything? bun trash.ts <rt.json> <nUlti> <nJewel> <seed> <ms>
import { anneal } from "../construction-solver-gap/anneal";
import { makeModel, loadSave, rng, type Cog } from "../construction-solver-gap/model";
const [f, nu, nj, seed, ms] = [process.argv[2]!, ...process.argv.slice(3).map(Number)] as [string, number, number, number, number];
const R = rng(seed), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
const news: Cog[] = [];
for (let i = 0; i < nu; i++) if (R() < 0.1) {
  const h = R() < 0.6 ? (R() < 0.25 ? "up" : R() < 0.334 ? "down" : R() < 0.5 ? "left" : "right") : R() < 0.4 ? "row" : R() < 0.8 ? "column" : "corners";
  const k = R() < 0.5 ? "e" : R() < 0.3 ? "g" : R() < 0.3 ? "f" : "j"; news.push({ h, [k]: ri(20, 65) });
}
for (let i = 0; i < nj; i++) { const t = ri(1, 5); news.push({ h: R() < 0.5 ? "row" : "column", [R() < 0.5 ? "e" : "f"]: ri(30, 40) + 23 * t, d: 60 }); }
const s = await loadSave(f);
// virtual pool: the tools hold 228 places, so plain spares give way
const kinds = ["e", "f", "g", "j"] as const;
type It = { c: Cog; o: string };
const all: It[] = [];
for (let i = 108; i < 228; i++) if (s.O[i] !== "Blank" && !s.O[i]!.startsWith("CogSm")) all.push({ c: s.M[i]!, o: s.O[i]! });
const spareB = all.filter((x) => x.c.h && !x.o.startsWith("CogY")), yang = all.filter((x) => x.o.startsWith("CogY"));
const plainBest = all.filter((x) => !x.c.h).sort((a, b) => (b.c.d ?? 0) - (a.c.d ?? 0));
const pool = [...spareB, ...news.map((c) => ({ c, o: "Cog3X" }))];
const boardB: Cog[] = []; for (let i = 0; i < 96; i++) if (s.M[i]!.h && !/^(Player|CogY|CogZ)/.test(s.O[i]!)) boardB.push(s.M[i]!);
const count = (rule: number) => pool.filter((x) => keep(x, rule)).length;
/** rule K: stays when, among all owned of its shape, fewer than K are at least as good in every boost. */
const keep = (x: It, K: number) => {
  if (K === Infinity) return true;
  if (!((x.c.e ?? 0) + (x.c.f ?? 0) + (x.c.g ?? 0))) return false;
  let n = 0;
  for (const c of [...boardB, ...pool.map((p) => p.c)]) if (c !== x.c && c.h === x.c.h && (["e", "f", "g"] as const).every((k) => (c[k] ?? 0) >= (x.c[k] ?? 0)) && ((c.e ?? 0) + (c.f ?? 0) + (c.g ?? 0) > (x.c.e ?? 0) + (x.c.f ?? 0) + (x.c.g ?? 0) || pool.findIndex((p) => p.c === c) < pool.indexOf(x))) n++;
  return n < K;
};
const goals: [string, [number, number, number]][] = [["auto 4:1:1", [1, 1, 4]], ["build", [4, 1, 0.05]], ["exp", [1, 4, 0.05]], ["b+e", [1, 1, 0]]];
const rec = [96, 97, 99, 102, 103, 104, 105, 107].filter((i) => s.O[i]!.startsWith("Player"));
const base: number[] = [];
for (const [K, L] of [[12, 12], [10, 4], [8, 4], [8, 3], [6, 4], [4, 4]] as [number, number][]) {
  const kept = pool.filter((x) => keep(x, x.c.h === "row" || x.c.h === "column" ? K : L)), out: string[] = [];
  const O = [...s.O], M = [...s.M];
  const items = [...yang, ...kept, ...plainBest].slice(0, 120);
  for (let i = 0; i < 120; i++) { O[108 + i] = items[i]?.o ?? "Blank"; M[108 + i] = items[i]?.c ?? {}; }
  const m = makeModel({ ...s, O, M }), ref = m.rates(m.now);
  for (let g = 0; g < goals.length; g++) {
    const w = goals[g]![1]; let b = -Infinity;
    for (const sd of [1, 2]) b = Math.max(b, anneal(m, { w: { build: w[0] + 1e-9, exp: w[1] + 1e-9, flaggy: w[2] + 1e-9 }, ref, ms, seed: sd, restarts: 40, movePlayers: true, moveSquares: true, recruits: rec }).score / (w[0] + w[1] + w[2]));
    if (K === 12) base[g] = b;
    out.push(`${goals[g]![0]} ${((Math.exp(b - base[g]!) - 1) * 100).toFixed(1)}%`);
  }
  console.log("row+col", K, "other", L, "spare boosted kept", kept.length, "of", pool.length, K === Infinity && kept.length + yang.length > 120 ? "(cut to 120)" : "", "|", out.join("  "));
}
