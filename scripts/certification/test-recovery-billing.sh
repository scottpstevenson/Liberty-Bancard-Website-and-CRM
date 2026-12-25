#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGUSER PGDATABASE PGPASSWORD PGPORT
tmp=$(mktemp -d /tmp/liberty-billing.XXXXXXXX)
cleanup(){ pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf -- "$tmp"; }
trap cleanup EXIT
initdb -D "$tmp/db" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$tmp/db" -o "-k $tmp -h '' -p 55481" -l "$tmp/log" -w start >/dev/null
psql -XqAtw -v ON_ERROR_STOP=1 -h "$tmp" -p 55481 -d postgres >"$tmp/out" <<'SQL'
CREATE TABLE provider_operations(id int,provider text,operation_type text,billing_state text,state text,provider_request_id text,sfp_dispatch_receipt text);
CREATE TABLE provider_attempts(operation_id int,dispatch_marked_at timestamp);
INSERT INTO provider_operations SELECT n,'apollo','lookup',case when n=1 then 'reserved' when n=6 then 'committed' else 'ambiguous' end,'failed',
 case when n=1 then 'private_id' end, case when n=2 then 'private_receipt' end FROM generate_series(1,6) n;
INSERT INTO provider_attempts VALUES(1,now()),(1,now()),(3,null),(4,now()),(4,null);
SQL
node scripts/reports/queries.mjs recovery-billing | psql -XqAtw -v ON_ERROR_STOP=1 -h "$tmp" -p 55481 -d postgres >>"$tmp/out"
python3 - "$tmp/out" <<'PY'
import sys
s=open(sys.argv[1]).read()
rows=[x.split('|') for x in s.splitlines()]
assert 'private_' not in s and len(rows)==5 and all(x[-2:]==['1','5'] for x in rows)
assert all(x[6].startswith('hold') for x in rows)
assert {x[4] for x in rows}=={'multiple dispatch markers','dispatch marked','request or receipt only','attempt without marker','no attempt record'}
print('PASS billing holds, one row per operation, redaction and mixed dispatch evidence')
PY
