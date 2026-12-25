import ast,json,sys
s=open(sys.argv[1],encoding='utf8').read(); a=s.index('bubbles_progressionTiers = '); b=s.index('vials_progressionTiers')
t=ast.literal_eval(s[a+len('bubbles_progressionTiers = '):b].strip())
json.dump([[ [n,l] for d in x[2:6] for n,l in d.items()] for x in t],open(sys.argv[2],'w'))
