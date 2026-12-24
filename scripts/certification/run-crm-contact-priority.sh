#!/bin/bash
set -eu
export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"
dir=$(mktemp -d /tmp/libpriority.XXXXXXXX)
trap 'pg_ctl -D "$dir/data" -m fast -w stop >/dev/null && rm -rf "$dir"' EXIT
initdb -D "$dir/data" -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$dir/data" -o "-k $dir -h '' -p 55368" -l "$dir/server.log" -w start >/dev/null
node_modules/.bin/tsx scripts/certification/test-crm-contact-priority.ts "$dir"
