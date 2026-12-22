// burst-rhythm (map #323, #354): per Board and option, Progress/h, the
// yardstick/h, the low Bursts (top lift under T56) and the geo-mean against
// comborec (main). Throwaway research code.
//
//   bun research/burst-rhythm/summary.ts rhythm-a.json rhythm-b.json ...

type Row = { id: string; options: Record<string, { rounds: number; progressPerHour: number; totalPerHour: number; bestCombo: number; trace: { topLift: number }[] }> };
const rows: Row[] = [];
for (const f of process.argv.slice(2)) rows.push(...((await Bun.file(new URL(f, import.meta.url)).json()) as Row[]));
const byId = new Map<string, Row["options"]>();
for (const r of rows) byId.set(r.id, { ...(byId.get(r.id) ?? {}), ...r.options });
const opts = [...new Set([...byId.values()].flatMap((o) => Object.keys(o)))];
const ratios = new Map<string, { p: number[]; t: number[]; low: number; rounds: number }>();
for (const [id, o] of byId) {
  const base = o.comborec;
  const line = [id.slice(11, 19)];
  for (const k of opts) {
    const x = o[k];
    if (!x) continue;
    const low = x.trace.filter((t) => t.topLift < 56).length;
    line.push(`${k}: P/h ${x.progressPerHour.toExponential(2)} yard/h ${x.totalPerHour.toExponential(2)} low ${low}/${x.rounds} best ${x.bestCombo}`);
    const a = ratios.get(k) ?? { p: [], t: [], low: 0, rounds: 0 };
    if (base) {
      a.p.push(x.progressPerHour / base.progressPerHour);
      a.t.push(x.totalPerHour / base.totalPerHour);
    }
    a.low += low;
    a.rounds += x.rounds;
    ratios.set(k, a);
  }
  console.log(line.join(" | "));
}
const geo = (v: number[]) => Math.exp(v.reduce((n, x) => n + Math.log(x), 0) / v.length);
for (const [k, a] of ratios) console.log(`${k}: Progress/h ${geo(a.p).toFixed(2)}x, yardstick/h ${geo(a.t).toFixed(2)}x (geo-mean over ${a.p.length} Boards, wins ${a.t.filter((x) => x > 1).length}), low Bursts ${a.low} of ${a.rounds}`);
