import json,re,sys,bisect
S=r'C:/Users/darkn/AppData/Local/Temp/claude/s/966621590694/scratchpad/d292/'
W=sys.argv[2]
D=[];C=[]
for l in open(W):
    if l.startswith('drag'): D.append({k:float(v.replace(',','.')) for k,v in re.findall(r'(\w)=([\d.,]+)',l)})
    elif l.startswith('cy'):
        a=l.replace(',','.').split()
        if len(a)==3: C.append((float(a[1]),int(a[2])))
D.sort(key=lambda d:d['d']);C.sort()
r=[(a[0],b[0],(b[1]-a[1])/(b[0]-a[0])) for a,b in zip(C,C[1:]) if 0<b[0]-a[0]<50]
full=sorted(x[2] for x in r)[int(len(r)*.9)]
T=float(sys.argv[3]) if len(sys.argv)>3 else .5
B=[]
for a,b,c in r:
    if c>=T*full:
        if B and a-B[-1][1]<.01: B[-1][1]=b
        else: B.append([a,b])
ln=[b-a for a,b in B]; tot=sum(ln); span=sum(b-a for a,b,_ in r)
print('busy share %.2f'%(tot/span),{f'>{k}ms':f'{sum(x>k for x in ln)/(span/1000):.2f}/s, {100*sum(x for x in ln if x>k)/span:.0f}% of time' for k in (31,50,62,100,150,200,300,500)},'max',round(max(ln)))
st=[b[0] for b in B]
def cov(t):
    i=bisect.bisect_right(st,t)-1
    return i if i>=0 and B[i][1]>=t else None
def same(t,u): 
    a=cov(t); return a is not None and a==cov(u)
tab={}
for l in open(json.load(open(S+sys.argv[1]))['transcriptPath'],encoding='utf8'):
    m=json.loads(l).get('message') or ''
    if not m.startswith('drag-timing: pass'): continue
    p=json.loads(m[18:]); d=[x for x in D if p['from']-5<=x['d']<=p['from']+p['sentMs']+5]
    if len(d)!=p['n']: continue
    pred=set()
    for i,x in enumerate(d):
        if same(x['d'],x['u']): pred.add(i)
        if i+1<len(d) and same(x['u'],d[i+1]['d']): pred|={i,i+1}
    for i in range(len(d)):
        k=(p['name'],i in p['lost'],i in pred); tab[k]=tab.get(k,0)+1
for n in dict.fromkeys(k[0] for k in tab):
    g=lambda a,b:tab.get((n,a,b),0)
    print(f"{n:10} lost & in one stretch {g(True,True)}, lost & not {g(True,False)}, taken & in one stretch {g(False,True)}, taken & not {g(False,False)}")
