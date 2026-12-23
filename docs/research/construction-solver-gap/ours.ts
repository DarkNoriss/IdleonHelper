// Runs the app's own solver on the Save and scores its board by the formulas of #463.
// bun ours.ts <save> <build|exp|flaggy> <seconds> <asis|fixed>; "fixed" corrects the Player EXP and the EXP percent first.
import { parseConstruction } from "../../../src/parsers/construction";
import { solver } from "../../../src/bun/scripts/world3/construction/construction-solver";
import { getKeyFromPosition } from "../../../src/bun/scripts/world3/construction/construction-utils";
import { setSolverLogger } from "../../../src/bun/scripts/world3/construction/solver-logger";
import { drags } from "./anneal"; import { loadSave, makeModel, smallPct } from "./model";
const [file, goal, sec, mode] = process.argv.slice(2) as [string, "build" | "exp" | "flaggy", string, string];
const s = await loadSave(file), m = makeModel(s), now = m.rates(m.now);
const CogM: Record<string, unknown> = {};
s.M.forEach((c, i) => { if (Object.keys(c).length && !smallPct(s.O[i]!)) CogM[i] = c; });
const raw: any = { data: { CogM: JSON.stringify(CogM), CogO: JSON.stringify(s.O), FlagU: JSON.stringify(s.U), FlagP: JSON.stringify(s.P), GemItemsPurchased: JSON.stringify(s.gem) } };
const p = parseConstruction(raw);
if (mode === "fixed") { p.smallCogBonuses.exp = 0; for (const c of Object.values(p.cogs)) if (c.isPlayer) c.expGain = m.baseB.get(c.key)!; }
const log: string[] = []; const T0 = performance.now();
const add = (x: string) => { log.push(((performance.now() - T0) / 1000).toFixed(1) + "s " + x); };
setSolverLogger({ log: add, info: add, warn: add, error: add });
const firsts: string[] = []; let lastPct = -1;
const r = await solver(p, { focus: goal === "build" ? "buildRate" : goal, flaggy: 1 } as any, Number(sec) * 1000, {
  onProgress: (q) => { if (q.improvementPct > lastPct + 0.5) { lastPct = q.improvementPct; firsts.push((q.elapsedMs / 1000).toFixed(0) + "s:" + q.improvementPct.toFixed(1) + "%"); } } });
const wall = (performance.now() - T0) / 1000; const at = new Int32Array(m.now);
for (const st of r!.steps) { const a = getKeyFromPosition(st.from.location, st.from.x, st.from.y), b = getKeyFromPosition(st.to.location, st.to.x, st.to.y); const t = at[a]!; at[a] = at[b]!; at[b] = t; }
const x = m.rates(at);
console.log(JSON.stringify({ goal, sec, mode, wall: +wall.toFixed(1), build: +(x.build / now.build).toFixed(4), exp: +(x.exp / now.exp).toFixed(4), flaggy: +(x.flaggy / now.flaggy).toFixed(4), steps: r!.steps.length, drags: drags(m, at), restarts: log.filter((l) => l.includes("Restart")).map((l) => l.replace(/ - score=\S+/, "")), end: log.slice(-2), climb: firsts.slice(-6) }));
