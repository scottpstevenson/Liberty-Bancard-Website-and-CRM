#!/usr/bin/env bash
# Local snapshot only. No connection strings, credential lookup, network or application startup.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ $# != 3 || ! -d $1 || ! $1 = /* || ! $2 =~ ^[0-9]{1,5}$ || ! $3 =~ ^[a-zA-Z0-9_]+$ || ! -S "$1/.s.PGSQL.$2" ]]; then
  echo 'Expected a local PostgreSQL socket directory, port, and snapshot database name.' >&2
  exit 2
fi
umask 077
tmp=$(mktemp -d /tmp/liberty-classification.XXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
node scripts/reports/queries.mjs business-snapshot > "$tmp/query.sql"
env -i PATH="$PATH" PGPASSFILE=/dev/null psql -X -qAtw -v ON_ERROR_STOP=1 -h "$1" -p "$2" -d "$3" \
  -f "$tmp/query.sql" > "$tmp/inventory.jsonl" 2>"$tmp/errors" || {
    echo 'Snapshot read failed. No classification emitted.' >&2; exit 1;
  }
node_modules/.bin/tsx scripts/business-industry-dry-run.ts "$tmp/inventory.jsonl"
