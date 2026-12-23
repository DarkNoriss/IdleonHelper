import json,sys,re,collections as C
S=r'C:/Users/darkn/AppData/Local/Temp/claude/s/966621590694/scratchpad/d292/'
W='C:/srv/idleon-helper/.claude/worktrees/drag-292/build/dev-win-x64/IdleonHelper-dev/Resources/app/backend/drag-timing.log'
P=[];tail=[]
for f in sys.argv[1:]:
    for l in open(json.load(open(S+f))['transcriptPath'],encoding='utf8'):
        r=json.loads(l);m=r.get('message') or ''
        if m.startswith('drag-timing: pass'): P.append(json.loads(m[18:]))
        elif 'drag-timing' in m and 'start' not in m or r.get('phase')=='end' or r.get('level')=='error': tail.append((m or str(r))[:300])
D=[];U=[]
for l in open(W):
    if l.startswith('drag'): D.append({k:float(v.replace(',','.')) for k,v in re.findall(r'(\w)=([\d.,]+)',l)})
    elif l.startswith('ui'):
        a=l.split(); U.append((float(a[1].replace(',','.')),float(a[2].replace(',','.'))))
def runs(x):
    out=[];p=None
    for i in x:
        if p is not None and i==p+1: out[-1]+=1
        else: out.append(1)
        p=i
    return out
for n in dict.fromkeys(p['name'] for p in P):
    q=[p for p in P if p['name']==n]; N=sum(p['n'] for p in q); L=sum(len(p['lost']) for p in q); R=C.Counter(k for p in q for k in runs(p['lost']))
    d=[x for p in q for x in D if p['from']-5<=x['d']<=p['from']+p['sentMs']+5]
    us=[u for p in q for u in U if p['from']<=u[0]<=p['from']+p['sentMs']]
    md=lambda a:round(sorted(a)[len(a)//2]) if a else None
    print(f"{n:16} drags {N} lost {L} = {100*L/N:.1f}%  batches with loss {sum(bool(p['lost']) for p in q)}/{len(q)} run lengths {dict(sorted(R.items()))} ms/drag {sum(p['sentMs'] for p in q)/N:.0f} press-release med {md([x['u']-x['d'] for x in d])} min {round(min([x['u']-x['d'] for x in d] or [0]))} ui>8ms {len(us)} max {max([u[1] for u in us] or [0])}")
print(*tail,sep='\n')
