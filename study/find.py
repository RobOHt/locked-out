# Looks for windows that suit the page: a real guessing run with real people in it, and busy shared addresses.
import numpy as np
D='../nox-data/bin/'
ip,t,u,d=(np.fromfile(D+x+'.bin',np.uint32) for x in('ip','t','u','d'));f=np.fromfile(D+'f.bin',np.uint8)
W=21600
key=ip.astype(np.uint64)*10**6+(t//W)
_,s,n=np.unique(key,return_index=True,return_counts=True)
add=lambda x:np.add.reduceat(x.astype(np.int64),s)
ok=add(f&1);gh=add((f>>1)&1);den=n-ok;fam=((f>>4)&3)>0
okf=add((f&1)&fam);df=add(((f&1)==0)&fam)
test=t[s]>=1604188800
print('exact 46/29'); m=(n==46)&(den==29)&test; print(m.sum(),'with guesses>=27',(m&(gh>=27)).sum(),'known denials>=20',(m&(den-gh>=20)).sum())
m=(n>=38)&(n<=60)&(ok>=12)&(gh>=.9*den)&(den>=.55*n)&test
for i in np.argsort(-ok*m)[:12]: print(ip[s[i]],s[i],t[s[i]]//W,'n',n[i],'ok',ok[i],'fam ok',okf[i],'ghost',gh[i],'den fam',df[i],'atk',(f[s[i]]>>2)&1)
print('natural denials of known accounts'); m=(den>=12)&(den*2>=n)&(df>=.5*den)&test; print(m.sum())
for i in np.nonzero(m)[0][:12]: print(ip[s[i]],s[i],'n',n[i],'ok',ok[i],'fam ok',okf[i],'ghost',gh[i],'den fam',df[i],'accounts',len(set(u[s[i]:s[i]+n[i]])))
print('calm busy'); m=(ok>=34)&(ok<=60)&(ok>=.85*n)&test&((f[s]>>2)&1==0)
c=np.nonzero(m)[0]; print(len(c),len(set(ip[s[c]])))
import collections
cc=collections.Counter(ip[s[c]].tolist()); print(cc.most_common(12))
for i in c[:400:25]: print(ip[s[i]],s[i],t[s[i]]//W,'n',n[i],'ok',ok[i],'fam',okf[i],'next',[int(ok[j]) for j in range(i+1,i+4) if ip[s[j]]==ip[s[i]]],'accounts',len(set(u[s[i]:s[i]+n[i]])),'dev',len(set(d[s[i]:s[i]+n[i]])))
