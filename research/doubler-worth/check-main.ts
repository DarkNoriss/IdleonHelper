// Same metrics with main's own Spelunk[52] read (#384), to check the table.
import { readFileSync } from "node:fs";
import { parseSushiStation } from "@/parsers/sushi-station";
import { shopMetrics, upgradeName } from "@/shared/sushi/upgrades";
import { stationModelFromSave, lnRatio, fuelGen, autoCookTier } from "@/shared/sushi/optimizer";
import { saveBoard } from "@/shared/sushi/knowledge-rate";
const snap = JSON.parse(readFileSync(process.argv[2]!, "utf8").replace(/^(\uFEFF|ï»¿)/, ""));
const save = snap.save ?? snap;
const at = (ids: number[]) => {
  const root = structuredClone(save); const d = root.data ?? root;
  const sp = typeof d.Spelunk === "string" ? JSON.parse(d.Spelunk) : d.Spelunk;
  sp[52] = ids; d.Spelunk = JSON.stringify(sp);
  const st = parseSushiStation(root)!; const b = saveBoard(st); const m = stationModelFromSave(st); const s = shopMetrics(st);
  return { n: st.doubledUpgrades, b: s.bucksPerHour(st.upgradeLevels), p: s.progressPerHour(st.upgradeLevels), g: fuelGen(m, b), c: m.fuelCap, t: autoCookTier(m, b).tier };
};
const z = at([]);
for (const id of [41, 43, 32, 33, 12, 11, 4, 3, 36, 35]) { const a = at([id]); console.log(upgradeName(id), a.n, "bucks", lnRatio(a.b, z.b).toFixed(4), "gen", lnRatio(a.g, z.g).toFixed(4), "cap", lnRatio(a.c, z.c).toFixed(4), "progress", lnRatio(a.p, z.p).toFixed(4), a.t); }
