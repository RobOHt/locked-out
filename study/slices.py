# Cuts the few real slices the page uses out of the dataset. Accounts and devices are only numbered, no value from the file is kept.
import json, sys, numpy as np
D = sys.argv[1] + '/'  # the folder that prepare.py wrote
read = lambda n, kind=np.uint32: np.fromfile(D + n + '.bin', kind)
ip, t, u, d, f = read('ip'), read('t'), read('u'), read('d'), read('f', np.uint8)
N = len(t); worked = np.nonzero(f & 1)[0]
def first(name):  # the row in which a pair of account and address, or account and browser, first worked
    k = read(name); rows = np.full(k.max() + 1, N, np.int64); v, i = np.unique(k[worked], return_index=True); rows[v] = worked[i]
    return rows[k]
fam = np.minimum(first('pa'), first('pb')) < np.arange(N)
order = np.argsort(ip, kind='stable'); ip, t, u, d, f, fam = (x[order] for x in (ip, t, u, d, f, fam))
W=21600
key=ip.astype(np.uint64)*10**6+(t//W)
_,s,n=np.unique(key,return_index=True,return_counts=True)
add=lambda x:np.add.reduceat(x.astype(np.int64),s)
ok=add(f&1);gh=add((f>>1)&1)
def usual(i):
    a=np.searchsorted(ip,ip[i]); m=slice(a,i); k=(f[m]&1)==1
    return [int(k.sum()),int((k&fam[m]).sum())]
def rows(idx,t0,names,devs,offset):
    out=[]
    for i in idx:
        g=bool(f[i]&2)
        a=-1 if g else names.setdefault(int(u[i]),len(names))
        out.append([round(offset+(int(t[i])-t0)*60/W,1),a,devs.setdefault(int(d[i]),len(devs)),int(fam[i]),int(f[i]&1)])
    return out
# the one window with the same counts as the simulator's SSO case
m=(n==46)&(n-ok==29)&(gh>=27)&(t[s]>=1604188800); i=s[np.nonzero(m)[0][0]]
t0=int(t[i])//W*W; names,devs={},{}
run={'usual':usual(i),'rows':rows(range(i,i+46),t0,names,devs,0)}
print('run',run['usual'],sum(r[4] for r in run['rows']),'familiar ok',sum(r[3] for r in run['rows'] if r[4]),'familiar denied',sum(r[3] for r in run['rows'] if not r[4]),'accounts',len(names),'devices',len(devs))
# a quiet window with as many attempts at another shared address, where the page breaks a release
m=(n==46)&(ok>=41)&(((f[s]>>2)&1)==0)&(t[s]>=1596240000); best=None
for k in np.nonzero(m)[0]:
    i=s[k]; names,devs={},{}; r=rows(range(i,i+46),int(t[i])//W*W,names,devs,0)
    print('calm',ip[i],usual(i),'accounts',len(names),'devices',len(devs),'ok',ok[k],'familiar',sum(x[3] for x in r))
    if best is None or len(devs)*len(names)>best[0]: best=(len(devs)*len(names),{'usual':usual(i),'rows':r})
calm=best[1]
# busy addresses with many people and several devices: five busy windows each, put one after another
c=np.nonzero((ok>=26)&(ok<=75)&(ok>=.85*n)&(((f[s]>>2)&1)==0)&(t[s]>=1596240000))[0]
by={}
for k in c: by.setdefault(int(ip[s[k]]),[]).append(k)
places=[]
for a,ks in by.items():
    if len(ks)<5: continue
    ks=ks[:5]; names,devs={},{}; r=[]
    for j,k in enumerate(ks): r+=rows(range(s[k],s[k]+n[k]),int(t[s[k]])//W*W,names,devs,j*60)
    if len(devs)<5: continue
    places.append({'usual':usual(s[ks[0]]),'rows':sorted(r)})
    print(a,len(ks),places[-1]['usual'],'rows',len(r),'accounts',len(names),'devices',len(devs),'ok',sum(x[4] for x in r),'familiar',round(sum(x[3] for x in r)/len(r),2))
json.dump({'run':run,'calm':calm,'places':places},open('src/data/slices.json','w'),separators=(',',':'))
