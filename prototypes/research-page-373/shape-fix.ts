// PROTOTYPE (#373): the fewest-moves version of the best shapes: only the blue circle moves, to the place
// on square 125 that touches the most bought squares. Same arguments as gen.ts; rewrites the data file.
import { readFileSync, writeFileSync } from "node:fs";
import { cover, lensesNow, now, ownersNow, rate, shapesNow } from "./model";
const file = process.argv[6]!,
  d = JSON.parse(readFileSync(file, "utf8"));
const all = d.squares.map((s: { i: number }) => s.i),
  lv = now.grid;
let best = { v: 0, n: 0, p: shapesNow[1]!, own: ownersNow };
for (let x = 80; x < 200; x += 2)
  for (let y = 140; y < 240; y += 2) {
    const c = cover(1, { x, y, r: 0 }, all),
      own = ownersNow.map((o) => (o === 1 ? -1 : o));
    for (const i of c) if (own[i]! < 0 && lv[i]! > 0) own[i] = 1;
    const v = rate(now, own, lensesNow),
      n = c.filter((i) => own[i] === 1).length;
    if (
      c.includes(125) &&
      (v > best.v * 1.0000001 || (v > best.v * 0.9999999 && n > best.n))
    )
      best = { v, n, p: { x, y, r: 0 }, own };
  }
d.proposedShapes = d.shapes.map((s: { s: number }) =>
  s.s === 1 ? { ...s, ...best.p } : s
);
d.shapeGain = best.v / rate(now, ownersNow, lensesNow) - 1;
d.blueNow = ownersNow.flatMap((o, i) => (o === 1 ? [i] : []));
d.bluePlan = best.own.flatMap((o, i) => (o === 1 ? [i] : []));
writeFileSync(file, JSON.stringify(d));
console.log(best.p, best.n, d.shapeGain, d.blueNow, d.bluePlan);
