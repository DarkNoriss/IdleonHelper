// How good the annealing is after how long, and how much runs differ. bun time.ts <save>
import { anneal } from "./anneal"; import { loadSave, makeModel } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)), now = m.rates(m.now), keep = [96, 97, 99, 102, 103, 104, 105, 107];
const W = { build: { build: 1, exp: 0, flaggy: 0 }, exp: { build: 0, exp: 1, flaggy: 0 }, equal: { build: 1, exp: 1, flaggy: 1 } };
for (const [v, rec] of [["today's 2", []], ["10 chars", keep]] as [string, number[]][]) for (const g of ["build", "exp", "equal"] as const) for (const ms of [50, 200, 1000, 5000, 30000]) {
  const n = ms > 5000 ? 3 : 8, xs: number[] = []; for (let s = 0; s < n; s++) xs.push(Math.exp(anneal(m, { w: W[g], ref: now, ms, seed: 100 + s, movePlayers: true, moveSquares: true, recruits: [...rec] }).score));
  console.log(v, g, ms + "ms", "min", Math.min(...xs).toFixed(4), "mean", (xs.reduce((a, b) => a + b) / n).toFixed(4), "max", Math.max(...xs).toFixed(4));
}
