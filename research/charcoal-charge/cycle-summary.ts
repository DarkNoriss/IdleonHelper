// #333: sums cycle-*.json per option over the 9 complete Bursts' Boards.
//   bun research/charcoal-charge/cycle-summary.ts
import { readdirSync, readFileSync } from "node:fs";

const RECORD = 35373;
const dir = new URL(".", import.meta.url);
const byId = new Map<string, Record<string, Record<string, unknown>>>();
for (const f of readdirSync(dir).filter((f) => /^cycle-[a-z+]+(-[0-9-]+)?\.json$/.test(f))) {
  for (const row of JSON.parse(readFileSync(new URL(f, dir), "utf8"))) {
    byId.set(row.id, { ...(byId.get(row.id) ?? {}), ...row.options });
  }
}
const opts = ["live", "wide", "endplan", "nocharge", "combo"];
const mult = (c: number) => 1 + Math.max(c, RECORD) ** 0.3;
console.log("option | Boards | rounds | merges | Progress (sum) | hours (sum) | Progress/h (sum/sum) | geo-mean Progress/h vs live | best Combo (mean) | Boards over the record | bucks multi vs record (mean) | Cook band left | under Tier limit left | parked Cooks/h (mean)");
for (const o of opts) {
  const rs = [...byId.entries()].filter(([, r]) => r[o]).map(([id, r]) => ({ id, r: r[o] as Record<string, number>, live: r.live as Record<string, number> | undefined }));
  if (rs.length === 0) continue;
  const s = (k: string) => rs.reduce((n, x) => n + (x.r[k] as number), 0);
  const ratios = rs.filter((x) => x.live).map((x) => x.r.progressPerHour! / x.live!.progressPerHour!);
  const geo = ratios.length ? Math.exp(ratios.reduce((n, x) => n + Math.log(x), 0) / ratios.length) : NaN;
  const best = rs.map((x) => x.r.bestCombo!);
  console.log(
    [
      o,
      rs.length,
      s("rounds"),
      s("merges"),
      s("progress").toExponential(3),
      s("hours").toFixed(2),
      (s("progress") / s("hours")).toExponential(3),
      `${geo.toFixed(3)}x over ${ratios.length}`,
      Math.round(best.reduce((a, b) => a + b, 0) / best.length),
      best.filter((c) => c > RECORD).length,
      (best.reduce((n, c) => n + mult(c) / mult(RECORD), 0) / best.length).toFixed(4),
      s("cookBandLeft"),
      s("underLimitLeft"),
      Math.round(s("parkedCooksPerHour") / rs.length),
    ].join(" | ")
  );
}
console.log("\nper Board: Progress/h vs live, best Combo, rounds");
for (const [id, r] of byId) {
  const live = r.live as Record<string, number> | undefined;
  console.log(
    id.slice(11, 19),
    opts
      .filter((o) => r[o])
      .map((o) => {
        const x = r[o] as Record<string, number>;
        return `${o} ${live ? (x.progressPerHour! / live.progressPerHour!).toFixed(2) + "x" : "-"} best ${x.bestCombo} r${x.rounds} h${x.hours!.toFixed(2)}`;
      })
      .join(" | ")
  );
}
