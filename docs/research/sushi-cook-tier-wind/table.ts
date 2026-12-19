import { readdirSync, readFileSync } from "node:fs";
const dir = `${import.meta.dir}/runs`;
const rows = readdirSync(dir).flatMap((f) => { try { return [JSON.parse(readFileSync(`${dir}/${f}`, "utf8"))]; } catch { return []; } });
rows.sort((a, b) => a.shape.localeCompare(b.shape) || a.cap - b.cap || a.index - b.index);
const f = (x: number) => (x >= 1000 ? x.toExponential(1) : x.toFixed(2));
console.log("| shape | policy | cap | Progress/fuel (median) | 2nd half /fuel | Cooks+low lifts /fuel | lifts/Cook | low lifts/Cook | high lifts/h | log2 high-lift Progress/h | Cooks/h | drags/h | waste % | best Burst Combo | max chain |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of rows) console.log(`| ${r.shape} | ${r.index} ${r.policy} | ${r.cap > 100 ? "none" : r.cap} | ${f(r.perFuelMedian)} | ${f(r.secondHalfPerFuelMedian)} | ${f(r.lowPerFuel)} | ${f(r.liftsPerCook)} | ${f(r.lowLiftsPerCook)} | ${f(r.highLiftsPerHour)} | ${r.log2HighLiftProgressPerHour.toFixed(1)} | ${f(r.cooksPerHour)} | ${f(r.dragsPerHour)} | ${r.wastePct.toFixed(1)} | ${r.bestBurstCombo} | ${r.maxChain} |`);
