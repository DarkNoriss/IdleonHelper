// PROTOTYPE (#367): the rest of the questions. argv: save, research.json, IdleonToolbox checkout
import { ALL, base, BASE, bestLenses, bestShapes, EXP_SQ, g, kals, lensesNow, multi, now, OTHER, ownersNow, PCT, rate, sets, shapesNow, show, crowns, type Lens, type State } from "./model";
import { run } from "./sim";
const M = (n: number) => (n / 1e6).toFixed(2) + "M", pc = (x: number) => ((x - 1) * 100).toFixed(2) + "%";
const what = process.argv[5]!;
const N = [6, 4, 4];
const best = (st: State, own = ownersNow, n = N) => bestLenses(st, own, n).v * multi(st, own);
const r0 = rate(now, ownersNow, lensesNow);
if (what === "today") {
  for (const os of [[26], [27], [28], [26, 27, 28]]) {
    const st = { ...now, found: now.found.slice() };
    for (const o of os) st.found[o] = true;
    console.log("found", os.join("+"), "same Lenses", pc(rate(st, ownersNow, lensesNow) / r0), "best Lenses today", pc(best(st) / r0), show(bestLenses(st, ownersNow, N).ls!));
  }
  const st70 = { ...now, lv: 70 };
  console.log("level 70 (three Lenses on one Observation)", pc(best(st70) / r0), show(bestLenses(st70, ownersNow, N).ls!));
  console.log("one more Kaleidoscope", pc(best(now, ownersNow, [6, 4, 5]) / r0), "one more Glass", pc(best(now, ownersNow, [7, 4, 4]) / r0));
  console.log("one Insight level anywhere", pc(multi({ ...now, ins: now.ins.map((v, i) => (i ? v : v + 1)) }, ownersNow) / multi(now, ownersNow)));
  // Grid from nothing, best EXP per point first
  const shaped = (withShapes: boolean) => {
    const own = withShapes ? ownersNow : new Array(240).fill(-1);
    const grid = new Array(240).fill(0) as number[];
    const max = JSON.parse(require("node:fs").readFileSync(process.argv[4]! + "/data/website-data/researchGridSquares.json", "utf8")).map((x: any) => (x && x.name !== "Name" ? Number(x.maxLv) : 0)) as number[];
    const val = (gr: number[]) => { const st = { ...now, grid: gr }; return bestLenses(st, own, [6, 0, gr[72]!]).v * multi(st, own) * (1 + 0); };
    const start = val(grid);
    let cur = start, pts = 0;
    console.log(withShapes ? "with today's shapes" : "without shapes", "empty grid", M(start), "full", M(val(now.grid)));
    for (;;) {
      // cheapest path of new squares to every square
      const dist = new Array(240).fill(Infinity), prev = new Array(240).fill(-1), q: number[] = [];
      for (let i = 0; i < 240; i++) if (grid[i]! > 0) { dist[i] = 0; q.push(i); }
      for (const i of [109, 110, 129, 130]) if (dist[i] > 1) { dist[i] = 1; q.push(i); }
      q.sort((a, b) => dist[a] - dist[b]);
      while (q.length) {
        const i = q.shift()!;
        for (const n of [i % 20 ? i - 1 : -1, i % 20 < 19 ? i + 1 : -1, i - 20, i + 20]) if (n >= 0 && n < 240 && max[n]! > 0 && dist[i] + 1 < dist[n]) { dist[n] = dist[i] + 1; prev[n] = i; q.push(n); q.sort((a, b) => dist[a] - dist[b]); }
      }
      let b = { d: 0, gr: null as number[] | null, c: 0, v: 0, t: 0, n: 0 };
      for (const t of EXP_SQ) for (let n = 1; n <= max[t]! - grid[t]!; n++) {
        const gr = grid.slice(); let c = 0;
        for (let p = t; p >= 0 && gr[p] === 0; p = prev[p]!) { gr[p] = 1; c++; }
        const add = grid[t]! > 0 ? n : n - 1;
        gr[t]! += add; c += add;
        const v = val(gr), d = Math.log(v / cur) / c;
        if (d > b.d) b = { d, gr, c, v, t, n };
      }
      if (!b.gr) break;
      const via = b.gr.map((v, i) => (v > grid[i]! && i !== b.t ? i : -1)).filter((i) => i >= 0);
      grid.splice(0, 240, ...b.gr); pts += b.c;
      console.log(`  ${pts} pts: square ${b.t} +${b.n}${via.length ? " via " + via.join(",") : ""} -> x${(b.v / start).toFixed(2)} (${pc(b.v / cur)})`);
      cur = b.v;
    }
  };
  shaped(false); shaped(true);
}
if (what === "month") {
  const a = run({ name: "as placed", every: 1e9, plan: false }, 720, ownersNow, []);
  const e = run({ name: "EXP first, Monocles by worth, every 24 h", every: 24, plan: true, expFirst: true }, 720, ownersNow, [168, 336]);
  console.log("   gain", pc(+e / +a), show(e.ls));
  for (const [n, finds] of [["26-28 found on days 1.3, 2.6, 4.2", [1.3, 2.6, 4.2]]] as [string, number[]][]) {
    const x = run({ name: n, every: 24, plan: true, finds }, 720, ownersNow, [168, 336]);
    console.log("   gain", pc(+x / +a), show(x.ls), x.st.ins.slice(20, 29).join(","));
    // the best shapes for the grown account
    const c = [0, 1, 2, 3].map((s) => sets(s, EXP_SQ, 3).max);
    const sh = bestShapes(c, EXP_SQ, (o) => rate(x.st, o, x.ls));
    console.log("   best shapes then", pc(sh.v / rate(x.st, ownersNow, x.ls)), [0, 1, 2, 3].map((s) => `${s}:${EXP_SQ.filter((i) => sh.own[i] === s).join("+")}`).join(" "));
  }
}
if (what === "toolbox") {
  const T = await import(process.argv[4]! + "/parsers/world-7/researchOptimizer.ts");
  const R = JSON.parse(require("node:fs").readFileSync(process.argv[3]!, "utf8"));
  const val = new Array(240).fill(0);
  for (const i of Object.keys(BASE).map(Number)) val[i] = BASE[i]! * now.grid[i]! * ALL;
  const input = {
    shapesOwned: 4, canRotate: false, placements: shapesNow.map((s, shape) => ({ shape, x: s.x, y: s.y, rot: s.r })), owners: ownersNow,
    selectable: now.grid.map((v) => v > 0), levels: now.grid, nodeValue: val, shapeCatalog: { polygons: R[0], dims: R[1], bonusPcts: R[5] },
    totalOccurrencesFound: 26, expAdditive: 1639, expGrid70: g(now, ownersNow, 70), expMulti: multi(now, ownersNow), observationsFound: 29, discovered: now.found,
    insightLevels: now.ins, insightExp: now.insx, lensSlots: lensesNow.map((l) => ({ observation: l.o, type: l.t })), lensCap: 2, kaleiOther: 36, monocleRate: 3 * 1.35, afkRatePct: 100,
  };
  let t = performance.now();
  const sh = T.optimizeShapes(input);
  console.log("toolbox shapes", sh.plans.map((p: any) => `${p.moves} moves ${pc(p.ratio)} (our rate ${pc(rate(now, p.owners, lensesNow) / r0)})`).join(", "), Math.round(performance.now() - t), "ms");
  for (const h of [0, 24, 168, 720]) {
    t = performance.now();
    const c = process.cpuUsage();
    const p = T.optimizeLenses(input, { realHours: h, restarts: 10 });
    const ls = p.slots.map((s: any) => ({ o: s.observation, t: s.type })) as Lens[];
    console.log("toolbox Lenses for", h, "h (10 of its 40 restarts):", show(ls), "today", pc(p.ratioToday), "at the end", pc(p.ratioAtHorizon), Math.round(performance.now() - t), "ms cpu", Math.round(process.cpuUsage(c).user / 1000));
    if (h) console.log("   gain over the time", pc(+run({ name: "toolbox layout", every: 1e9, plan: false, layout: ls }, h, ownersNow, []) / +run({ name: "as placed", every: 1e9, plan: false }, h, ownersNow, [])));
  }
}
void base; void PCT; void OTHER; void kals; void crowns;
