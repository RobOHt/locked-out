# A small log for the page: two weeks at 60 shared addresses from the test months. All names are replaced by numbers.
import numpy as np, csv, datetime
D='../nox-data/bin/'
ip,t,u,d=(np.fromfile(D+x+'.bin',np.uint32) for x in('ip','t','u','d'));f=np.fromfile(D+'f.bin',np.uint8)
a=1606780800; b=a+14*86400
m=(t>=a)&(t<b); idx=np.nonzero(m)[0]
W=21600
k=ip[idx].astype(np.uint64)*10**6+(t[idx]//W); _,s,n=np.unique(k,return_index=True,return_counts=True)
ok=np.add.reduceat((f[idx]&1).astype(int),s)
hit=(n-ok>=12)&((n-ok)*2>=n)
busy={}
for i in np.nonzero(hit)[0]: busy[int(ip[idx[s[i]]])]=busy.get(int(ip[idx[s[i]]]),0)+int(ok[i])
pick=[x for x,_ in sorted(busy.items(),key=lambda x:-x[1])[:40]]
calm={}
for i in np.nonzero(~hit&(ok>=6))[0]: calm[int(ip[idx[s[i]]])]=calm.get(int(ip[idx[s[i]]]),0)+int(ok[i])
pick+=[x for x,_ in sorted(calm.items(),key=lambda x:-x[1]) if x not in pick][:20]
rows=idx[np.isin(ip[idx],pick)]; rows=rows[np.argsort(t[rows],kind='stable')]
names,devs,ads={},{},{}
with open('public/sample-log.csv','w',newline='') as o:
    w=csv.writer(o); w.writerow(['time','address','account','browser','result'])
    for i in rows:
        w.writerow([datetime.datetime.fromtimestamp(int(t[i]),datetime.UTC).strftime('%Y-%m-%d %H:%M:%S'),f'place-{ads.setdefault(int(ip[i]),len(ads)+1)}','unknown-'+str(i%9973) if f[i]&2 else f'user-{names.setdefault(int(u[i]),len(names)+1)}',f'browser-{devs.setdefault(int(d[i]),len(devs)+1)}','ok' if f[i]&1 else 'denied'])
print(len(rows),len(ads),len(names))
