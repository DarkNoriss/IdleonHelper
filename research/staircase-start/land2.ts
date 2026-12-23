// #397: climb variants (source: neighbour before x or the run's last; rungs: all under the limit, or after the first target).
import { slotName, sushiAt } from "../../src/shared/sushi/board";
import { burstStop, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { HOLD_BUDGET, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective } from "../../src/shared/sushi/planner";
import { ctx, fixture } from "./fixture";
import { climb, playOn, secondStart } from "./starts";
const obj = () => comboObjective();
const two = (f: any) => { const s = burstStop({ ends: planEndsOf(f, ctx), cookTier: 34 }); return s ? s.picked.now + s.picked.next : 0; };
const n = Number(process.argv[2]); const lines: string[] = [];
const b = fixture(n); const w = planBurst(b, ctx, obj, HOLD_BUDGET);
const at = secondStart(w.steps, b, 34); const pre = w.steps.slice(0, at); const p = pre.at(-1)!.prediction; const first = w.steps[0]!.to;
lines.push(`T34 x${n}: shipped ${slotName(w.steps[at]!.to)} combo ${w.comboScore} two ${two(w).toExponential(2)}`);
for (const srcKind of ["before", "runEnd"]) for (const rungs of ["all", "after"]) {
  const res: any[] = [];
  for (let x = 45; x < 85; x += 1) {
    const t = sushiAt(p, x); if (typeof t !== "number" || t > 35) continue;
    let src = x - 1; if (srcKind === "runEnd") { src = x; while (sushiAt(p, src + 1) === t) src++; if (src === x) src = x - 1; }
    if (sushiAt(p, src) !== t) continue;
    const h = climb(p, pre.at(-1)!.context, x, src, rungs === "after" ? first : -1); if (!h) continue; const f = playOn([...pre, ...h], obj, HOLD_BUDGET); res.push({ x, c: f.comboScore, f, h: h.length });
  }
  lines.push(`  ${srcKind}/${rungs}: ` + res.map((r) => `${slotName(r.x)}:${(r.c / 1000).toFixed(1)}`).join(" "));
  const m = res.sort((a, b) => b.c - a.c)[0]; lines.push(`     best ${slotName(m.x)} climb ${m.h} combo ${m.c} two ${two(m.f).toExponential(2)}`);
}
console.log(lines.join("\n"));
