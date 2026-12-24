// PROTOTYPE (#541): `bun respec.ts <account.json>`: the currency already spent on damage, spent again by best value from nothing.
import { baseDamage, cost, NAME, readAccount } from "./account";
import { chargesNext, measured, setGames, spend } from "./plan";
const a = readAccount(), M = chargesNext(a.beaten, a); let spent = 0;
a.levels.forEach((n, i) => { if (i !== 5 && i < 20) for (let l = 0; l < n; l++) spent += cost(i, l, a); });
let five = 0; for (let l = 0; l < a.levels[5]!; l++) five += cost(5, l, a);
const zero = a.levels.map((n, i) => (i === 5 ? n : 0));
const p = spend({ u: zero, currency: spent, guideAt: 0, bought: [] }, "damage only", M, a, 0, 0);
setGames(20000);
console.log("spent on damage / unspent", (spent / a.currency).toFixed(3), "on currency / unspent", (five / a.currency).toFixed(3), "left", (p.currency / spent).toFixed(3));
console.log("power against the player's own", ((measured(p.u, M).power * baseDamage(p.u, a)) / (measured(a.levels, M).power * baseDamage(a.levels, a))).toFixed(3));
console.log(p.u.map((n, i) => (n !== a.levels[i] ? `${NAME[i]} ${n - a.levels[i]!}` : "")).filter(Boolean).join(", "));
