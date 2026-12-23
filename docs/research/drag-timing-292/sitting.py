# sitting.py <run.json> <timing.log>: the pass mark and the busy-stretch overlap, as written on #292 before the run
import json,re,sys,bisect,random
S='C:/Users/darkn/AppData/Local/Temp/claude/s/966621590694/scratchpad/d292/'
D=[];C=[]
for l in open(sys.argv[2]):
    if l.startswith('drag'): D.append({k:float(v.replace(',','.')) for k,v in re.findall(r'(\w)=([\d.,]+)',l)})
    elif l.startswith('cy'):
        a=l.replace(',','.').split()
        if len(a)==3: C.append((float(a[1]),int(a[2])))
D.sort(key=lambda d:d['d']);C.sort()
P=[];tail=[]
for l in open(json.load(open(S+sys.argv[1]))['transcriptPath'],encoding='utf8'):
    r=json.loads(l);m=r.get('message') or ''
    if m.startswith('drag-timing: pass'): P.append(json.loads(m[18:]))
    elif m and 'start [' not in m or r.get('phase')=='end': tail.append(m or f"end {r.get('outcome')} {r.get('error','')}")
r=[(a[0],b[0],(b[1]-a[1])/(b[0]-a[0])) for a,b in zip(C,C[1:]) if 0<b[0]-a[0]<50]
full=sorted(x[2] for x in r)[int(len(r)*.9)]
B=[]
for a,b,c in r:
    if c>=.5*full:
        if B and a-B[-1][1]<.01: B[-1][1]=b
        else: B.append([a,b])
def share(q):
    t=s=0
    for a,b,c in r:
        if any(p['from']<=a<=p['from']+p['sentMs'] for p in q): s+=b-a; t+=(b-a)*(c>=.5*full)
    return t/s if s else 0
names=list(dict.fromkeys(p['name'] for p in P)); res={}
rounds=[P[i:i+2*len(names)] for i in range(0,len(P),2*len(names))]
for n in names:
    q=[p for p in P if p['name']==n]; N=sum(p['n'] for p in q); L=sum(len(p['lost']) for p in q); res[n]=L/N
    runs={}
    for p in q:
        i=0;x=p['lost']
        while i<len(x):
            j=i
            while j+1<len(x) and x[j+1]==x[j]+1: j+=1
            runs[j-i+1]=runs.get(j-i+1,0)+1; i=j+1
    print(f"{n}: lost {L} of {N} = {100*L/N:.2f}%; batches with loss {sum(bool(p['lost']) for p in q)}/{len(q)}; runs {dict(sorted(runs.items()))}; ms/drag {sum(p['sentMs'] for p in q)/N:.1f}; main thread busy {share(q):.2f}")
    for lim in (300,150,62):
        t={}
        for p in q:
            d=[x for x in D if p['from']-5<=x['d']<=p['from']+p['sentMs']+5]
            if len(d)!=p['n']: t['skipped']=t.get('skipped',0)+1; continue
            for i,x in enumerate(d):
                a=d[i-1]['u'] if i else x['d']; b=d[i+1]['d'] if i+1<len(d) else x['u']
                hit=any(v-u>lim and u<b and v>a for u,v in B); k=(i in p['lost'],hit); t[k]=t.get(k,0)+1
        g=lambda a,b:t.get((a,b),0)
        print(f"   busy stretch >{lim} ms overlaps: lost {g(1,1)}/{g(1,1)+g(1,0)}, taken {g(0,1)}/{g(0,1)+g(0,0)}, batches skipped {t.get('skipped',0)}")
for b in [n for n in names if n!='base']:
    diff=[sum(len(p['lost']) for p in R if p['name']=='base')-sum(len(p['lost']) for p in R if p['name']==b) for R in rounds if len(R)==2*len(names)]
    random.seed(1); obs=sum(diff); K=100000
    print('base minus',b,'per round',diff,'p one-sided',sum(sum(x if random.random()<.5 else -x for x in diff if x)>=obs for _ in range(K))/K)
print('busy stretches >300ms',sum(v-u>300 for u,v in B),'longest',round(max(v-u for u,v in B)),'sampled s',round(sum(x[1]-x[0] for x in r)/1000))
print(*tail,sep='\n')

w=sum(x[1]-x[0] for x in r)/1000
print({f'>{k}ms per s':round(sum(v-u>k for u,v in B)/w,2) for k in (31,62,100,150,300,500)})
