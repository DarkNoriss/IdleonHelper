// Plans over 30 and 90 days. bun plans.ts <save> <ms per board>
// Kept simple: the layout of day 0 stays, a day is one step, Cogs and Buildings are always handled in time, salts are free.
import { anneal } from "../construction-solver-gap/anneal";
import { hits, loadSave, makeModel, rng, smallPct, type Cog } from "../construction-solver-gap/model";
import { owned, split, today, type Own } from "./columns";
import { price } from "./state";
const file = process.argv[2]!, ms = Number(process.argv[3] ?? 4000);
const raw = JSON.parse(await Bun.file(file).text());
const T = raw.TowerInfo as number[], DB = (raw.PlayerDATABASE);
const lvOf = (n: string) => { const p = DB[n]; return { L: p.Lv0[8] as number, x: p.Exp0[8] as number }; };
const expReq = (l: number) => (((10 + l ** 2.81 + 4 * l) * 1.003 ** l - 6) / 2.35) * (1 + l ** 1.72 / 300); // N.js, Construction, level 71 up
const NEED: Record<number, [number, number, number]> = { 9: [5, 1.365, 280], 10: [100, 1.33, 280], 11: [700, 1.276, 280], 12: [5000, 1.246, 280], 13: [4e4, 1.23, 280], 14: [125e3, 1.222, 280], 15: [4e5, 1.22, 280], 16: [1e6, 1.21, 280], 17: [3.5e6, 1.4, 280], 19: [250, 1.15, 310] };
const TRIM = 26.25, SLOTS = 4, GA = 2.6, GC = 2.6 * 0.85, GB = 2.6 * 0.7; // growth of a, c, b0 with the level (GA read from three Saves)

/** 1,000 Ultis by the game's rules (#465): only those with a shape and g, e or f are kept, the best of each. */
const ultis = (n: number, seed: number): Cog[] => {
  const R = rng(seed), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), out: Cog[] = [];
  for (let i = 0; i < n; i++) if (R() < 0.1) {
    const h = R() < 0.6 ? (R() < 0.25 ? "up" : R() < 0.334 ? "down" : R() < 0.5 ? "left" : "right") : R() < 0.4 ? "row" : R() < 0.8 ? "column" : "corners";
    const k = R() < 0.5 ? "e" : R() < 0.3 ? "g" : R() < 0.3 ? "f" : "j";
    if (k !== "j") out.push({ h, [k]: ri(20, 65) });
  }
  return out;
};
const boardOf = async (extra: Cog[], w: [number, number, number] | null, ten: boolean) => {
  const s = await loadSave(file), room: number[] = [];
  for (let i = 108; i < 228; i++) { const c = s.M[i] ?? {}; if (s.O[i] === "Blank" || (!s.O[i]!.startsWith("CogSm") && !c.h)) room.push(i); }
  const best = [...extra].sort((x, y) => (y.g ?? 0) * 3 + (y.e ?? 0) + (y.f ?? 0) - (x.g ?? 0) * 3 - (x.e ?? 0) - (x.f ?? 0));
  best.slice(0, room.length).forEach((c, i) => { s.O[room[i]!] = "Cog3X"; s.M[room[i]!] = c; });
  const m = makeModel(s), ref = m.rates(m.now);
  const rec = ten ? [96, 97, 99, 102, 103, 104, 105, 107] : [];
  const at = w ? anneal(m, { w: { build: w[0] + 1e-6, exp: w[1] + 1e-6, flaggy: w[2] + 1e-6 }, ref, ms, seed: 7, restarts: 40, movePlayers: true, moveSquares: true, recruits: rec }).at : m.now;
  // per character: its base numbers and the boosts of its place
  let D = 0; for (let p = 0; p < 96; p++) if (at[p]! >= 0) D += s.M[at[p]!]!.d ?? 0;
  const ch: { n: string; a: number; b: number; c: number; E: number; F: number; G: number }[] = [];
  for (let p = 0; p < 108; p++) {
    const it = at[p]!; if (it < 0 || !m.isP(it)) continue;
    let E = 0, F = 0, G = 0;
    if (p < 96) for (let q = 0; q < 96; q++) { const o = at[q]!; if (o >= 0 && s.M[o]!.h && hits(s.M[o]!.h, q, p)) { const c = s.M[o]!; E += c.e ?? 0; F += c.f ?? 0; G += c.g ?? 0; } }
    ch.push({ n: s.O[it]!.slice(7), a: p < 96 ? s.M[it]!.a! : 0, b: m.baseB.get(it)!, c: p < 96 ? s.M[it]!.c! : 0, E: 1 + E / 100, F: 1 + F / 100, G: 1 + G / 100 });
  }
  return { ch, D: 1 + D / 100, gem: 1 + 0.5 * (s.gem[118] ?? 0), O: s.O, U: s.U };
};
type Board = Awaited<ReturnType<typeof boardOf>>;
const smallNew = (R: () => number) => { let n = R() < 0.5 ? 1 : 0; while (n < 9 && R() < 0.5) n++; return smallPct("CogSm" + "_ab"[(R() * 3) | 0] + n)!; };
/** w: weights of the columns [build, exp, flaggy]; onlyC: fixed number of Flaggy cogs; null keeps today's columns. */
const runX = (b: Board, w: number[] | null, onlyC: number | undefined, days: number, seed: number, cogs: boolean, given = 0) => {
  const R = rng(seed), own: Own = owned(b.O), t = today(b.O), U = b.U.slice(96, 120).map((x) => (x === -11 ? Infinity : x));
  for (let n = 19; n < 19 + given; n++) U[n] = Infinity; // places given for free, to measure what they are worth
  const lv = b.ch.map((c) => ({ ...lvOf(c.n), L0: lvOf(c.n).L }));
  const built = new Map(Object.keys(NEED).map((k) => [Number(k), T[27 + Number(k)]!])), prog = new Map([...built.keys()].map((k) => [k, T[66 + k]!]));
  let start = 0; for (const v of built.values()) start += v;
  let first = Infinity, rate0 = [0, 0, 0];
  for (let day = 0; day < days; day++) {
    const open = U.filter((x) => x === Infinity).length;
    const f = w ? split(own, open, w, onlyC).r.map((v, i) => v / t[i]!) : [1, 1, 1];
    let build = 0, flag = 0, exp = 0;
    b.ch.forEach((c, i) => {
      const g = lv[i]!.L / lv[i]!.L0;
      build += c.a * c.E * g ** GA * f[0]!; flag += c.c * c.G * g ** GC * f[2]! * b.gem;
      const x0 = c.b * c.F * b.D * g ** GB * f[1]!; exp += x0; const x = x0 * 24;
      const l = lv[i]!; l.x += x; for (let q; l.L > 70 && l.x >= (q = expReq(l.L)); ) { l.x -= q; l.L++; }
    });
    if (day === 0) rate0 = [build, exp, flag];
    // Flags: the four cheapest locked places, each at the full rate
    let k = 0; for (let n = 0; n < 24 && k < 4; n++) if (U[n] !== Infinity) { k++; U[n]! += flag * 24; if (U[n]! >= price(n)) { U[n] = Infinity; first = Math.min(first, day + 1); } }
    // Buildings: the cheapest next level in each Trimmed slot, one slot per Building
    const busy = new Map<number, number>();
    for (let sl = 0; sl < SLOTS; sl++) {
      let left = 24;
      while (left > 1e-9) {
        let bi = -1, bt = Infinity;
        for (const [i, [base, gr, cap]] of NEEDS) { if ((busy.has(i) && busy.get(i) !== sl) || built.get(i)! >= cap) continue; const h = Math.max(0, base * gr ** built.get(i)! - prog.get(i)!) / (build * TRIM); if (h < bt) { bt = h; bi = i; } }
        if (bi < 0) break;
        busy.set(bi, sl);
        if (bt <= left) { left -= bt; built.set(bi, built.get(bi)! + 1); prog.set(bi, 0); } else { prog.set(bi, prog.get(bi)! + left * build * TRIM); left = 0; }
      }
    }
    if (cogs) for (let q = 0; q < 2; q++) { const x = smallNew(R); own[x.kind].push(x.pct); own[x.kind].sort((x, y) => y - x); }
  }
  let end = 0; for (const v of built.values()) end += v;
  const open = U.filter((x) => x === Infinity).length, f = w ? split(own, open, w, onlyC).r : null;
  return { open, first, levels: end - start, best: Math.max(...lv.map((l) => l.L)), sumLv: lv.reduce((s, l) => s + l.L - l.L0, 0), f20: U[19] === Infinity ? 1 : U[19]! / price(19), rate0, lv, cols: f };
};
const NEEDS = Object.entries(NEED).map(([k, v]) => [Number(k), v] as const);
console.log("expReq check", expReq(4481), "");

type Ph={b:Board,w:number[],only?:number,until:number};
const sim=(ph:Ph[],days:number,marks:number[],seed:number)=>{
 const b0=ph[0]!.b,R=rng(seed),own=owned(b0.O),t=today(b0.O),U=b0.U.slice(96,120).map(x=>x===-11?Infinity:x);
 const names=[...new Set(ph.flatMap(p=>p.b.ch.map(c=>c.n)))];const lv=new Map(names.map(n=>[n,{...lvOf(n),L0:lvOf(n).L}]));
 const built=new Map(NEEDS.map(([k])=>[k,T[27+k]!])),prog=new Map(NEEDS.map(([k])=>[k,T[66+k]!]));let start=0;for(const v of built.values())start+=v;
 let filled=0;const op:number[]=[],out:any[]=[];
 for(let day=0;day<days;day++){const p=ph.find(x=>day<x.until)!,open=U.filter(x=>x===Infinity).length;
  const f=split(own,open,p.w,p.only).r.map((v,i)=>v/t[i]!);let build=0,flag=0;
  for(const c of p.b.ch){const l=lv.get(c.n)!,g=l.L/l.L0;build+=c.a*c.E*g**GA*f[0]!;flag+=c.c*c.G*g**GC*f[2]!*p.b.gem;l.x+=c.b*c.F*p.b.D*g**GB*f[1]!*24;for(let q;l.L>70&&l.x>=(q=expReq(l.L));){l.x-=q;l.L++}}
  filled+=flag*24;
  let k=0;for(let n=0;n<24&&k<4;n++)if(U[n]!==Infinity){k++;U[n]!+=flag*24;if(U[n]!>=price(n)){U[n]=Infinity;op.push(day+1)}}
  const busy=new Map<number,number>();for(let sl=0;sl<6;sl++){let left=24;while(left>1e-9){let bi=-1,bt=Infinity;for(const [i,[base,gr,cap]] of NEEDS){if((busy.has(i)&&busy.get(i)!==sl)||built.get(i)!>=cap)continue;const h=Math.max(0,base*gr**built.get(i)!-prog.get(i)!)/(build*TRIM);if(h<bt){bt=h;bi=i}}if(bi<0)break;busy.set(bi,sl);if(bt<=left){left-=bt;built.set(bi,built.get(bi)!+1);prog.set(bi,0)}else{prog.set(bi,prog.get(bi)!+left*build*TRIM);left=0}}}
  for(let q=0;q<2;q++){const x=smallNew(R);own[x.kind].push(x.pct);own[x.kind].sort((x,y)=>y-x)}
  if(marks.includes(day+1)){let e=0;for(const v of built.values())e+=v;out.push({filled:filled/1e20,lv:Math.max(...[...lv.values()].map(l=>l.L)),bl:e-start})}}
 return{op,out}};
const marks=[30,90,180,365,1095,1825];
const cache=new Map<string,Board>();const B=async(set:string,ex:Cog[],w:[number,number,number])=>{const k=set+w;if(!cache.has(k))cache.set(k,await boardOf(ex,w,true));return cache.get(k)!};
const show=(name:string,ph:Ph[])=>{const N=8,rs=Array.from({length:N},(_,i)=>sim(ph,1825,marks,100+i));const med=(k:number)=>rs.map(r=>r.op[k]??99999).sort((a,b)=>a-b)[N/2];
 console.log(name.padEnd(34),"20th",med(0),"21st",med(1),"22nd",med(2),"|",marks.map((m,i)=>m+"d "+(rs.reduce((s,r)=>s+r.out[i].filled,0)/N).toPrecision(3)+" L"+(rs.reduce((s,r)=>s+r.out[i].lv,0)/N).toFixed(0)+" b"+(rs.reduce((s,r)=>s+r.out[i].bl,0)/N).toFixed(0)).join(" ; "))};
for(const [set,ex] of [["owned",[]],["1000 Ultis",ultis(1000,3)]] as [string,Cog[]][]){
 console.log("##",set,"filled in 1e20 per Flag; L best level; b building levels");
 for(const e of [0.01,0.25,0.5,1,2,4])for(const bw of [0.05,1]){const w:[number,number,number]=[bw,e,1];show("constant b"+bw+" e"+e+" f1",[{b:await B(set,ex,w),w,until:1e9}])}
 {const w:[number,number,number]=[1,1,4];show("Flags first 4:1:1",[{b:await B(set,ex,w),w,until:1e9}])}
 {const w:[number,number,number]=[1,1,0.05];show("one Flaggy",[{b:await B(set,ex,w),w,until:1e9}])}
 for(const T of [30,90,180,365,730]){const x:[number,number,number]=[0.05,1,0.05],y:[number,number,number]=[0.05,0.25,1];show("EXP "+T+"d then Flags",[{b:await B(set,ex,x),w:x,until:T},{b:await B(set,ex,y),w:y,until:1e9}])}
}
