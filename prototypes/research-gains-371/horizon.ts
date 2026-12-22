// PROTOTYPE (#371): a plan that looks 30 days ahead again every day, against fixed 30-day periods.
// argv: save json, research.json. One thread, idle priority (model.ts sets it).
import { bestLenses, now, ownersNow } from "./model";
import { run } from "./sim";
const D = 24, H = 90 * D, marks = [2, 7, 14, 30, 45, 60, 75].map((d) => d * D);
const t0 = performance.now(), stamp = () => console.log(`   [${Math.round((performance.now() - t0) / 1000)} s elapsed]`);
const go = (name: string, r: object) => { const v = run({ name, every: D, plan: true, ...r } as never, H, ownersNow, marks); stamp(); return +v; };
run({ name: "as placed", every: 1e9, plan: false }, H, ownersNow, marks);
go("moving 30 days, finds", { look: "moving", queue: true });
go("fixed 30-day periods, finds", { look: "fixed", queue: true });
go("moving 30 days", { look: "moving" });
go("fixed 30-day periods", { look: "fixed" });
go("moving, finds, least gain 0.1%", { look: "moving", queue: true, least: 1.001 });
go("moving, finds, least gain 0.5%", { look: "moving", queue: true, least: 1.005 });
// A large account: level 100, every Observation found. How long is one exact Lens search?
const big = { ...now, lv: 100, found: now.found.map(() => true), ins: now.ins.map((v) => Math.max(v, 5)) };
for (const n of [[6, 4, 4], [7, 4, 5]]) {
  const c = process.cpuUsage().user, p = bestLenses(big, ownersNow, n);
  console.log("level 100, Lenses", n.join("/"), "cpu ms", Math.round((process.cpuUsage().user - c) / 1000), "tables", p.tables); stamp();
}
