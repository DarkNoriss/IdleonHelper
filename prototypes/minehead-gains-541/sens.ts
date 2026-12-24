// PROTOTYPE (#541): `bun sens.ts <account.json>`: how far a wrong input moves the answer.
import { baseDamage, hp, NAME, readAccount, vars } from "./account";
import { bestAgainst, chance, kitOf, planRules, reaches, ruleName } from "./game";
import { chargesNext, measured, spend } from "./plan";
const a = readAccount(), M = chargesNext(a.beaten, a);
const won = (u: number[], opp: number, dM = 0, f = 1) => { const k = kitOf(u, chargesNext(opp, a) + dM), b = bestAgainst(k, (hp(opp) / baseDamage(u, a)) * f, 20000, 1, planRules(k)); return `${b.p.toFixed(3)} (${ruleName(b.rule)})`; };
const buy = () => spend({ u: a.levels.slice(), currency: a.currency, guideAt: 0, bought: [] }, "damage only", M, a, 0, 0);
const p = buy();
for (const [n, u] of [["now", a.levels], ["after", p.u]] as const) for (const opp of [a.beaten, a.beaten + 1, a.beaten + 2]) {
  console.log(n, "Opponent", opp + 1, "right", won(u, opp), "| damage read 10% high", won(u, opp, 0, 1.1), "| 10% low", won(u, opp, 0, 1 / 1.1), "| a charge more", won(u, opp, 1), "| a charge fewer", won(u, opp, -1));
}
for (const v of [1, 1.02]) { vars.hp = v; console.log("A_MineHP", v, "Opponent 13", won(a.levels, a.beaten), "20 HP x", (hp(19) / ((vars.hp = 1.01), hp(19))).toFixed(3)); }
// The rule chosen for damage 25% off, played against the true HP
{ const k = kitOf(p.u, chargesNext(a.beaten + 1, a)), h = hp(a.beaten + 1) / baseDamage(p.u, a);
  for (const f of [0.5, 0.75, 1, 1.33, 2]) { const { rule } = bestAgainst(k, h * f, 20000, 1, planRules(k)); console.log("rule for HP x", f, ruleName(rule), chance(reaches(k, rule, 40000, 7), h).toFixed(4)); } }
const real = measured(p.u, M).power * baseDamage(p.u, a);
for (const c of [1, 1.2, 1.42]) { vars.cost = c; const q = buy(); vars.cost = 1.31; console.log("A_MineCost", c, "power against 1.31's", ((measured(q.u, M).power * baseDamage(q.u, a)) / real).toFixed(3), "level differences", q.u.map((n, i) => (n !== p.u[i] ? `${NAME[i]} ${n - p.u[i]!}` : "")).filter(Boolean).join(", ")); }
