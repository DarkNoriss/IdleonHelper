// The build rate against EXP curve of the board, for two sets of characters. bun balance.ts <save> <ms>
import { anneal, drags } from "./anneal"; import { loadSave, makeModel } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)), now = m.rates(m.now), ms = Number(process.argv[3]);
const all = [96, 97, 99, 102, 103, 104, 105, 106, 107], keep = all.filter((x) => x !== 106);
for (const [v, rec] of [["today's 2", []], ["10, one makes Ultis", keep], ["all 11", all]] as [string, number[]][])
  for (const w of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) {
    const x = anneal(m, { w: { build: 1 - w + 1e-6, exp: w + 1e-6, flaggy: rec.length ? 1e-4 : 0 }, ref: now, ms, seed: 11, restarts: 40, movePlayers: true, moveSquares: true, recruits: [...rec] });
    console.log(v.padEnd(20), "EXP weight", w.toFixed(1), "build x" + (x.rates.build / now.build).toFixed(3), "exp x" + (x.rates.exp / now.exp).toFixed(3), "flaggy x" + (x.rates.flaggy / now.flaggy).toFixed(3), "chars", [...x.at.slice(0, 96)].filter((i) => i >= 0 && m.isP(i)).length, "drags", drags(m, x.at));
  }
