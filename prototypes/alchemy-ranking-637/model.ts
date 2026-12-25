// PROTOTYPE (#637). Usage: bun model.ts <output of read-local-save.ts> <AlchemyDescription json> <AutoReview tiers json>
// Prints what the ways of ranking bubbles do with the Particle upgrades of 1, 7 and 30 days.
const [saveFile, descFile, tierFile] = process.argv.slice(2);
const r: any = (await Bun.file(saveFile!).json()).at(-1);
const desc: any = await Bun.file(descFile!).json();
const tiers: [string, number][][] = await Bun.file(tierFile!).json();
const NEVER = [[20, 25, 27, 29], [20, 25, 27, 29], [20, 25, 26, 28, 29], [8, 20, 27, 28]];
const CN = ["Power", "Quicc", "High-IQ", "Kazam"];
export type B = { c: number; i: number; name: string; fn: string; a: number; b: number; lv: number; liq: number; liqBase: number; active: boolean; can: boolean };
const all: B[] = [];
for (let c = 0; c < 4; c++) desc[c].forEach((d: any[], i: number) => {
  if (i > 34 || /^BUBBLE/.test(d[0])) return;
  // ingredients in d[5..8], amounts in d[11..14]
  let liq = -1, amt = 0;
  for (let k = 5; k < 9; k++) if (/^Liquid/.test(d[k])) { liq = +d[k].slice(6) - 1; amt = +d[k + 6]; }
  all.push({ c, i, name: d[0].replace(/_/g, " "), fn: d[3], a: +d[1], b: +d[2], lv: r.CauldronInfo[c][i], liq, liqBase: amt, active: d[10] === "1" || d[4] === "1", can: !NEVER[c]!.includes(i) });
});
const val = (b: B, lv: number) => b.fn === "decay" ? b.a * lv / (lv + b.b) : b.fn === "decayMulti" ? 1 + b.a * lv / (lv + b.b) : b.fn === "bigBase" ? b.a + b.b * lv : lv <= 5e4 ? b.a * lv : 5e4 * b.a + 5e4 * b.a * (lv - 5e4) / (lv + 1e5);
const share = (b: B, lv: number) => b.fn.startsWith("decay") ? lv / (lv + b.b) : b.fn === "addDECAY" ? val(b, lv) / (1e5 * b.a) : NaN;
const maxGain = (b: B) => b.fn === "decay" ? b.a / val(b, b.lv) - 1 : b.fn === "decayMulti" ? (1 + b.a) / val(b, b.lv) - 1 : Infinity;
const liqCost = (b: B, lv: number) => b.liqBase + Math.floor(lv / 20);
// prisma multiplier, from #633's table
const S = r.Spelunk, ar = r.ArcadeUpg[54], legend = (n: number) => S[18][n];
const p = S[9][28], q = S[49][28];
const pal = 6 * p / (p + 25) * (1 + 0.25 * legend(10)) * Math.max(1, 1 + q + Math.floor(q / 2)) * (S[0][8] >= 1 ? 1.5 : 1);
const mk = r.FarmUpg[68];
const looty = (r.Cards?.[1] ?? []).includes("Trophy23") ? 10 : 0;
const sig = 0.2 * r.CauldronP2W[4].filter((x: number, k: number) => k % 2 && x >= 3).length;
const arcade = 10 * ar / (ar + 100) * (ar >= 102 ? 6 : ar === 101 ? 2 : 1);
const parts = { tesseract: r.Arcane[45], arcade, sushi: r.Sushi[5].filter((x: number) => x >= 0).length > 23 ? 1 : 0, jelly: r.Research[7][9] > 36 ? 1 : 0, trophy: looty, palette: pal, sigils: sig, market: 2 * mk / (mk + 1000) * (S[50].includes(48) ? 2 : 1), legend: 3 * legend(36) };
const base = Object.values(parts).reduce((x: number, y: any) => x + y, 0);
const ms = [base, base + 50, base + 50 + arcade].map((s) => Math.min(5, 2 + s / 100));
const larry = 120 * r.CauldronInfo[3][9] / (r.CauldronInfo[3][9] + 100);
const lvls = (m: number) => { const D = larry * m, f = Math.floor(D / 100), ch = (D - f * 100) / 100 * 0.99; return ch * (1 + Math.ceil(D / 100)) + (1 - ch) * (1 + f); };
console.log("arcade lv", ar, "prisma parts", JSON.stringify(parts), "\nmultiplier without companions / 88 / 88+27:", ms.map((x) => x.toFixed(2)), "levels per upgrade", ms.map((m) => lvls(m).toFixed(2)));
const G = +(process.env.G ?? lvls(ms[0]!));
if (process.env.LIST) {
  const s = all.filter((b) => !Number.isNaN(share(b, b.lv)) && b.fn !== "addDECAY").sort((x, y) => share(x, x.lv) - share(y, y.lv));
  for (const b of s) console.log(CN[b.c], b.i, b.name, b.fn, "lv", b.lv, (100 * share(b, b.lv)).toFixed(1) + "%", "left +" + (100 * maxGain(b)).toFixed(1) + "%", b.can ? "" : "NO PARTICLE", b.active ? "active" : "", "liq" + (b.liq + 1), liqCost(b, b.lv));
  console.log("-- no highest value"); for (const b of all.filter((b) => !b.fn.startsWith("decay"))) console.log(CN[b.c], b.i, b.name, b.fn, "lv", b.lv, "one level +" + (100 * (val(b, b.lv + 1) / val(b, b.lv) - 1)).toFixed(3) + "%", b.active ? "active" : "", b.can ? "" : "NO PARTICLE");
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const N = r.OptionsListAccount[135], INC = (process.env.INC ?? "17600,16700,17800,18300").split(",").map(Number);
type St = { lv: number[]; stock: number[] };
type Pick = (st: St) => { order: number[] };
const auto = tiers.map((t) => t.map(([n, l]) => [all.findIndex((b) => norm(b.name) === norm(n) || (n.startsWith("Essence Boost-") && norm(b.name) === "essenceboost" && b.c === (n.endsWith("Orange") ? 0 : 1))), l] as const));
const miss = tiers.flat().filter(([n], k) => auto.flat()[k]![0] < 0).map((x) => x[0]);
if (miss.length) console.log("unmatched", [...new Set(miss)]);
const rel = (b: B, lv: number) => Math.log(val(b, lv + G) / val(b, lv));
const decays = (b: B) => b.fn.startsWith("decay");
const score: Record<string, (b: B, k: number, st: St) => number> = {
  "A share, literal": (b, k, st) => decays(b) || b.fn === "addDECAY" ? 1 - share(b, st.lv[k]!) : -1,
  "A share, decay only": (b, k, st) => decays(b) ? 1 - share(b, st.lv[k]!) : -1,
  "B AutoReview, then share": (b, k, st) => { for (let t = 0; t < auto.length; t++) for (const [kk, l] of auto[t]!) if (kk === k && st.lv[k]! < l) return 1000 - t * 10 + (1 - (share(b, st.lv[k]!) || 0)); return decays(b) ? 1 - share(b, st.lv[k]!) : -1; },
  "C gain per upgrade": (b, k, st) => rel(b, st.lv[k]!),
  "C gain per liquid": (b, k, st) => rel(b, st.lv[k]!) / liqCost(b, st.lv[k]!),
  "C gain per upgrade, decay only": (b, k, st) => decays(b) ? rel(b, st.lv[k]!) : -1,
  "D gain per upgrade, no active": (b, k, st) => b.active ? -1 : rel(b, st.lv[k]!),
};
const cap = [320000, 305504, 254586, 239434];
for (const [name, f] of Object.entries(score)) {
  const st: St = { lv: all.map((b) => b.lv), stock: [...r.CauldronInfo[6]] };
  let used = 0, spent = [0, 0, 0, 0], short = 0;
  for (let d = 1; d <= 30; d++) {
    if (d > 1) st.stock = st.stock.map((x, l) => Math.min(cap[l]!, x + INC[l]!));
    for (let u = 0; u < N; u++) {
      let best = -1, bs = 0;
      for (let k = 0; k < all.length; k++) { const b = all[k]!; if (!b.can) continue; const s = f(b, k, st); if (s > bs && st.stock[b.liq]! >= liqCost(b, st.lv[k]!)) { bs = s; best = k; } }
      if (best < 0) { short++; continue; }
      const b = all[best]!, c = liqCost(b, st.lv[best]!); st.stock[b.liq]! -= c; spent[b.liq]! += c; st.lv[best]! += G; used++;
    }
    if ([1, 7, 30].includes(d)) {
      const ch = all.map((b, k) => ({ b, k, d: st.lv[k]! - b.lv })).filter((x) => x.d > 0).sort((x, y) => y.d - x.d);
      const dl = (g: (b: B) => boolean) => all.reduce((s, b, k) => s + (g(b) ? Math.log(val(b, st.lv[k]!) / val(b, b.lv)) : 0), 0);
      console.log(`\n[${name}] day ${d}: used ${used}/${d * N}, liquid spent ${spent.map(Math.round)}, stock ${st.stock.map(Math.round)}; bubbles raised ${ch.length}; summed relative gain: decay ${(100 * dl(decays)).toFixed(1)}%, bigBase ${(100 * dl((b) => b.fn === "bigBase")).toFixed(1)}%, addDECAY ${(100 * dl((b) => b.fn === "addDECAY")).toFixed(1)}%; lowest share ${(100 * Math.min(...all.map((b, k) => b.can && decays(b) ? share(b, st.lv[k]!) : 1))).toFixed(1)}%`);
      console.log("   " + ch.slice(0, 12).map((x) => `${x.b.name} ${x.b.lv}->${Math.round(st.lv[x.k]!)} (+${(100 * (val(x.b, st.lv[x.k]!) / val(x.b, x.b.lv) - 1)).toFixed(1)}%)`).join("; "));
    }
  }
}
