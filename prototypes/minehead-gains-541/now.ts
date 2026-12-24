// PROTOTYPE (#541): `bun now.ts <account.json>`: the next Opponent today, by way of playing.
import { baseDamage, charges, hp, readAccount } from "./account";
import { bestAgainst, bestRule, chance, kitOf, play, reaches, Rng, ruleName, type Rule } from "./game";
const a = readAccount(), i = a.beaten, k = kitOf(a.levels, charges(i, a)), need = hp(i) / baseDamage(a.levels, a);
console.log("hp in base damages", need.toFixed(1), "tiles", k.T, "charges", k.M);
let t = performance.now();
for (const p of [0.5, 0.3, 0.1]) { const b = bestRule(k, p, 20000); console.log(`beats with ${p}:`, (b.reach[Math.floor((1 - p) * b.reach.length)]! / need).toFixed(3), "of the HP by", ruleName(b.rule), "max", (b.reach.at(-1)! / need).toFixed(3)); }
console.log("ms", performance.now() - t);
for (const stop of [1, 2, 3, 4, 5, 6, 8, 10, 99]) for (const goldenFirst of [true, false]) {
  const rule: Rule = { stop, quiet: 0, goldenFirst, button: 0, spendBlock: false }, r = reaches(k, rule, 20000, 5);
  let tu = 0; for (let g = 0; g < 2000; g++) tu += play(k, rule, new Rng(g)).turns;
  console.log(ruleName(rule), "p30", (r[14000]! / need).toFixed(3), "median", (r[10000]! / need).toFixed(3), "turns", (tu / 2000).toFixed(1), "win", chance(r, need));
}
