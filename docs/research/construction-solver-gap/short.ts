// Many short annealings against one long one, for the balanced goals. bun short.ts <save>
import { anneal } from "./anneal"; import { loadSave, makeModel } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)), now = m.rates(m.now), keep = [96, 97, 99, 102, 103, 104, 105, 107];
for (const [v, rec] of [["today's 2", []], ["10 chars", keep]].slice(Number(process.argv[3] ?? 0)) as [string, number[]][]) for (const [ms, restarts] of [[2000, 1], [2000, 20], [10000, 1], [10000, 20], [10000, 100]] as const) {
  const xs: number[] = []; for (let s = 0; s < 5; s++) xs.push(Math.exp(anneal(m, { w: { build: 1, exp: 1, flaggy: 1 }, ref: now, ms, restarts, seed: 300 + s, movePlayers: true, moveSquares: true, recruits: [...rec] }).score));
  console.log(v, ms + "ms in", restarts, "min", Math.min(...xs).toFixed(3), "mean", (xs.reduce((a, b) => a + b) / 5).toFixed(3), "max", Math.max(...xs).toFixed(3));
}
