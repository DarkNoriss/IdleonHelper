// #379: the Doubler ranking of ADR 0053, on a real Save, on main's own
// Spelunk[52] read. bun research/doubler-worth/rank.ts <save.json> <session.jsonl | ->
import { readFileSync } from "node:fs";
import { parseSushiStation } from "@/parsers/sushi-station";
import {
  computeUniqueSushi, knowledgeBonusTotals, knowledgeExpPerCreation,
  knowledgeXpReq, upgCost, upgLvReq, upgradeQTY, SUSHI_UPG,
} from "@/parsers/sushi-station-formulas";
import { heldCycleOf } from "@/shared/sushi/fuel-bank";
import { levelsTaken, stationTerms, WEIGHTS } from "@/shared/sushi/knowledge";
import { creationsFromCooks, type CycleHistory, creationsFromSummaries, saveBoard } from "@/shared/sushi/knowledge-rate";
import { cookProgressPerHour, cookTierOnBar, cookTierPick, fuelCost, stationModelFromSave, windPaceOf } from "@/shared/sushi/optimizer";
import { positionOf, savedBestCombo, shopMetrics, upgradeName } from "@/shared/sushi/upgrades";
import { salt } from "@/shared/sushi/rules";
import { sushiProgress } from "@/shared/sushi/planner";
import type { SushiStationData } from "@/types/sushi-station";

const ELIGIBLE = [1,2,3,4,5,8,9,10,11,12,20,21,22,30,31,32,33,34,35,36,37,38,40,41,43];
const H = 3_600_000;
const [savePath, sessionPath] = process.argv.slice(2);
const snap = JSON.parse(readFileSync(savePath!, "utf8").replace(/^\uFEFF/, ""));
const st0 = parseSushiStation(snap.save ?? snap.data ?? snap)!;
const cycles = sessionPath === "-" ? [] : readFileSync(sessionPath!, "utf8").split("\n").filter(Boolean)
  .map((l) => JSON.parse(l)).filter((c) => c.result === "done");
const hours = cycles.reduce((s, c) => s + (c.end - c.start) / H, 0);
const end = cycles.at(-1)?.end ?? 0;
const PLAY = Number(process.env.PLAY_H ?? 24); // hours of the last day Auto played
const history: CycleHistory | undefined = cycles.length ? { now: end, summaries: cycles.map((c, i) => ({
  ...c, start: i === 0 ? end - 25 * H : c.start,
  creations: c.creations.map((x: any) => ({ tier: x.tier, count: (x.count * PLAY) / hours })) })) } : undefined;
const realized = cycles.length ? cycles.reduce((a, c) => a + c.progressAfter - c.progressBefore, 0) / hours * PLAY / 24 : null;
const board = saveBoard(st0);
const creations = (history && creationsFromSummaries(history)) ?? creationsFromCooks(st0);
const raw = st0.rawSushiData as number[][];
const totals0 = knowledgeBonusTotals(raw);
const unique = computeUniqueSushi(raw);
const DAYS = Number(process.env.K_DAYS ?? 7);
const onBar = cookTierOnBar(Number(raw[4]?.[4] ?? 0));
const held = heldCycleOf(history);
const m0 = stationModelFromSave(st0);
const pace0 = windPaceOf(m0, board, onBar);
const fillHold = pace0 !== null && pace0.budget == null;
const tier0 = fillHold ? cookTierPick(m0, pace0!, onBar).tier : 0;
const saltP = salt(board, unique).lifts.reduce((a, l) => a + l.chance * (sushiProgress(l.to) - sushiProgress(l.from)), 0);
const saltRate = realized ?? (fillHold ? null : cookProgressPerHour(m0, board));

const knowledge = (s: SushiStationData): number => {
  let sushi = structuredClone(raw);
  const steps = DAYS * 4;
  for (let i = 0; i < steps; i++) {
    const exp = knowledgeExpPerCreation(s.upgradeLevels, s.doubledUpgrades, knowledgeBonusTotals(sushi), false, 1);
    const extra = Array.from({ length: 64 }, (_, t) => ((creations.get(t + 1) ?? 0) * exp * DAYS * 24) / steps);
    const b = levelsTaken({ exp: sushi[6]!, levels: sushi[7]!.slice(0, 64) }, extra);
    sushi = [...sushi]; sushi[6] = [...b.exp]; sushi[7] = [...b.levels];
  }
  const smooth = [...sushi];
  smooth[7] = sushi[7]!.map((lv, t) => lv + (sushi[6]![t] ?? 0) / knowledgeXpReq(lv));
  // What Knowledge multiplies, at the Save's own Upgrades and Doublers.
  return stationTerms(smooth, st0).reduce((s, v, i) => s + WEIGHTS[i]! * Math.log(v), 0);
};
const kMemo = new Map<string, number>();
const parts = (s: SushiStationData) => {
  const L = s.upgradeLevels, D = s.doubledUpgrades;
  const m = shopMetrics(s);
  const free = Math.min(0.6, (upgradeQTY(21, L, D) + (totals0[5] ?? 0)) / 100);
  const uses = 1 / (1 - free);
  const saffron = (L[19] ?? 0) >= 1 ? uses * Math.round(1 + upgradeQTY(22, L, D)) : 0;
  const model = stationModelFromSave(s);
  let progress: number;
  if (fillHold) {
    const g = windPaceOf(model, board, onBar)!.fuelGen / 3600;
    const R = held.otherSeconds;
    progress = -Math.log(R + Math.max(0, held.cooks * fuelCost(tier0) - g * R) / g);
  } else progress = Math.log(cookProgressPerHour(model, board));
  const saltH = (L[17] ?? 0) >= 1 && saltRate ? (uses * saltP) / saltRate : 0;
  const key = [knowledgeExpPerCreation(L, D, totals0, false, 1)].join();
  if (!kMemo.has(key)) kMemo.set(key, knowledge(s));
  return {
    bucks: Math.log(m.bucksPerHour(L)) + Math.log1p(saffron / 24),
    price: Math.log(1 + upgradeQTY(36, L, D) / 100),
    progress: progress + Math.log1p(saltH / 24),
    knowledge: kMemo.get(key)!,
  };
};
const score = (s: SushiStationData) => { const p = parts(s); return p.bucks + p.price + p.progress + p.knowledge; };
const gate = Math.max(...st0.researchByCharacter);
const budget = shopMetrics(st0).bucksPerHour(st0.upgradeLevels) / 4;
/** The row at its level now, or the one 15 minutes of bucks a level buys. */
const raised = (s: SushiStationData, id: number): SushiStationData => {
  let lv = s.upgradeLevels[id] ?? 0;
  const max = SUSHI_UPG[id]![1] as number;
  while (lv < max && upgCost(positionOf(id), Object.assign([...s.upgradeLevels], { [id]: lv }), s.doubledUpgrades, totals0, unique) <= budget) lv++;
  return { ...s, upgradeLevels: Object.assign([...s.upgradeLevels], { [id]: lv }) };
};
const withD = (s: SushiStationData, id: number) => ({ ...s, doubledUpgrades: [...s.doubledUpgrades, id] });
const gain = (s: SushiStationData, id: number) => { const r = raised(s, id); return score(withD(r, id)) - score(r); };

console.log(`# ${savePath!.split(/[\\/]/).slice(-2).join("/")} play ${PLAY} h; fillHold ${fillHold} Tier ${tier0} held ${JSON.stringify(held)}; Research ${gate}; realized ${realized?.toExponential(2)}; Creations from ${history ? "summaries" : "cooks"}`);
const t0 = performance.now();
const rows = ELIGIBLE.map((id) => ({ id, g: gain(st0, id), lv: raised(st0, id).upgradeLevels[id]!, locked: upgLvReq(positionOf(id)) > gate })).sort((a, b) => b.g - a.g);
for (const r of rows) if (r.g > 1e-3) console.log(`${r.locked ? "  (locked)" : ""} ${upgradeName(r.id)} Lv ${st0.upgradeLevels[r.id]}>${r.lv}: ${r.g.toFixed(4)}`);
console.log(`one pass ${(performance.now() - t0).toFixed(0)} ms`);
const open = rows.filter((r) => !r.locked && r.g > 1e-3).map((r) => r.id);
let s = st0; const greedy: number[] = []; const out: string[] = [];
while (greedy.length < 6) {
  const c = open.filter((id) => !greedy.includes(id)).map((id) => ({ id, g: gain(s, id) })).sort((a, b) => b.g - a.g)[0];
  if (!c || c.g < 1e-3) break;
  greedy.push(c.id); out.push(`${upgradeName(c.id)} ${c.g.toFixed(3)}`); s = withD(s, c.id);
}
console.log(`greedy: ${out.join("; ")} (${(performance.now() - t0).toFixed(0)} ms)`);
// Best set of N, exhaustively
const value = (ids: readonly number[]) => score(ids.reduce(withD, ids.reduce(raised, st0))) - score(ids.reduce(raised, st0));
function* sets(n: number, from = 0): Generator<number[]> { if (n === 0) { yield []; return; } for (let i = from; i < open.length; i++) for (const r of sets(n - 1, i + 1)) yield [open[i]!, ...r]; }
for (const n of [2, 3, 4]) {
  let best: number[] = [], bv = -1;
  for (const x of sets(n)) { const v = value(x); if (v > bv) { bv = v; best = x; } }
  console.log(`best ${n}: ${best.map(upgradeName).join(", ")} ${bv.toFixed(4)}; greedy ${value(greedy.slice(0, n)).toFixed(4)}`);
}
void savedBestCombo;
