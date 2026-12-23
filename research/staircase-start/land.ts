// #397: every start on the fixture family. bun research/staircase-start/land.ts [n34,...]
import { slotName, sushiAt } from "../../src/shared/sushi/board";
import { burstStop, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { HOLD_BUDGET, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective } from "../../src/shared/sushi/planner";
import { ctx, fixture } from "./fixture";
import { climb, playOn, secondStart } from "./starts";
const obj = () => comboObjective();
const two = (f: any) => { const s = burstStop({ ends: planEndsOf(f, ctx), cookTier: 34 }); return s ? s.picked.now + s.picked.next : 0; };
for (const n of (process.argv[2] ?? "0,8,17,25,33,41,49,57").split(",").map(Number)) {
  const b = fixture(n); const t0 = performance.now(); const w = planBurst(b, ctx, obj, HOLD_BUDGET); const t1 = performance.now();
  const at = secondStart(w.steps, b, 34); const pre = w.steps.slice(0, at); const p = pre.at(-1)!.prediction;
  const first = w.steps[0]!.to; const out: string[] = []; const res: any[] = [];
  for (let x = first + 1; x < 100; x++) {
    const t = sushiAt(p, x); if (typeof t !== "number" || t > 35 ) continue;
    for (const src of new Set([x + 1, x - 1])) { if (sushiAt(p, src) !== t) continue; const h = climb(p, pre.at(-1)!.context, x, src); if (!h) continue; const f = playOn([...pre, ...h], obj, HOLD_BUDGET); res.push({ x, src, c: f.comboScore, f, h: h.length }); }
  }
  console.log(`T34 x${n}: shipped start ${slotName(w.steps[at]!.to)} (Merge ${at + 1}) combo ${w.comboScore} two ${two(w).toExponential(2)} forecast ${(t1 - t0).toFixed(0)} ms`);
  console.log("  in order: " + res.map((r) => `${slotName(r.x)}${r.src > r.x ? "+" : "-"}:${(r.c / 1000).toFixed(1)}`).join(" "));
  for (const r of [...res].sort((a, b) => b.c - a.c).slice(0, 4)) console.log(`   ${slotName(r.x)} from ${slotName(r.src)} climb ${r.h} combo ${r.c} two ${two(r.f).toExponential(2)}`);
}
