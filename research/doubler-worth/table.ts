// #378: what one Doubler adds on each eligible Upgrade, on a real Save.
// bun research/doubler-worth/table.ts <save.json> <session.jsonl | -> [shop]
// A Doubler is a level with DOUBLED added (this branch's upgradeQTY).
import { readFileSync } from "node:fs";
import { parseSushiStation } from "@/parsers/sushi-station";
import {
  computeUniqueSushi,
  computeCurrencyMulti,
  currencyPerTier,
  DOUBLED,
  knowledgeBonusTotals,
  knowledgeExpPerCreation,
  upgCost,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import {
  autoCookTier,
  fuelCost,
  fuelGen,
  lnRatio,
  slotMultiplier,
  stationModelFromSave,
} from "@/shared/sushi/optimizer";
import { levelsTaken, stationTerms, WEIGHTS } from "@/shared/sushi/knowledge";
import {
  type CycleHistory,
  knowledgeRateFromSave,
  saveBoard,
} from "@/shared/sushi/knowledge-rate";
import { upgradeTerms } from "@/shared/sushi/upgrade-terms";
import {
  applyPick,
  decideUpgrade,
  positionOf,
  savedBestCombo,
  type Shop,
  shopMetrics,
  upgradeName,
} from "@/shared/sushi/upgrades";
import { comboMulti, salt } from "@/shared/sushi/rules";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";

const ELIGIBLE = [
  1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 20, 21, 22, 30, 31, 32, 33, 34, 35, 36, 37,
  38, 40, 41, 43,
];
const H = 3_600_000;
const [savePath, sessionPath, ...flags] = process.argv.slice(2);
const snap = JSON.parse(
  readFileSync(savePath!, "utf8").replace(/^(\uFEFF|ï»¿)/, "")
);
const station = parseSushiStation(snap.save ?? snap.data ?? snap)!;
const cycles: CycleSummary[] =
  sessionPath === "-"
    ? []
    : readFileSync(sessionPath!, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((c: CycleSummary) => c.result === "done");
const hours = cycles.reduce((s, c) => s + (c.end - c.start) / H, 0);
const end = cycles.at(-1)?.end ?? 0;
// The session's Cycles as if Auto played like this for the whole window.
const history: CycleHistory | undefined =
  cycles.length === 0
    ? undefined
    : {
        now: end,
        summaries: cycles.map((c, i) => ({
          ...c,
          start: i === 0 ? end - 25 * H : c.start,
          creations: c.creations.map((x) => ({
            tier: x.tier,
            count: (x.count * 24) / hours,
          })),
        })),
      };

const L0 = station.upgradeLevels;
const withD = (levels: readonly number[], id: number): number[] => {
  const l = [...levels];
  if (Math.floor(l[id] ?? 0) >= 1) l[id] = (l[id] ?? 0) + DOUBLED;
  return l;
};
const raw = station.rawSushiData as number[][];
const board = saveBoard(station);
const metrics = shopMetrics(station);
const terms = upgradeTerms(station, history);
const rate = knowledgeRateFromSave(station, history);
const model = (levels: readonly number[]) =>
  stationModelFromSave({ ...station, upgradeLevels: [...levels] });

// --- Sasaphrax Saffron at every tier-up (game code, NewSushiInstaMoney) ---
const multi = (levels: readonly number[]) =>
  computeCurrencyMulti(
    levels,
    raw,
    computeUniqueSushi(raw),
    knowledgeBonusTotals(raw),
    station.externalSources
  ) * comboMulti(savedBestCombo(station));
const slotMults = board.positions.flatMap((p, at) =>
  p.kind === "slot"
    ? [slotMultiplier(p.plate, board.fires[at % 15] ?? -1, model(L0))]
    : []
);
const meanSlot = slotMults.reduce((a, b) => a + b, 0) / slotMults.length;
const creations = new Map<number, number>();
for (const c of cycles)
  for (const x of c.creations)
    creations.set(x.tier, (creations.get(x.tier) ?? 0) + x.count / hours);
const instantPerHour = (levels: readonly number[], slot: number) => {
  const pay = Math.round(upgradeQTY(22, levels) / 60);
  let sum = 0;
  for (const [t, n] of creations) sum += n * currencyPerTier(t - 1);
  return pay * sum * multi(levels) * slot;
};

// --- Realized Progress: ADR 0052's Cycle, fitted to the session ---
const fills = cycles.length
  ? cycles.map((c) => (c.end - c.start) / 1000)
  : [154];
const meanCycle = fills.reduce((a, b) => a + b, 0) / fills.length;
const N = cycles.length
  ? cycles.reduce((s, c) => s + c.cooks, 0) / cycles.length
  : 61;
const FILL_S = Number(process.env.FILL_S ?? 45);
const R = meanCycle - FILL_S;
const cycleSeconds = (levels: readonly number[], capped: boolean) => {
  const m = model(levels);
  const pick = autoCookTier(m, board);
  const g = (pick.fuelGen ?? fuelGen(m, board)) / 3600;
  const need = N * fuelCost(pick.tier);
  const bank = capped ? Math.min(m.fuelCap, g * R) : g * R;
  return { s: R + Math.max(0, need - bank) / g, tier: pick.tier, g, cap: m.fuelCap };
};
/** One Tier up on the bar gains 0-9 % Progress a Cycle (ADR 0050's bench). */
const TIER_UP = Math.log(1.045);
const realized = (levels: readonly number[], capped: boolean) => {
  const a = cycleSeconds(L0, capped);
  const b = cycleSeconds(levels, capped);
  return Math.log(a.s / b.s) + TIER_UP * (b.tier - a.tier);
};

// --- Knowledge over a horizon, level prices counted ---
const knowledgeLn = (levels: readonly number[], days: number): number => {
  let sushi = structuredClone(raw);
  const steps = Math.max(4, days * 4);
  for (let i = 0; i < steps; i++) {
    const totals = knowledgeBonusTotals(sushi);
    const exp = knowledgeExpPerCreation(levels, totals, false, 1);
    const extra = Array.from(
      { length: 64 },
      (_, t) => ((creations.get(t + 1) ?? 0) * exp * days * 24) / steps
    );
    const bank = levelsTaken(
      { exp: sushi[6]!, levels: sushi[7]!.slice(0, 64) },
      extra
    );
    sushi = [...sushi];
    sushi[6] = [...bank.exp];
    sushi[7] = [...bank.levels];
  }
  // A part level counts as its share of the next (the take is a step).
  const req = (lv: number) => (3 + lv + lv ** 1.5) * 1.5 ** Math.max(0, lv - 2);
  const smooth = [...sushi];
  smooth[7] = sushi[7]!.map((lv, t) => lv + (sushi[6]![t] ?? 0) / req(lv));
  const b = stationTerms(smooth, station);
  return WEIGHTS.reduce((s, w, i) => s + w * Math.log(b[i]!), 0);
};

// --- What the bucks buy: the shop's greedy pick over a window ---
const income = (levels: readonly number[], slot: number) =>
  metrics.bucksPerHour(levels) + instantPerHour(levels, slot);
const shopAfter = (levels: readonly number[], windowHours: number) => {
  let shop: Shop = {
    levels,
    bucks: 0,
    gate: { level: Math.max(...station.researchByCharacter) },
    station,
  };
  let t = 0;
  let buys = 0;
  const step = windowHours / 24;
  while (t < windowHours) {
    shop = { ...shop, bucks: shop.bucks + income(shop.levels, 1) * step };
    t += step;
    for (let i = 0; i < 100; i++) {
      const d = decideUpgrade(shop, { extraTerms: terms });
      if (d.kind !== "buy") break;
      shop = applyPick(shop, d.pick);
      buys++;
    }
  }
  return { levels: shop.levels, buys };
};

const PLAY_H = Number(process.env.PLAY_H ?? 24);
const SLOT = Number(process.env.SLOT ?? 1);
/** ln of a day's bucks over the hourly rate's 24 h (Saffron, tier-ups). */
const dayBucks = (levels: readonly number[], instant: boolean) => {
  const free = Math.min(
    0.6,
    (upgradeQTY(21, levels) + (rate.knowledge.totals[5] ?? 0)) / 100
  );
  const uses =
    Math.floor(levels[19] ?? 0) >= 1
      ? Math.round(1 + upgradeQTY(22, levels)) / (1 - free)
      : 0;
  const b = metrics.bucksPerHour(levels);
  const tierUps = instant ? (instantPerHour(levels, SLOT) / b) * PLAY_H : 0;
  return Math.log((24 + uses + tierUps) / 24);
};
const K_DAYS = Number(process.env.K_DAYS ?? 7);
const kGain = (base: readonly number[], after: readonly number[]) =>
  (knowledgeLn(after, K_DAYS) - knowledgeLn(base, K_DAYS)) ;

type Row = {
  id: number;
  name: string;
  level: number;
  bucks: number;
  gen: number;
  cap: number;
  cookProgress: number;
  tier: string;
  expRate: number;
  knowledge24: number;
  kLong: number;
  cost: number;
  shakers: number;
  saffron: number;
  progNow: number;
  progCapBought: number;
  a: number;
  aCap: number;
  b: number;
  hourly: number;
};
const kEq0 = rate.rate(L0) * 24; // Knowledge an hour as a share of realized Progress an hour
const evalRow = (base: readonly number[], id: number): Row => {
  const after = withD(base, id);
  const m0 = model(base);
  const m1 = model(after);
  const term = (label: string) =>
    terms.find((t) => t.label === label)!.gain(base, after);
  const bucks = lnRatio(metrics.bucksPerHour(after), metrics.bucksPerHour(base));
  const cookProgress = lnRatio(
    metrics.progressPerHour(after),
    metrics.progressPerHour(base)
  );
  // (a) counts a day's bucks as they come: the hourly rate, the Saffron uses
  // and the tier-up bucks of the hours Auto plays; Salt at the realized rate.
  const saffron = dayBucks(after, true) - dayBucks(base, true);
  const progNow = realized(after, true) - realized(base, true);
  const progCapBought = realized(after, false) - realized(base, false);
  const knowledge24 = term("Knowledge");
  const cost = term("cheaper upgrades");
  const shakers = term("Shakers");
  const kLong = creations.size && (id === 37 || id === 38) ? kGain(base, after) : 0;
  const slow = bucks + saffron + kLong + cost;
  const kRatio = rate.rate(base) > 0 ? rate.rate(after) / rate.rate(base) : 1;
  const hourly = (p: number) =>
    (Math.exp(p) * (1 + kEq0 * kRatio)) / (1 + kEq0) - 1;
  return {
    id,
    name: upgradeName(id),
    level: Math.floor(L0[id] ?? 0),
    bucks,
    gen: lnRatio(fuelGen(m1, board), fuelGen(m0, board)),
    cap: lnRatio(m1.fuelCap, m0.fuelCap),
    cookProgress,
    tier: `${autoCookTier(m0, board).tier}>${autoCookTier(m1, board).tier}`,
    expRate: kRatio - 1,
    knowledge24,
    kLong,
    cost,
    shakers,
    saffron,
    progNow,
    progCapBought,
    a: slow + progNow,
    aCap: slow + progCapBought,
    b: bucks + cookProgress + terms.reduce((s, t) => s + t.gain(base, after), 0),
    hourly: hourly(progCapBought),
  };
};
const p = (x: number) => (x * 100).toFixed(Math.abs(x) < 0.001 && x !== 0 ? 4 : 1);
const rows = ELIGIBLE.map((id) => evalRow(L0, id));
const rank = (key: (r: Row) => number, r: Row) =>
  key(r) <= 1e-9 ? "-" : 1 + rows.filter((x) => key(x) > key(r) + 1e-12).length;
const c0 = cycleSeconds(L0, true);
console.log(
  `# ${savePath!.split(/[\\/]/).slice(-2).join("/")}\ncycles ${cycles.length} hours ${hours.toFixed(2)} mean ${meanCycle.toFixed(0)}s cooks ${N.toFixed(1)}; model today ${c0.s.toFixed(0)}s, cap bought ${cycleSeconds(L0, false).s.toFixed(0)}s, Tier ${c0.tier}, fill gen ${c0.g.toExponential(2)}/s, cap ${c0.cap.toExponential(3)}; bucks/h ${metrics.bucksPerHour(L0).toExponential(2)}; Knowledge source ${rate.source}, rate x24h ${kEq0.toFixed(4)} of Progress/h; free use Q21 ${upgradeQTY(21, L0)} + K5 ${rate.knowledge.totals[5]?.toFixed(2)}; mean slot mult ${meanSlot.toFixed(2)}; K1 ${rate.knowledge.totals[1]}`
);
console.log(
  "| Upgrade (id) | Lv | bucks/h % | fuel gen % | cap % | Cook tier | shop Progress/h % | EXP rate % | Knowledge 24h linear % | Knowledge 7 d, level prices % | costs % | Shakers (shop) % | Shaker + tier-up bucks a day % | realized Progress today % | with cap bought % | (a) today | (a) cap bought | (b) | hourly only % | rank a / aCap / b |"
);
for (const r of [...rows].sort((x, y) => y.aCap - x.aCap))
  console.log(
    `| ${r.name} (${r.id}) | ${r.level} | ${p(Math.expm1(r.bucks))} | ${p(Math.expm1(r.gen))} | ${p(Math.expm1(r.cap))} | ${r.tier} | ${p(Math.expm1(r.cookProgress))} | ${p(r.expRate)} | ${p(r.knowledge24)} | ${p(r.kLong)} | ${p(r.cost)} | ${p(r.shakers)} | ${p(Math.expm1(r.saffron))} | ${p(Math.expm1(r.progNow))} | ${p(Math.expm1(r.progCapBought))} | ${r.a.toFixed(4)} | ${r.aCap.toFixed(4)} | ${r.b.toFixed(4)} | ${p(r.hourly)} | ${rank((x) => x.a, r)} / ${rank((x) => x.aCap, r)} / ${rank((x) => x.b, r)} |`
  );
console.log(
  `tier-up bucks if doubled, an hour: ${instantPerHour(withD(L0, 22), 1).toExponential(2)} at slot x1, ${instantPerHour(withD(L0, 22), meanSlot).toExponential(2)} at the mean slot`
);

// Knowledge over longer horizons
if (creations.size)
  for (const d of [1, 7, 30]) {
    const b = knowledgeLn(L0, d);
    console.log(
      `knowledge after ${d} d of play (base +${(b - knowledgeLn(L0, 0)).toFixed(4)}): 2nd ${(knowledgeLn(withD(L0, 37), d) - b).toFixed(4)}, 3rd ${(knowledgeLn(withD(L0, 38), d) - b).toFixed(4)}, both ${(knowledgeLn(withD(withD(L0, 37), 38), d) - b).toFixed(4)}`
    );
  }

// Locked or level-0 rows at the level a quarter hour of bucks pays for next
const L1 = [...L0];
{
  const kt = knowledgeBonusTotals(raw);
  const budget = metrics.bucksPerHour(L0) / 4;
  for (const id of [34, 38, 40]) {
    let lv = 0;
    while (upgCost(positionOf(id), Object.assign([...L0], { [id]: lv }), kt, computeUniqueSushi(raw)) <= budget) lv++;
    L1[id] = Math.max(lv, L0[id] ?? 0);
  }
  const r1 = ELIGIBLE.map((id) => evalRow(L1, id)).sort((x, y) => y.aCap - x.aCap);
  console.log(
    `once Research opens them (Surcharge V Lv ${L1[34]}, 3rd Searing Lv ${L1[38]}, No Tax Lv ${L1[40]}), (a) cap bought: ${r1.filter((r) => r.aCap > 1e-6).map((r) => `${r.name} ${r.aCap.toFixed(3)}`).join("; ")}`
  );
}
{
  const all = structuredClone(raw);
  for (const t of [13, 21, 29, 37, 46, 55, 58]) all[5]![t] = 1;
  const now = [13, 21, 29, 37, 46, 55, 58].map((t) => `T${t + 1}:${raw[5]![t]}`);
  console.log(`free use: now ${(upgradeQTY(21, L0) + knowledgeBonusTotals(raw)[5]!).toFixed(1)} %, every category 5 Tier Perfecto ${(upgradeQTY(21, L0) + knowledgeBonusTotals(all)[5]!).toFixed(1)} % (Perfecto ${now.join(" ")})`);
  const s = salt(board, computeUniqueSushi(raw)).lifts.reduce((a, l) => a + l.chance * (2 ** (l.to - 1) - 2 ** (l.from - 1)), 0);
  const realizedPph = cycles.length ? cycles.reduce((a, c) => a + c.progressAfter - c.progressBefore, 0) / hours : 0;
  console.log(`one Salt use lifts ${s.toExponential(2)} Progress; realized ${realizedPph.toExponential(2)}/h`);
}

// Greedy order, re-scored after each placement
for (const [name, key] of [
  ["(a) cap bought", (r: Row) => r.aCap],
  ["(b) shop", (r: Row) => r.b],
] as const) {
  let levels: readonly number[] = L0;
  const left = new Set(ELIGIBLE);
  const out: string[] = [];
  while (left.size) {
    const best = [...left]
      .map((id) => evalRow(levels, id))
      .reduce((x, y) => (key(y) > key(x) ? y : x));
    if (key(best) <= 1e-6) break;
    out.push(`${best.name} ${key(best).toFixed(3)}`);
    levels = withD(levels, best.id);
    left.delete(best.id);
  }
  console.log(`greedy ${name}: ${out.join("; ")}`);
}

if (flags.includes("shop")) {
  const w = Number(process.env.WINDOW ?? 24);
  const value = (levels: readonly number[]) =>
    Math.log(metrics.bucksPerHour(levels)) +
    Math.log(metrics.progressPerHour(levels));
  const t0 = performance.now();
  const base = shopAfter(L0, w);
  console.log(`shop ${w} h: base ${base.buys} buys, ln gain ${(value(base.levels) - value(L0)).toFixed(4)} (${(performance.now() - t0).toFixed(0)} ms)`);
  const res = (
    process.env.ONLY?.split(",").map(Number) ??
    ELIGIBLE.filter((id) => ![1, 2, 3, 4, 5, 35].includes(id))
  ).map((id) => {
    const s = shopAfter(withD(L0, id), w);
    const know = terms.find((t) => t.label === "Knowledge")!;
    return {
      id,
      buys: s.buys,
      g: value(s.levels) - value(base.levels),
      k: know.gain(base.levels, s.levels),
      own: s.levels[id]! - L0[id]!,
      ownBase: base.levels[id]! - L0[id]!,
    };
  });
  for (const r of res.sort((x, y) => y.g + y.k - x.g - x.k))
    console.log(
      `| ${upgradeName(r.id)} (${r.id}) | ${r.buys} | ${r.g.toFixed(4)} | ${r.k.toFixed(4)} | ${(r.g + r.k).toFixed(4)} | +${Math.round(r.own)} (base +${r.ownBase}) |`
    );
}
