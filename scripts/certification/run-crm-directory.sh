#!/bin/bash
set -eu
export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"
dir=$(mktemp -d /tmp/ldir.XXXXXXXX)
cleanup(){ if [ -f "$dir/data/postmaster.pid" ]; then pg_ctl -D "$dir/data" -m fast -w stop >/dev/null; fi; rm -rf "$dir"; }
trap cleanup EXIT
initdb -D "$dir/data" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$dir/data" -o "-k $dir -h '' -p 55452" -l "$dir/server.log" -w start >/dev/null
node_modules/.bin/tsx scripts/certification/test-crm-directory.ts "$dir"
psql -X -h "$dir" -p 55452 -d postgres -v ON_ERROR_STOP=1 -c 'drop schema public cascade; create schema public' >/dev/null 2>&1
node_modules/.bin/tsx scripts/certification/test-crm-directory-refresh.ts "$dir"
