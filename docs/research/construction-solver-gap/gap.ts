import { anneal } from "./anneal"; import { loadSave, makeModel } from "./model";
const m = makeModel(await loadSave(process.argv[2]!)); const ms = Number(process.argv[3] ?? 3000), runs = Number(process.argv[4] ?? 3);
const now = m.rates(m.now); console.log("now", now, "D", m.D);
const one = { build: { build: 1, exp: 0, flaggy: 0 }, exp: { build: 0, exp: 1, flaggy: 0 }, flaggy: { build: 0, exp: 0, flaggy: 1 } };
for (const [v, o] of [["stay", {}], ["move", { movePlayers: true, moveSquares: true }], ["all11", { movePlayers: true, moveSquares: true, recruits: [96, 97, 99, 102, 103, 104, 105, 106, 107] }], ["keep1", { movePlayers: true, moveSquares: true, recruits: [96, 97, 99, 102, 103, 104, 105, 107] }]] as const)
  for (const g of ["build", "exp", "flaggy"] as const)
    for (let r = 0; r < runs; r++) {
      const x = anneal(m, { ...o, recruits: [...((o as any).recruits ?? [])], w: one[g], ref: now, ms, seed: r + 1 });
      console.log(v, g, r, "x" + (x.rates[g] / now[g]).toFixed(4), "others", (["build", "exp", "flaggy"] as const).map((k) => k + " " + (x.rates[k] / now[k]).toFixed(3)).join(" "), "chars", [...x.at.slice(0, 96)].filter((i) => i >= 0 && m.isP(i)).length, (x.steps / 1e6).toFixed(1) + "M");
    }
