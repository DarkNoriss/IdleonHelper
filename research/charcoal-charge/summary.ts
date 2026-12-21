// #333: sums the measured-*.json files per option over the 9 complete Bursts.
//   bun research/charcoal-charge/summary.ts
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL(".", import.meta.url);
const byId = new Map<string, Record<string, Record<string, number | boolean>> & { base?: Record<string, unknown> }>();
for (const f of readdirSync(dir).filter((f) => /^measured-.*\.json$/.test(f))) {
  for (const row of JSON.parse(readFileSync(new URL(f, dir), "utf8"))) {
    const cur = byId.get(row.id) ?? {};
    Object.assign(cur, row.options);
    byId.set(row.id, cur);
  }
}
const opts = ["live", "wide", "endplan", "nocharge", "slotcook", "combo"];
const keys = ["combo", "merges", "lifts", "liftProgress", "cookProgress", "cookBandLeft", "underLimitLeft", "burstHours", "refillHours", "fuelLostProgress", "bucksAvg"] as const;
const sum: Record<string, Record<string, number>> = {};
const rate: Record<string, number[]> = {};
const records: Record<string, number> = {};
for (const [, row] of byId) {
  for (const o of opts) {
    const r = row[o];
    if (!r) continue;
    sum[o] ??= {};
    for (const k of keys) sum[o]![k] = (sum[o]![k] ?? 0) + (r[k] as number);
    // Progress over the Burst and its refill (active time), each Burst
    sum[o]!.gain = (sum[o]!.gain ?? 0) + (r.liftProgress as number) + (r.cookProgress as number);
    rate[o] ??= [];
    rate[o]!.push(r.progressPerActiveHour as number);
    records[o] = (records[o] ?? 0) + (r.beatsRecord ? 1 : 0);
  }
}
const fmt = (x: number) => (Math.abs(x) >= 1e6 ? x.toExponential(2) : Number.isInteger(x) ? `${x}` : x.toFixed(3));
console.log(`Bursts: ${byId.size}`);
console.log(["option", ...keys, "gain", "progress/active h (sum of the 9 per-Burst rates)", "Bursts over the record"].join(" | "));
for (const o of opts) {
  if (!sum[o]) continue;
  console.log([o, ...keys.map((k) => fmt(sum[o]![k]!)), fmt(sum[o]!.gain!), fmt(rate[o]!.reduce((a, b) => a + b, 0)), records[o]].join(" | "));
}
// Per Burst, the ratio of each option's active-hour rate to live's.
console.log("\nper Burst: rate / live");
for (const [id, row] of byId) {
  const live = row.live?.progressPerActiveHour as number;
  console.log(id.slice(11, 19), opts.filter((o) => row[o]).map((o) => `${o} ${((row[o]!.progressPerActiveHour as number) / live).toFixed(2)}x c${row[o]!.combo} m${row[o]!.merges} left${row[o]!.cookBandLeft}`).join(" | "));
}
