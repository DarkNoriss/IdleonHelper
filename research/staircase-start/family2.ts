// #397: every candidate start on the fixture family, scored three ways; also under Auto's no-Combo planning (Progress, then nothing).
import { slotName, sushiAt } from "../../src/shared/sushi/board";
import { burstStop, liftProgress, planEndsOf } from "../../src/shared/sushi/burst-stop";
import { HOLD_BUDGET, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective, progressObjective } from "../../src/shared/sushi/planner";
import { ctx, fixture } from "./fixture";
import { chooseStart } from "./starts";
for (const n of [0, 8, 17, 25, 33, 41, 49, 57]) {
  const b = fixture(n);
  const show = (f: any) => { const s = burstStop({ ends: planEndsOf(f, ctx), cookTier: 34 })!; return `combo ${f.comboScore} prog ${liftProgress(f.steps).toExponential(3)} two ${(s.picked.now + s.picked.next).toExponential(2)}`; };
  const f = planBurst(b, ctx, () => comboObjective(), HOLD_BUDGET);
  const p = planBurst(b, ctx, () => progressObjective(), HOLD_BUDGET);
  console.log(`T34 x${n} built: ${show(f)} | progress planner: ${show(p)}`);
  for (const s of ["combo", "prog", "two"] as const) { const r = chooseStart(f, b, ctx, 34, () => comboObjective(), HOLD_BUDGET, s); console.log(`   by ${s}: ${r.moved?.split(":")[0] ?? "kept"} ${show(r.forecast)}`); }
}
void sushiAt; void slotName;
