# Turns the CSV of the dataset into the small files that replay.ts reads: python study/prepare.py rba-dataset.csv <folder>
import sys, os, duckdb, numpy as np
source, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
GHOST = -4324475583306591935  # the dataset's one ID for every account the service could not match
c = duckdb.connect()
c.execute("""create table l as select "Login Timestamp"::timestamp t, "User ID"::bigint u, "IP Address" ip, hash("User Agent String") ua, "index"::bigint i,
  "Login Successful"::boolean ok, "Is Attack IP"::boolean atk, "Is Account Takeover"::boolean ato from read_csv(?, header=true, all_varchar=true)""", [source])
for k in ('ip', 'u', 'ua'): c.execute(f"create table x_{k} as select {k}, (row_number() over (order by {k})-1)::uinteger i from (select distinct {k} from l)")
# in the order in which it happened
r = c.execute(f"""select x_ip.i ip, x_u.i u, x_ua.i d, epoch(t)::uinteger t, (ok::utinyint + 2*(l.u={GHOST})::utinyint + 4*atk::utinyint + 8*ato::utinyint)::utinyint f
  from l join x_ip using(ip) join x_u using(u) join x_ua using(ua) order by l.t, l.i""").fetchnumpy()
r = {k: np.asarray(v) for k, v in r.items()}
# a number for every pair of account and address, and of account and browser
for name, other in (('pa', 'ip'), ('pb', 'd')):
    _, inverse = np.unique(r['u'].astype(np.uint64) << np.uint64(32) | r[other].astype(np.uint64), return_inverse=True)
    r[name] = inverse.astype(np.uint32)
for k, v in r.items(): v.tofile(f'{out}/{k}.bin')
print(len(r['t']), 'attempts')
