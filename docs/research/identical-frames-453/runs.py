import sys,os,hashlib,collections,datetime
root=sys.argv[1]
dirs=collections.defaultdict(list)
for d,_,fs in os.walk(root):
    for f in fs:
        if f.endswith('.png'):
            p=os.path.join(d,f); dirs[d].append((os.stat(p).st_mtime,f,hashlib.sha256(open(p,'rb').read()).hexdigest()[:12]))
out=[];tot=0;same=0;gapsame=[]
for d,l in dirs.items():
    l.sort(); i=0
    for a,b in zip(l,l[1:]):
        tot+=1
        if a[2]==b[2]: same+=1
    while i<len(l):
        j=i
        while j+1<len(l) and l[j+1][2]==l[i][2]: j+=1
        if j>i: out.append((l[j][0]-l[i][0],j-i+1,d[len(root):],l[i][1],l[j][1],datetime.datetime.fromtimestamp(l[i][0]).isoformat(' ','seconds')))
        i=j+1
out.sort(reverse=True)
print('dirs',len(dirs),'pngs',sum(map(len,dirs.values())),'pairs',tot,'same',same,'runs',len(out))
for o in out[:45]: print('%.2fs n=%d %s %s..%s %s'%o)
