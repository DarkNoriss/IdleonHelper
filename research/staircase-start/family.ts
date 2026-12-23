// #397: the rule on the fixture family.
import { HOLD_BUDGET, planBurst } from "../../src/shared/sushi/hold";
import { comboObjective } from "../../src/shared/sushi/planner";
import { ctx, fixture } from "./fixture";
import { chooseStart } from "./starts";
for (const n of [0, 8, 17, 25, 33, 41, 49, 57]) {
  const b = fixture(n); const f = planBurst(b, ctx, () => comboObjective(), HOLD_BUDGET);
  const r = chooseStart(f, b, ctx, 34, () => comboObjective(), HOLD_BUDGET, "combo");
  console.log(n, f.comboScore, "->", r.forecast.comboScore, r.moved, `${r.ms.toFixed(0)} ms`);
}
