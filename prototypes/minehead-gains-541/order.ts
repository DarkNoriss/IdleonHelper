// PROTOTYPE (#541): `bun order.ts <account.json>`: plain or Golden Tiles first, and Turns a game, after about what the bank buys.
import { baseDamage, charges, hp, readAccount } from "./account";
import { chance, kitOf, play, reaches, Rng } from "./game";
const a = readAccount(), lv = a.levels.slice();
for (const [i, n] of [[0, 5], [1, 1], [2, 2], [3, 16], [4, 23], [7, 25], [8, 2], [9, 13], [11, 4], [12, 1], [13, 3], [16, 1]] as const) lv[i]! += n;
for (const [u, name] of [[a.levels, "now"], [lv, "after"]] as const) for (const stop of [3, 6, 10, 15, 20]) {
  const o = name === "now" ? a.beaten : a.beaten + 1, k = kitOf(u, charges(o, a)), h = hp(o) / baseDamage(u, a);
  const r = [false, true].map((goldenFirst) => ({ stop, quiet: 0, goldenFirst, button: 1 as const, spendBlock: true }));
  let t = 0; for (let g = 0; g < 4000; g++) t += play(k, r[0]!, new Rng(g)).turns;
  console.log(name, stop, "plain first, Golden first at 100% and 57% of the HP", [1, 0.57].map((f) => r.map((x) => chance(reaches(k, x, 40000, 3), h * f).toFixed(4)).join(" ")).join(" | "), "turns", (t / 4000).toFixed(1));
}
