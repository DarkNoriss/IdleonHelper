/**
 * #274: trace every held Burst of one run, to see what the sawtooth Arrangement changes.
 * Run: bun docs/research/sushi-sawtooth-early-274/trace.ts <shape> <policy> [hours] [seed]
 */
import { POLICIES, SHAPES, simulate, type BurstEvent } from "./sim";

const shape = SHAPES[process.argv[2]!]!();
const policy = POLICIES[Number(process.argv[3])]!;
const hours = Number(process.argv[4] ?? 24);
const seed = Number(process.argv[5] ?? 1);
const events: BurstEvent[] = [];
const r = simulate(shape, policy, 25, hours, seed, 16, (e) => events.push(e));
const fmt = (xs: (number | null)[]) => xs.map((x) => (x === null ? " ." : String(x).padStart(2))).join(" ");
let next = 0;
for (const e of events) {
  if (e.t < next) continue;
  next = e.t + hours / 12;
  console.log(`t=${e.t.toFixed(2)}h highestEver=${e.highestEver} limit=${e.limit}`);
  console.log(`  before ${fmt(e.before)}`);
  console.log(`  merges ${e.merges.map((m) => `${m.pair}[${m.lifts.join(",")}]`).join(" ")}`);
  console.log(`  after  ${fmt(e.after)}`);
}
console.log(JSON.stringify({ progress: r.progress, highest: r.highest, merges: r.merges, lifts: r.lifts, heldBursts: r.heldBursts }));
