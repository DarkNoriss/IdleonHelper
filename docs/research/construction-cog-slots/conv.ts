const e=JSON.parse(await Bun.file(process.argv[2]!).text()); const s=e.save, d=s.data; const p=(x:any)=>typeof x==="string"?JSON.parse(x):x;
const M=p(d.CogM), O=p(d.CogO), U=p(d.FlagU), P=p(d.FlagP), T=p(d.Tower);
const CogMap=Array.from({length:252},(_,i)=>{const v=M[i]; const x=v===undefined?{}:p(v); return Array.isArray(x)?{}:x});
const ch=[...Array(12).keys()].filter(i=>d["Lv0_"+i]).map(i=>({Lv0:p(d["Lv0_"+i]),Exp0:p(d["Exp0_"+i]),ExpReq0:p(d["ExpReq0_"+i])})).sort((x,y)=>y.Lv0[8]-x.Lv0[8]);
const pl=O.map((n:string,i:number)=>({n,i})).filter((x:any)=>x.n.startsWith("Player")).sort((x:any,y:any)=>CogMap[y.i].a-CogMap[x.i].a);
const DB:any={}; pl.forEach((x:any,k:number)=>{DB[x.n.slice(7)]=ch[k]});
await Bun.write(process.argv[3]!,JSON.stringify({CogMap,CogOrder:O,FlagUnlock:U,FlagsPlaced:P,TowerInfo:T,GemItemsPurchased:p(d.GemItemsPurchased),PlayerDATABASE:DB}));
console.log(pl.map((x:any,k:number)=>[x.i,CogMap[x.i].a?.toExponential(3),CogMap[x.i].c?.toExponential(3),ch[k]?.Lv0[8]].join(" ")));
