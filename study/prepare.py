# Turns the CSV of the dataset into the small files that replay.ts reads: python study/prepare.py rba-dataset.csv <folder>
import sys, os, duckdb, numpy as np
source, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
c = duckdb.connect()
GHOST = -4324475583306591935  # the dataset's one ID for every account the service could not match
c.execute(f"""create table e as with l as (
  select "Login Timestamp"::timestamp t, "User ID"::bigint u, "IP Address" ip, hash("User Agent String") ua,
    "Login Successful"::boolean ok, "Is Attack IP"::boolean atk, "Is Account Takeover"::boolean ato, row_number() over (order by "Login Timestamp"::timestamp, "index"::bigint) id
  from read_csv(?, header=true, all_varchar=true))
  select *, u={GHOST} ghost,
    coalesce(sum(ok::int) over (partition by u,ip order by id rows between unbounded preceding and 1 preceding),0)>0 kip,
    coalesce(sum(ok::int) over (partition by u,ua order by id rows between unbounded preceding and 1 preceding),0)>0 kua from l""", [source])
for k in ('ip', 'u', 'ua'): c.execute(f"create table x_{k} as select {k}, (row_number() over (order by {k})-1)::uinteger i from (select distinct {k} from e)")
r = c.execute("""select x_ip.i ip, x_u.i u, x_ua.i d, epoch(t)::uinteger t,
  (ok::utinyint + 2*ghost::utinyint + 4*atk::utinyint + 8*ato::utinyint + 16*kip::utinyint + 32*kua::utinyint)::utinyint f
  from e join x_ip using(ip) join x_u using(u) join x_ua using(ua) order by x_ip.i, e.id""").fetchnumpy()
for k, v in r.items(): np.asarray(v).tofile(f'{out}/{k}.bin')
print(len(r['t']), 'attempts')
