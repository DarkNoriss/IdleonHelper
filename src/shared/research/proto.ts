// PROTOTYPE, throwaway: the best layout over 7 days, left alone (#781).
import { KNOWN, MULTIPLIER, withFewFound } from "./testing/known-account";
import { planLenses as p30 } from "./lens-plan";
import { planLenses as p7 } from "./proto-lens7";
import { playForward, openObservations, lensesPerObservation, type ResearchAccount, type PlacedLens } from "./rules";
import { OBSERVATIONS } from "./tables";
let plays = 0;
const M = MULTIPLIER;
const earn = (a: ResearchAccount, l: readonly PlacedLens[], h = 168) => { plays++; return playForward({ ...a, lenses: l }, M, h).value.earned; };
const usable = (a: ResearchAccount) => OBSERVATIONS.slice(0, openObservations(a)).flatMap((o, i) => a.observations[i]?.found && a.level >= o.level ? [i] : []);
export const climb = (a: ResearchAccount, start: readonly PlacedLens[]) => {
  let cur = [...start]; let v = earn(a, cur); const U = usable(a); const cap = lensesPerObservation(a.level);
  for (;;) {
    let best: PlacedLens[] | null = null; let bv = v * (1 + 1e-6);
    const seen = new Set<string>();
    const tryIt = (n: PlacedLens[]) => { const k = n.map((l) => `${l.kind}${l.observation}`).sort().join(); if (seen.has(k)) return; seen.add(k); const x = earn(a, n); if (x > bv) { bv = x; best = n; } };
    for (let i = 0; i < cur.length; i++) {
      for (const u of U) if (u !== cur[i]!.observation && cur.filter((l) => l.observation === u).length < cap) tryIt(cur.map((l, k) => k === i ? { ...l, observation: u } : l));
      for (let j = i + 1; j < cur.length; j++) if (cur[i]!.kind !== cur[j]!.kind) tryIt(cur.map((l, k) => k === i ? { ...l, observation: cur[j]!.observation } : k === j ? { ...l, observation: cur[i]!.observation } : l));
    }
    if (!best) return { lenses: cur, v }; cur = best; v = bv;
  }
};
const strip = ({ counted: _, ...a }: ResearchAccount): ResearchAccount => a;
export const plan7 = (a: ResearchAccount) => {
  const s = [a.lenses, p7({ account: a, multiplier: M }).invest.lenses, p7({ account: a, multiplier: M }).once.lenses, p30({ account: a, multiplier: M }).invest.lenses];
  const r = s.map((x) => ({ seed: earn(a, x), ...climb(a, x) }));
  return r;
};
for (const [n, a0] of [["known", KNOWN], ["few", withFewFound(KNOWN)]] as const) {
  let a = strip(a0); console.log("==", n, "lenses", a.lenses.length, "usable", usable(a).length);
  const now = earn(a, a.lenses); plays = 0; const t = performance.now(); const r = plan7(a);
  console.log("ms", Math.round(performance.now() - t), "plays", plays, "gain% [now,p7,once,p30] seed->climbed", r.map((x) => [(100 * (x.seed / now - 1)).toFixed(2), (100 * (x.v / now - 1)).toFixed(2)].join("->")).join("  "));
  // Placed once, then played on: what a new plan would gain at each later Save (every 6 h).
  a = { ...a, lenses: r.reduce((p, q) => q.v > p.v ? q : p).lenses };
  const out: string[] = [];
  for (let h = 0; h <= 14 * 24; h += 12) {
    const base = earn(a, a.lenses); const b = Math.max(...plan7(a).map((x) => x.v));
    out.push(`${h}h:${(100 * (b / base - 1)).toFixed(2)}`);
    a = strip(playForward(a, M, 12).value.account);
  }
  console.log("gain% of a new plan, layout left alone:", out.join(" "));
}
