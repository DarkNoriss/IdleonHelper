// read-only: each version of mySave the live LevelDB still holds, what changed between them
import { HxMap, unserialize } from "./haxe";
import { localStorageString, readAll, versions } from "./leveldb";
const dir=process.argv[2]!, end=Date.now()+Number(process.argv[3])*60000;
const seen=new Map<string,Record<string,unknown>>(); let prev:any=null;
const J=(v:unknown)=>JSON.stringify(v,(_k,x)=>x instanceof HxMap?x.h:typeof x==="bigint"?String(x):x);
do{
 try{
  const es=versions(readAll(dir).entries,"mySave").sort((a,b)=>a.seq<b.seq?-1:1);
  for(const e of es){ if(!e.value||seen.has(String(e.seq)))continue;
   const a=unserialize(localStorageString(e.value)) as any; seen.set(String(e.seq),a);
   const ch=prev?Object.keys(a).filter(k=>J(a[k])!==J(prev[k])):[];
   console.log(new Date().toLocaleTimeString("pl"),e.file,"seq",e.seq,"CloudsaveTimer",a.CloudsaveTimer,"GlobalTime",a.TimeAway?.h?.GlobalTime,"changed",ch.length,ch.slice(0,60).join(","));
   if(prev){const s=J(a.Sushi),p=J(prev.Sushi);console.log("   Sushi changed",s!==p,s===undefined?"(no Sushi attr)":s.length)}
   prev=a;}
 }catch(e){console.log("read failed",String(e).slice(0,100))}
 await Bun.sleep(5000);
}while(Date.now()<end);
