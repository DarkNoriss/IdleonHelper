// Hours to each locked place at fixed Flaggy rates, and the board's prices. bun prices.ts <save>
import { loadSave, makeModel } from "../construction-solver-gap/model";
import { price } from "./state";
const file = process.argv[2]!, s = await loadSave(file), r = makeModel(s).rates(makeModel(s).now).flaggy, req = JSON.parse(await Bun.file(file).text()).CustomLists.FlagReqs.map(Number) as number[];
const board = req.map((x) => x * 25).filter((x) => x > 0);
console.log("board: priced places", board.length, "sum", board.reduce((x, y) => x + y, 0).toExponential(3), "dearest", Math.max(...board).toExponential(3));
let sum = 0; for (let n = 0; n < 24; n++) sum += price(n); console.log("columns sum", sum.toExponential(3), "the last is", (price(23) / sum).toFixed(2));
for (let n = 0; n < 24; n++) console.log(n + 1, price(n).toExponential(2), "rate to open it in 30 days", (price(n) / 720).toExponential(2), "x" + (price(n) / 720 / r).toPrecision(3), "of today's");
for (const f of [1, 1.51, 7.98, 100]) {
  const U = s.U.slice(96, 120).map((x) => (x === -11 ? Infinity : x)), done: string[] = []; let t = 0; const R = r * f;
  while (U.some((x) => x !== Infinity)) { const on = U.map((x, n) => n).filter((n) => U[n] !== Infinity).slice(0, 4), dt = Math.min(...on.map((n) => (price(n) - U[n]!) / R)); t += dt; for (const n of on) { U[n]! += dt * R; if (U[n]! >= price(n) * (1 - 1e-12)) { U[n] = Infinity; done.push(n + 1 + ": " + (t / 24).toFixed(0) + " d"); } } }
  const long = (price(23) - s.U[119]!) / R / 24; console.log("rate x" + f, done.join(", "), "| last one with a Flag from the start:", long.toFixed(0), "d");
}
