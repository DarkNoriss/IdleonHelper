// PROTOTYPE (#541): `bun days.ts <account.json> <way> <open|lately> <look-ahead days>`: 90 days of one way of spending.
// An Opponent counts as beaten when half of all accounts would have beaten it; a win gives its try back.
import { baseDamage, hp, income, NAME, readAccount } from "./account";
import { chance, ruleName } from "./game";
import { chargesNext, evals, measured, spend, type Purse, type Way } from "./plan";
const a = readAccount(), way = process.argv[3]!.replace("-", " ") as Way, rate = process.argv[4] === "open" ? a.perHourOpen : a.perHourLately, ahead = 24 * Number(process.argv[5]);
let p: Purse = { u: a.levels.slice(), currency: a.currency, guideAt: 0, bought: [] }, beaten = a.beaten, alive = 1;
const log: string[] = [], at: Record<number, number> = {}, t0 = performance.now();
for (let day = 0; day <= 90; day++) {
  if (day) p.currency += 24 * income(p.u, a, rate);
  p = spend(p, way, chargesNext(beaten, a), a, rate, ahead);
  for (let tries = a.tries; tries > 0 && beaten < 32; ) {
    const need = hp(beaten) / baseDamage(p.u, a), lose = 1 - chance(measured(p.u, chargesNext(beaten, a)).reach, need);
    const n = lose <= 0 ? 0 : lose >= 1 ? Number.POSITIVE_INFINITY : Math.max(0, Math.log(0.5 / alive) / Math.log(lose));
    if (n > tries) { alive *= lose ** tries; tries = 0; break; }
    tries -= n; beaten++; alive = 1; log.push(`#${beaten} day ${day}`);
    p = spend(p, way, chargesNext(beaten, a), a, rate, ahead);
  }
  if ([0, 7, 30, 90].includes(day)) at[day] = beaten - a.beaten;
}
const m = measured(p.u, chargesNext(beaten, a));
console.log(JSON.stringify({ way, rate: process.argv[4], ahead: ahead / 24, more: at, log, income: +(income(p.u, a, 1)).toFixed(2), bought: p.bought.map((n, i) => (n ? `${NAME[i]} +${n}` : "")).filter(Boolean).join(", "), rule: ruleName(m.rule), ofNext: +((m.power * baseDamage(p.u, a)) / hp(beaten)).toFixed(3), evals: evals(), s: Math.round((performance.now() - t0) / 1000) }));
