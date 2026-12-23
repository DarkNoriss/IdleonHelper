// The best split of the owned Small cogs over the unlocked Side column places, for each goal.
import { loadSave, makeModel, smallPct } from "./model";
const s = await loadSave(process.argv[2]!); makeModel(s);
const open = s.U.slice(96, 120).filter((x) => x === -11).length;
const own: Record<"a" | "b" | "c", number[]> = { a: [], b: [], c: [] }, now = { a: 0, b: 0, c: 0 }, cnt = { a: 0, b: 0, c: 0 };
for (let i = 108; i < 252; i++) { const x = smallPct(s.O[i]!); if (!x) continue; own[x.kind].push(x.pct); if (i >= 228) { now[x.kind] += x.pct; cnt[x.kind]++; } }
for (const k of ["a", "b", "c"] as const) own[k].sort((x, y) => y - x);
console.log("open", open, "owned build/exp/flaggy", own.a.length, own.b.length, own.c.length, "in columns", cnt, "percent", now);
const top = (k: "a" | "b" | "c", n: number) => 1 + own[k].slice(0, n).reduce((x, y) => x + y, 0) / 100;
const base = { a: 1 + now.a / 100, b: 1 + now.b / 100, c: 1 + now.c / 100 };
const all: { n: number[]; r: number[] }[] = [];
for (let a = 0; a <= Math.min(open, own.a.length); a++) for (let b = 0; b <= Math.min(open - a, own.b.length); b++) { const c = open - a - b; if (c > own.c.length) continue; all.push({ n: [a, b, c], r: [top("a", a) / base.a, top("b", b) / base.b, top("c", c) / base.c] }); }
const show = (t: string, w: number[]) => { const x = all.reduce((p, q) => (w.reduce((s, v, i) => s + v * Math.log(q.r[i]!), 0) > w.reduce((s, v, i) => s + v * Math.log(p.r[i]!), 0) ? q : p)); console.log(t.padEnd(26), "build/exp/flaggy cogs", x.n.join("/"), "rates x", x.r.map((v) => v.toFixed(3)).join(" / ")); };
show("build", [1, 1e-6, 1e-6]); show("exp", [1e-6, 1, 1e-6]); show("flaggy", [1e-6, 1e-6, 1]); show("equal", [1, 1, 1]); show("flaggy 2 build 1 exp 1", [1, 1, 2]); show("build+exp", [1, 1, 1e-6]); show("flaggy+build", [1, 1e-6, 1]); show("flaggy+exp", [1e-6, 1, 1]);
for (const [i, n] of [[2, "flaggy"], [0, "build"], [1, "exp"]] as const) { const mx = Math.max(...all.map((x) => x.r[i]!)); const o = [0, 1, 2].filter((k) => k !== i); for (const share of [0.9, 0.75, 0.5]) { const f = all.filter((x) => x.r[i]! >= share * mx); console.log(n, "kept at", share * 100 + "%", "->", o.map((k) => { const y = f.reduce((p, q) => (q.r[k]! > p.r[k]! ? q : p)); return ["build", "exp", "flaggy"][k] + " up to x" + y.r[k]!.toFixed(3) + " (" + y.n.join("/") + ")"; }).join(", ")); } }
