// PROTOTYPE (#547): how often the table for playing by hand wins, against a choice by simulated games each Turn. bun hand.ts <data.json> [first game]
import { readFileSync } from "node:fs";
import { kitOf } from "./model/game";
import { choose, measure, type R } from "./model/live";
const from = Number(process.argv[3] ?? 0);
const d = JSON.parse(readFileSync(process.argv[2]!, "utf8")), k = kitOf([102, 7, 7, 73, 89, 75, 2, 77, 4, 26, 1, 9, 1, 3, 1, 0, 1, ...Array(12).fill(0)], 4), need = d.now.hp / 9522;
const byTable = (s: { lives: number; hp: number; uses: number }): R => {
  const row = d.hand.find((r: { lives: number }) => r.lives <= s.lives && (r.lives === s.lives || s.lives === 4)) ?? d.hand.at(-1), share = s.hp / need;
  const c = row.cells.reduce((x: { share: number }, y: { share: number }) => (Math.abs(y.share - share) < Math.abs(x.share - share) ? y : x));
  return { stop: c.stop, gold: c.gold, btn: s.uses ? 1 : 0, spend: true };
};
console.log("table, 40,000 games", measure(k, need, 40000, 0, byTable));
console.log("table, the same games", measure(k, need, 800, from, byTable));
console.log("each Turn", measure(k, need, 800, from, (s, gm, seed) => choose(k, s, gm, seed, 1, false)));
