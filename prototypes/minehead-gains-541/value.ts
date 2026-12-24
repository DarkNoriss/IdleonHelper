// PROTOTYPE (#541): `bun value.ts <account.json>`: what each upgrade adds now, and what the unspent currency buys.
import { baseDamage, cost, hp, income, NAME, readAccount } from "./account";
import { ruleName } from "./game";
import { bestValue, canBuy, chargesNext, evals, gain, measured, setGames, spend } from "./plan";
const a = readAccount(), M = chargesNext(a.beaten, a), u = a.levels;
setGames(8000);
const row = (u: number[]) => { for (let i = 0; i < 20; i++) if (i !== 5 && canBuy(u, i, a)) { const g = gain(u, i, M, a), c = cost(i, u[i]!, a); console.log(NAME[i]!.padEnd(22), "damage per level", `${((Math.exp(g) - 1) * 100).toFixed(2)}%`.padStart(8), "cost/currency", (c / a.currency).toExponential(1), "gain per 1% of currency", ((100 * g * a.currency) / c / 100).toPrecision(3)); } };
console.log("now"); row(u);
const c5 = cost(5, u[5]!, a), more = income(u.map((x, i) => (i === 5 ? x + 1 : x)), a, 1) - 1;
console.log("Miney Farmey I: income", (more * 100).toFixed(2), "%, back after hours: open", (c5 / (more * a.perHourOpen)).toFixed(0), "lately", (c5 / (more * a.perHourLately)).toFixed(0));
setGames(2000);
const t = performance.now(), n0 = evals();
const p = spend({ u: u.slice(), currency: a.currency, guideAt: 0, bought: [] }, "damage only", M, a, 0, 0);
console.log("spent on", p.bought.map((n, i) => `${NAME[i]} +${n}`).filter(Boolean).join(", "), "left", (p.currency / a.currency).toFixed(3), "ms", (performance.now() - t).toFixed(0), "evals", evals() - n0);
const pow = (u: number[], m: number) => measured(u, m).power * baseDamage(u, a);
setGames(20001);
console.log("power x", (pow(p.u, M) / pow(u, M)).toFixed(2), "rule", ruleName(measured(p.u, M).rule), "now", (pow(u, M) / hp(a.beaten)).toFixed(3), "after", (pow(p.u, M) / hp(a.beaten)).toFixed(3));
row(p.u);
void bestValue;
