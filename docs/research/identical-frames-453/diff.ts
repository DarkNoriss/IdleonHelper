import {inflateSync} from "node:zlib"; import {readFileSync,readdirSync,statSync,existsSync} from "node:fs";
function png(p:string){const b=readFileSync(p);let o=8,w=0,h=0,ct=0;const id:Buffer[]=[];while(o<b.length){const l=b.readUInt32BE(o),t=b.toString("latin1",o+4,o+8),d=b.subarray(o+8,o+8+l);if(t=="IHDR"){w=d.readUInt32BE(0);h=d.readUInt32BE(4);ct=d[9]}if(t=="IDAT")id.push(d);o+=12+l}
const n=ct==6?4:ct==2?3:1,r=inflateSync(Buffer.concat(id)),s=w*n,out=new Uint8Array(s*h);
for(let y=0;y<h;y++){const f=r[y*(s+1)];for(let x=0;x<s;x++){const i=y*s+x,a=x>=n?out[i-n]:0,u=y?out[i-s]:0,c=x>=n&&y?out[i-s-n]:0;let v=r[y*(s+1)+1+x];if(f==1)v+=a;else if(f==2)v+=u;else if(f==3)v+=(a+u)>>1;else if(f==4){const q=a+u-c,pa=Math.abs(q-a),pb=Math.abs(q-u),pc=Math.abs(q-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?u:c}out[i]=v&255}}
return {w,h,n,out}}
const root=process.argv[2]!, rows:any[]=[];
for(const s of readdirSync(root))for(const r of readdirSync(root+"/"+s)){if(r.includes("12-15-42"))continue;const d=`${root}/${s}/${r}/frames`;if(!existsSync(d))continue;
const f=readdirSync(d).filter(x=>x.endsWith(".png")).map(x=>({x,t:statSync(d+"/"+x).mtimeMs})).sort((a,b)=>a.t-b.t);
let prev:any=null;for(const e of f){const im=png(d+"/"+e.x);if(prev&&prev.im.w==im.w&&prev.im.h==im.h){let c=0;const A=prev.im.out,B=im.out,n=im.n;for(let i=0;i<A.length;i+=n)if(A[i]!=B[i]||A[i+1]!=B[i+1]||A[i+2]!=B[i+2])c++;rows.push([c,Math.round(e.t-prev.t),s.slice(7,12),r,prev.x,e.x])}prev={im,...e}}}
for(const [lo,hi] of [[0,100],[100,300],[300,600],[600,1500],[1500,1e9]]){const q=rows.filter(r=>r[1]>=lo&&r[1]<hi).sort((a,b)=>a[0]-b[0]);console.log(lo,hi,"n",q.length,"min",q[0]?.[0],"p1",q[q.length*.01|0]?.[0],"p10",q[q.length*.1|0]?.[0],"med",q[q.length>>1]?.[0]);for(const x of q.slice(0,7))console.log("   ",x.join(" "))}
