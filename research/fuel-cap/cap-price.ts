// fuel-cap (#361): what the Fuel Capacity rows cost and give, on a Save.
// `bun research/fuel-cap/cap-price.ts <save.json>`
import { readFileSync } from "node:fs";
import { parseSushiStation } from "../../src/parsers/sushi-station";
import { knowledgeBonusTotals, fuelCapacity } from "../../src/parsers/sushi-station-formulas";
import { researchGateFromSave, shopFromSave, rowState, idAt, upgradeName, SHOP_ROWS } from "../../src/shared/sushi/upgrades";
const j = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const raw = j.save?.data ? j.save : j;
const st = parseSushiStation(raw as never)! ?? parseSushiStation(j as never)!;
const k = knowledgeBonusTotals(st.rawSushiData);
const cap = fuelCapacity(st.upgradeLevels, k, st.hasBundleV);
console.log("cap", cap.toExponential(3), "bucks/h", (st as never as Record<string, unknown>).totalBucksPerHr);
const shop = shopFromSave(st);
for (let p = 0; p < SHOP_ROWS; p++) {
  const id = idAt(p);
  if (id < 1 || id > 12) continue;
  const lv = [...st.upgradeLevels]; lv[id]!++;
  const r = rowState(shop, p) as Record<string, unknown>;
  console.log(upgradeName(id), "Lv", st.upgradeLevels[id], "cap x", (fuelCapacity(lv, k, st.hasBundleV) / cap).toFixed(4), JSON.stringify(r).slice(0, 200));
}
import { candidateFor, metricsOf, positionOf } from "../../src/shared/sushi/upgrades";
const bph = 2.4e36;
let sh = shop, capNow = cap, spent = 0;
for (const id of [2, 3, 4, 5, 9, 10, 11, 12]) { const c = candidateFor(shop, positionOf(id), metricsOf(shop)) as unknown as { cost: number; gain?: number }; console.log(upgradeName(id), c?.cost.toExponential(2), "hours of bucks", (c?.cost / bph).toFixed(3)); }
// Greedy cap: the row with the most ln(cap) per buck.
const marks = [1.05, 1.1, 1.25, 1.5, 2, 3, 4, 6, 8, 10, 12, 16, 24]; let mi = 0;
let lv = [...st.upgradeLevels];
for (let i = 0; i < 4000 && mi < marks.length; i++) {
  let best: { id: number; cost: number; r: number } | null = null;
  for (const id of [1, 2, 3, 4, 5]) {
    const c = candidateFor({ ...shop, levels: lv }, positionOf(id), metricsOf(shop)) as unknown as { cost: number } | null;
    if (!c) continue;
    const l2 = [...lv]; l2[id]!++;
    const r = Math.log(fuelCapacity(l2, k, st.hasBundleV) / fuelCapacity(lv, k, st.hasBundleV)) / c.cost;
    if (!best || r > best.r) best = { id, cost: c.cost, r };
  }
  if (!best) break;
  lv[best.id]!++; spent += best.cost;
  const x = fuelCapacity(lv, k, st.hasBundleV) / cap;
  while (mi < marks.length && x >= marks[mi]!) { console.log(`cap x${marks[mi]} costs ${spent.toExponential(2)} bucks = ${(spent / bph).toPrecision(2)} h of bucks; levels ${lv.slice(1, 6)}`); mi++; }
}
